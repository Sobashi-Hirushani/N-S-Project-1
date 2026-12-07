import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from './app.mjs';

test('support forms validate consent and queue only well-formed requests', async t => {
  const origin = 'http://support.example.test';
  const delivered = [];
  const app = createApp({ origin, secureCookies: false, sendSupport: async message => { delivered.push(message); } });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/support';
  const request = (body, source = origin) => fetch(url, {
    method: 'POST', headers: { Origin: source, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const support = { name: 'Example person', email: 'person@example.test', message: 'Please help.', topic: 'support' };
  const custom = { ...support, topic: 'custom-plan', company: 'Example team', teamSize: '6' };
  assert.equal((await request(support, 'https://unrelated.example.test')).status, 403);
  assert.equal((await request(custom)).status, 400);
  assert.equal((await request({ ...support, website: 'filled' })).status, 204);
  assert.equal(delivered.length, 0);
  assert.equal((await request(support)).status, 204);
  assert.equal((await request({ ...custom, consent: 'on' })).status, 204);
  const form = await fetch(url, {
    method: 'POST', headers: { Origin: origin }, body: new URLSearchParams(support),
  });
  assert.equal(form.status, 200);
  assert.match(await form.text(), /Your message was sent/);
  assert.deepEqual(delivered.map(message => message.topic), ['support', 'custom-plan', 'support']);
});
