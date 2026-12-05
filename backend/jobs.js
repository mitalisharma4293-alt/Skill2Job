// Live job search: AI turns skills into search phrases, Adzuna supplies real listings.
const ADZUNA_URL = "https://api.adzuna.com/v1/api/jobs/in/search/1";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

const MAX_QUERIES = 4;
const MAX_JOBS = 30;
const SKILL_ALIASES = { "HTML/CSS": ["HTML", "CSS"] };
const LEVEL_WORDS = { internship: "intern", fresher: "junior" };

const stripTags = (text) => String(text || "").replace(/<[^>]*>/g, "").trim();
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function mentions(text, skill) {
    return (SKILL_ALIASES[skill] || [skill]).some((word) =>
        new RegExp(`(?<![A-Za-z0-9])${escapeRegex(word)}(?![A-Za-z0-9+#])`, "i").test(text)
    );
}

function formatSalary(raw) {
    const amounts = [...new Set([raw.salary_min, raw.salary_max].map(Number).filter((n) => n > 0))];
    if (!amounts.length) return null;

    const range = amounts.map((n) => `₹${Math.round(n).toLocaleString("en-IN")}`).join(" – ");
    return `${range} per year${String(raw.salary_is_predicted) === "1" ? " (estimated)" : ""}`;
}

function normalizeJob(raw, skills) {
    const url = String(raw.redirect_url || "");
    if (!/^https?:\/\//i.test(url)) return null;

    const title = stripTags(raw.title) || "Untitled role";
    const description = stripTags(raw.description);

    return {
        id: String(raw.id || url),
        title,
        company: raw.company?.display_name || "Company not listed",
        location: raw.location?.display_name || "India",
        description,
        salary: formatSalary(raw),
        postedAt: raw.created || null,
        url,
        matchedSkills: skills.filter((skill) => mentions(`${title} ${description}`, skill))
    };
}

function isSeniorTitle(title) {
    if (/\b(intern|internship|trainee|fresher)\b/i.test(title)) return false;
    return /\b(senior|sr|principal|architect|manager|head|director|staff|lead(?!\s+generation))\b/i.test(title);
}

function fallbackQueries(skills) {
    return skills.slice(0, MAX_QUERIES).map((skill) => `${skill} developer`);
}

function parseQueries(reply) {
    try {
        const { queries } = JSON.parse(String(reply).match(/\{[\s\S]*\}/)[0]);
        const unique = new Map();
        queries
            .filter((query) => typeof query === "string" && query.trim())
            .forEach((query) => {
                const clean = query.trim().slice(0, 60);
                if (!unique.has(clean.toLowerCase())) unique.set(clean.toLowerCase(), clean);
            });
        return [...unique.values()].slice(0, MAX_QUERIES);
    } catch {
        return [];
    }
}

async function suggestQueries(skills, { fetch, env }) {
    if (!env.GROQ_API_KEY) return fallbackQueries(skills);

    try {
        const response = await fetch(GROQ_URL, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${env.GROQ_API_KEY}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model: env.GROQ_MODEL || "openai/gpt-oss-20b",
                messages: [
                    {
                        role: "system",
                        content: `You choose job-board searches for students and freshers in India. Reply with only JSON: {"queries":["..."]}. Give ${MAX_QUERIES} common job titles of 2-3 words that fit the skills. Do not include words like intern, junior, senior or a city.`
                    },
                    { role: "user", content: `Skills: ${skills.join(", ")}` }
                ],
                max_tokens: 800,
                temperature: 0.2
            }),
            signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) return fallbackQueries(skills);

        const data = await response.json();
        const queries = parseQueries(data.choices?.[0]?.message?.content);
        return queries.length ? queries : fallbackQueries(skills);
    } catch {
        return fallbackQueries(skills);
    }
}

async function fetchListings(query, { location, level }, { fetch, env }) {
    const params = new URLSearchParams({
        app_id: env.ADZUNA_APP_ID,
        app_key: env.ADZUNA_APP_KEY,
        what: [query, LEVEL_WORDS[level]].filter(Boolean).join(" "),
        results_per_page: "20",
        max_days_old: "90"
    });
    if (location) params.set("where", location);

    const response = await fetch(`${ADZUNA_URL}?${params}`, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`status ${response.status}`);

    return (await response.json()).results || [];
}

async function searchJobs({ skills, location = "", level = "any" }, deps) {
    const queries = await suggestQueries(skills, deps);
    const settled = await Promise.allSettled(
        queries.map((query) => fetchListings(query, { location, level }, deps))
    );
    const succeeded = settled.filter((result) => result.status === "fulfilled");

    if (!succeeded.length) {
        throw new Error(`Job search service is not responding (${settled[0].reason.message}). Please try again.`);
    }

    const unique = new Map();
    succeeded
        .flatMap((result) => result.value)
        .map((raw) => normalizeJob(raw, skills))
        .filter((job) => job && !isSeniorTitle(job.title))
        .forEach((job) => {
            const key = `${job.title}|${job.company}|${job.location}`.toLowerCase();
            if (!unique.has(key)) unique.set(key, job);
        });

    const jobs = [...unique.values()]
        .sort((a, b) =>
            b.matchedSkills.length - a.matchedSkills.length ||
            String(b.postedAt || "").localeCompare(String(a.postedAt || "")))
        .slice(0, MAX_JOBS);

    return { queries, jobs };
}

// A few recent internships for the home page. No AI call, to save quota.
async function featuredJobs(deps) {
    const results = await fetchListings("software intern", { location: "", level: "any" }, deps);

    return results
        .map((raw) => normalizeJob(raw, []))
        .filter((job) => job && !isSeniorTitle(job.title))
        .sort((a, b) => String(b.postedAt || "").localeCompare(String(a.postedAt || "")))
        .slice(0, 3);
}

module.exports = { featuredJobs, normalizeJob, isSeniorTitle, fallbackQueries, parseQueries, searchJobs };
