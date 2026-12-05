const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../app');

const ENV = { ADZUNA_APP_ID: 'id', ADZUNA_APP_KEY: 'key' };

async function withServer(options, run) {
  const server = createApp(options).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}/api/featured-jobs`);
  } finally {
    server.close();
  }
}

const listing = (id, title, created) => ({ id, title, created, redirect_url: `https://example.com/${id}` });

// Stands in for Adzuna.
function fakeAdzuna(results) {
  const calls = [];
  const state = { ok: true };
  const fetch = async (url) => {
    calls.push(new URL(url));
    return { ok: state.ok, status: state.ok ? 200 : 503, json: async () => ({ results }) };
  };
  return { fetch, calls, state };
}

test('home page gets the 3 newest live internships, no senior roles', async () => {
  const adzuna = fakeAdzuna([
    listing('old', 'Web Intern', '2026-10-01T00:00:00Z'),
    listing('new', 'Software Intern', '2026-12-01T00:00:00Z'),
    listing('boss', 'Senior Engineer', '2026-12-03T00:00:00Z'),
    listing('mid', 'Data Intern', '2026-11-01T00:00:00Z'),
    listing('older', 'QA Intern', '2026-09-01T00:00:00Z')
  ]);
  await withServer({ env: ENV, fetch: adzuna.fetch }, async (url) => {
    const res = await fetch(url);
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual((await res.json()).jobs.map((job) => job.id), ['new', 'mid', 'old']);
    assert.strictEqual(adzuna.calls[0].searchParams.get('what'), 'software intern');
  });
});

test('repeat visits reuse the listings and do not use up the visitor limit', async () => {
  const adzuna = fakeAdzuna([listing('a', 'Software Intern')]);
  await withServer({ env: ENV, fetch: adzuna.fetch }, async (url) => {
    for (let i = 0; i < 15; i++) assert.strictEqual((await fetch(url)).status, 200);
    assert.strictEqual(adzuna.calls.length, 1);
  });
});

test('a failure is reported and not remembered', async () => {
  const adzuna = fakeAdzuna([listing('a', 'Software Intern')]);
  adzuna.state.ok = false;
  await withServer({ env: ENV, fetch: adzuna.fetch }, async (url) => {
    assert.strictEqual((await fetch(url)).status, 502);
    adzuna.state.ok = true;
    assert.strictEqual((await fetch(url)).status, 200);
  });
});
