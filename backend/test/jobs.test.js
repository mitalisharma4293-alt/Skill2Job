const test = require('node:test');
const assert = require('node:assert');
const { normalizeJob, isSeniorTitle, fallbackQueries, parseQueries, searchJobs } = require('../jobs');

const raw = (over = {}) => ({
  id: '1',
  title: 'Junior <strong>React</strong> Developer',
  company: { display_name: 'Acme' },
  location: { display_name: 'Pune, Maharashtra' },
  description: 'We use React and SQL daily. JavaScripting not needed.',
  salary_min: 300000,
  salary_max: 500000,
  salary_is_predicted: '0',
  created: '2026-11-01T10:00:00Z',
  redirect_url: 'https://www.adzuna.in/details/1',
  ...over
});

test('normalizeJob returns the fields the website shows', () => {
  assert.deepStrictEqual(normalizeJob(raw(), ['React', 'SQL', 'Python']), {
    id: '1',
    title: 'Junior React Developer',
    company: 'Acme',
    location: 'Pune, Maharashtra',
    description: 'We use React and SQL daily. JavaScripting not needed.',
    salary: '₹3,00,000 – ₹5,00,000 per year',
    postedAt: '2026-11-01T10:00:00Z',
    url: 'https://www.adzuna.in/details/1',
    matchedSkills: ['React', 'SQL']
  });
});

test('normalizeJob matches whole skill names only', () => {
  const job = normalizeJob(raw({ title: 'Developer', description: 'JavaScript and C++ work' }), ['Java', 'C++', 'JavaScript']);
  assert.deepStrictEqual(job.matchedSkills, ['C++', 'JavaScript']);
});

test('normalizeJob leaves missing salary, date and company honest', () => {
  const job = normalizeJob(raw({ salary_min: 0, salary_max: 0, created: undefined, company: {}, location: undefined }), []);
  assert.strictEqual(job.salary, null);
  assert.strictEqual(job.postedAt, null);
  assert.strictEqual(job.company, 'Company not listed');
  assert.strictEqual(job.location, 'India');
});

test('normalizeJob labels estimated salary', () => {
  const job = normalizeJob(raw({ salary_min: 400000, salary_max: 400000, salary_is_predicted: '1' }), []);
  assert.strictEqual(job.salary, '₹4,00,000 per year (estimated)');
});

test('normalizeJob drops links that are not web links', () => {
  assert.strictEqual(normalizeJob(raw({ redirect_url: 'javascript:alert(1)' }), []), null);
});

test('isSeniorTitle flags senior roles but not fresher roles', () => {
  for (const title of ['Senior React Developer', 'Sr. Engineer', 'Tech Lead', 'Engineering Manager', 'Principal Architect']) {
    assert.strictEqual(isSeniorTitle(title), true, title);
  }
  for (const title of ['React Developer', 'Software Intern', 'Junior Developer', 'Lead Generation Intern']) {
    assert.strictEqual(isSeniorTitle(title), false, title);
  }
});

test('fallbackQueries builds searches from skills', () => {
  assert.deepStrictEqual(fallbackQueries(['React', 'Python']), ['React developer', 'Python developer']);
});

test('parseQueries reads the JSON list out of an AI reply', () => {
  const reply = 'Sure:\n```json\n{"queries":["Frontend Developer"," react developer ","frontend developer", 5, ""]}\n```';
  assert.deepStrictEqual(parseQueries(reply), ['Frontend Developer', 'react developer']);
  assert.deepStrictEqual(parseQueries('no json here'), []);
});

const ENV = { ADZUNA_APP_ID: 'id', ADZUNA_APP_KEY: 'key', GROQ_API_KEY: 'g' };
const reply = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });

// Stands in for the two outside services (Groq and Adzuna).
function fakeFetch({ ai = '{"queries":["Frontend Developer"]}', results = [], adzunaOk = true } = {}) {
  const calls = [];
  const fetch = async (url) => {
    const target = new URL(url);
    calls.push(target);
    if (target.hostname === 'api.groq.com') {
      return ai === null ? reply({}, false, 500) : reply({ choices: [{ message: { content: ai } }] });
    }
    return adzunaOk ? reply({ results }) : reply({}, false, 401);
  };
  return { fetch, calls };
}

test('searchJobs searches India for recent roles at the chosen city and level', async () => {
  const { fetch, calls } = fakeFetch({ results: [raw()] });
  const out = await searchJobs({ skills: ['React'], location: 'Pune', level: 'internship' }, { fetch, env: ENV });

  const adzuna = calls.find((url) => url.hostname === 'api.adzuna.com');
  assert.strictEqual(adzuna.pathname, '/v1/api/jobs/in/search/1');
  assert.strictEqual(adzuna.searchParams.get('what'), 'Frontend Developer intern');
  assert.strictEqual(adzuna.searchParams.get('where'), 'Pune');
  assert.strictEqual(adzuna.searchParams.get('max_days_old'), '90');
  assert.deepStrictEqual(out.queries, ['Frontend Developer']);
  assert.strictEqual(out.jobs.length, 1);
});

test('searchJobs removes duplicates and senior roles, best skill match first', async () => {
  const results = [
    raw({ id: 'a', title: 'Developer', description: 'general work' }),
    raw({ id: 'b', title: 'React Developer', company: { display_name: 'Beta' } }),
    raw({ id: 'c', title: 'React Developer', company: { display_name: 'Beta' } }),
    raw({ id: 'd', title: 'Senior React Developer' })
  ];
  const { fetch } = fakeFetch({ results });
  const out = await searchJobs({ skills: ['React'] }, { fetch, env: ENV });
  assert.deepStrictEqual(out.jobs.map((job) => job.id), ['b', 'a']);
});

test('searchJobs still works when the AI step fails', async () => {
  const { fetch } = fakeFetch({ ai: null, results: [raw()] });
  const out = await searchJobs({ skills: ['React'] }, { fetch, env: ENV });
  assert.deepStrictEqual(out.queries, ['React developer']);
  assert.strictEqual(out.jobs.length, 1);
});

test('searchJobs reports a failed job service instead of showing no jobs', async () => {
  const { fetch } = fakeFetch({ adzunaOk: false });
  await assert.rejects(searchJobs({ skills: ['React'] }, { fetch, env: ENV }), /Job search service/);
});

test('normalizeJob matches either half of HTML/CSS', () => {
  const job = normalizeJob(raw({ title: 'Web Intern', description: 'Strong CSS needed' }), ['HTML/CSS']);
  assert.deepStrictEqual(job.matchedSkills, ['HTML/CSS']);
});
