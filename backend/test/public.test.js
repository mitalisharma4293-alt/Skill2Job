const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../app');

async function withServer(options, run) {
  const server = createApp(options).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

const post = (url, body, ip) => fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(ip && { 'X-Forwarded-For': ip }) },
  body: JSON.stringify(body)
});

test('one visitor cannot flood the paid services', async () => {
  await withServer({ env: {} }, async (base) => {
    const url = `${base}/api/search-jobs`;
    for (let i = 0; i < 10; i++) assert.strictEqual((await post(url, { skills: [] }, '1.1.1.1')).status, 400);
    const blocked = await post(url, { skills: [] }, '1.1.1.1');
    assert.strictEqual(blocked.status, 429);
    assert.match((await blocked.json()).error, /try again/i);
    assert.strictEqual((await post(url, { skills: [] }, '2.2.2.2')).status, 400);
    assert.strictEqual((await fetch(base + '/')).status, 200);
  });
});

test('all visitors together have an hourly cap', async () => {
  await withServer({ env: {} }, async (base) => {
    let last;
    for (let i = 0; i <= 200; i++) last = await post(`${base}/api/chat-three`, {}, `10.0.${Math.floor(i / 250)}.${i}`);
    assert.strictEqual(last.status, 429);
  });
});

test('very long AI questions are refused', async () => {
  await withServer({ env: { GROQ_API_KEY: 'g' } }, async (base) => {
    const res = await post(`${base}/api/chat-three`, { question: 'x'.repeat(501) });
    assert.strictEqual(res.status, 400);
  });
});

test('AI service errors do not leak account details to visitors', async () => {
  const outside = async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'limit for org_secret123' } }) });
  await withServer({ env: { GROQ_API_KEY: 'g' }, fetch: outside }, async (base) => {
    const res = await post(`${base}/api/chat-three`, { question: 'hi' });
    assert.strictEqual(res.status, 502);
    assert.doesNotMatch((await res.json()).error, /org_secret123/);
  });
});

test('AI is asked for complete, short answers without tables', async () => {
  const sent = [];
  const outside = async (url, options) => {
    sent.push(JSON.parse(options.body));
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) };
  };
  await withServer({ env: { GROQ_API_KEY: 'g' }, fetch: outside }, async (base) => {
    await post(`${base}/api/chat-three`, { question: 'hi' });
    assert.strictEqual(sent.length, 3);
    for (const body of sent) {
      assert.ok(body.max_tokens >= 1500, `max_tokens ${body.max_tokens}`);
      assert.match(body.messages[0].content, /under 180 words/);
      assert.match(body.messages[0].content, /Do not use tables/);
    }
  });
});
