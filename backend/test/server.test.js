const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../app');

const ENV = { ADZUNA_APP_ID: 'id', ADZUNA_APP_KEY: 'key', GROQ_API_KEY: 'g' };

async function withServer(options, run) {
  const server = createApp(options).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

const post = (url, body) => fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

test('serves the website files', async () => {
  await withServer({ env: ENV }, async (base) => {
    for (const path of ['/', '/index.html', '/app.js', '/styles.css']) {
      assert.strictEqual((await fetch(base + path)).status, 200, path);
    }
  });
});

test('never serves keys or server code', async () => {
  await withServer({ env: ENV }, async (base) => {
    for (const path of ['/.env', '/backend/.env', '/backend/server.js', '/server.js', '/package.json', '/_backup_original/app.js']) {
      assert.strictEqual((await fetch(base + path)).status, 404, path);
    }
  });
});

test('search-jobs asks for at least one skill', async () => {
  await withServer({ env: ENV }, async (base) => {
    const res = await post(`${base}/api/search-jobs`, { skills: [] });
    assert.strictEqual(res.status, 400);
    assert.match((await res.json()).error, /skill/i);
  });
});

test('search-jobs says when the job keys are missing', async () => {
  await withServer({ env: {} }, async (base) => {
    const res = await post(`${base}/api/search-jobs`, { skills: ['React'] });
    assert.strictEqual(res.status, 500);
    assert.match((await res.json()).error, /Adzuna/);
  });
});

test('search-jobs returns listings from the job service', async () => {
  const outside = async (url) => ({
    ok: true,
    status: 200,
    json: async () => url.includes('groq.com')
      ? { choices: [{ message: { content: '{"queries":["React Developer"]}' } }] }
      : { results: [{ id: '9', title: 'React Developer', redirect_url: 'https://example.com/9' }] }
  });
  await withServer({ env: ENV, fetch: outside }, async (base) => {
    const res = await post(`${base}/api/search-jobs`, { skills: ['React'] });
    assert.strictEqual(res.status, 200);
    assert.strictEqual((await res.json()).jobs[0].url, 'https://example.com/9');
  });
});
