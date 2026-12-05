const path = require("path");
const express = require("express");
const { searchJobs, featuredJobs } = require("./jobs");

const SITE_ROOT = path.join(__dirname, "..");
// Only these files are public. Everything else in the project (including .env) stays private.
const PUBLIC_FILES = { "/": "index.html", "/index.html": "index.html", "/app.js": "app.js", "/styles.css": "styles.css" };

function getSkillSummary(skills) {
    return Array.isArray(skills) && skills.length ? skills.join(", ") : "Not specified";
}

function calculateBestIndex(responses) {
    let bestIndex = 0;
    let bestScore = -Infinity;

    responses.forEach((response, index) => {
        const text = String(response.text || "");
        const score = text.length + (text.split(/\s+/).length * 2);

        if (score > bestScore) {
            bestScore = score;
            bestIndex = index;
        }
    });

    return bestIndex;
}

async function getGroqPerspective(label, question, skills, systemPrompt, { fetch, env }) {
    const response = await fetch(
        "https://api.groq.com/openai/v1/chat/completions",
        {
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
                        content: `${systemPrompt} Keep the whole answer under 180 words, using short paragraphs and bullet points. Do not use tables or HTML.`
                    },
                    {
                        role: "user",
                        content: `Question: ${question}\nSkills: ${getSkillSummary(skills)}`
                    }
                ],
                max_tokens: 1500,
                temperature: 0.9
            })
        }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error?.message || `Groq API request failed for ${label}`);
    }

    const answer = data.choices?.[0]?.message?.content?.trim();

    if (!answer) {
        throw new Error(`No AI response received for ${label}`);
    }

    return {
        label,
        text: answer
    };
}

// Protects the API keys' free quota once the site is public.
function createRateLimiter({ perVisitorPerMinute = 10, totalPerHour = 200 } = {}) {
    const visitors = new Map();
    let hour = { start: Date.now(), count: 0 };

    return (req, res, next) => {
        const now = Date.now();
        if (now - hour.start >= 3600000) hour = { start: now, count: 0 };
        visitors.forEach((entry, ip) => { if (now - entry.start >= 60000) visitors.delete(ip); });

        const entry = visitors.get(req.ip) || { start: now, count: 0 };
        if (entry.count >= perVisitorPerMinute || hour.count >= totalPerHour) {
            return res.status(429).json({ error: "Too many requests. Please try again in a little while." });
        }

        entry.count += 1;
        hour.count += 1;
        visitors.set(req.ip, entry);
        next();
    };
}

function createApp({ env = process.env, fetch = globalThis.fetch } = {}) {
    const app = express();
    // The hosting service or tunnel passes the visitor's address in X-Forwarded-For.
    app.set("trust proxy", 1);
    app.use(express.json());

    // Cached for an hour, so it sits before the visitor limit: page visits cost no extra quota.
    let featured = { expires: 0, jobs: null };
    app.get("/api/featured-jobs", async (req, res) => {
        if (Date.now() >= featured.expires) {
            const jobs = featuredJobs({ fetch, env });
            featured = { expires: Date.now() + 3600000, jobs };
            // A failure is not remembered.
            jobs.catch(() => { if (featured.jobs === jobs) featured.expires = 0; });
        }

        try {
            res.json({ jobs: await featured.jobs });
        } catch (error) {
            console.error("Featured jobs error:", error.message);
            res.status(502).json({ error: "Live jobs could not be loaded right now." });
        }
    });

    app.use("/api", createRateLimiter());

    Object.entries(PUBLIC_FILES).forEach(([route, file]) => {
        app.get(route, (req, res) => res.sendFile(path.join(SITE_ROOT, file)));
    });

    app.post("/api/search-jobs", async (req, res) => {
        const { skills, location, level } = req.body || {};
        const cleanSkills = (Array.isArray(skills) ? skills : [])
            .filter((skill) => typeof skill === "string" && skill.trim() && skill.length <= 40)
            .slice(0, 15);

        if (!cleanSkills.length) {
            return res.status(400).json({ error: "Select at least one skill first." });
        }

        if (!env.ADZUNA_APP_ID || !env.ADZUNA_APP_KEY) {
            return res.status(500).json({ error: "Adzuna keys are missing in backend/.env" });
        }

        try {
            res.json(await searchJobs(
                { skills: cleanSkills, location: String(location || "").trim().slice(0, 60), level },
                { fetch, env }
            ));
        } catch (error) {
            console.error("Job search error:", error.message);
            res.status(502).json({ error: error.message });
        }
    });

    app.post("/api/chat-three", async (req, res) => {
        try {
            const { question, skills } = req.body;

            if (!question) {
                return res.status(400).json({
                    error: "Question is required"
                });
            }

            if (String(question).length > 500) {
                return res.status(400).json({
                    error: "Please keep your question under 500 characters."
                });
            }

            if (!env.GROQ_API_KEY) {
                return res.status(500).json({
                    error: "Groq API key missing"
                });
            }

            const careerProfiles = [
                {
                    label: "Career Expert",
                    systemPrompt: "You are a Career Expert focused on matching a person's strengths and interests to realistic job paths. Give a practical answer that names job roles, explains why they fit, and suggests the next best skills or learning steps. Keep the tone clear, encouraging, and grounded in real-world hiring patterns."
                },
                {
                    label: "Skills Mentor",
                    systemPrompt: "You are a Skills Mentor who helps people improve their readiness for jobs. Give a supportive answer that explains what skills matter most, identifies gaps, and suggests a concrete weekly learning plan. Focus on actionability and confidence-building, not generic buzzwords."
                },
                {
                    label: "Industry Advisor",
                    systemPrompt: "You are an Industry Advisor with practical knowledge of hiring trends. Answer from the perspective of the market: which roles are in demand, what employers value, how to position the candidate, and which projects or portfolios will stand out. Keep advice realistic, concise, and industry-aware."
                }
            ];

            const responses = await Promise.all(
                careerProfiles.map(({ label, systemPrompt }) =>
                    getGroqPerspective(label, question, skills, systemPrompt, { fetch, env })
                )
            );

            const bestIndex = calculateBestIndex(responses);

            res.json({
                responses,
                bestIndex
            });
        } catch (error) {
            console.error("Chat-three error:", error);
            res.status(502).json({
                error: "The AI service is busy or unavailable. Please try again in a minute."
            });
        }
    });

    return app;
}

module.exports = { createApp };
