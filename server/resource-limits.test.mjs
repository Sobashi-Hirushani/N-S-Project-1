import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { boundedOperation, resourceRateLimit } from './resource-limits.mjs';

test('heavy request guards reject bursts and release concurrency slots', async (t) => {
  const app = express();
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  app.get('/rate', resourceRateLimit(1), (_req, res) => res.sendStatus(204));
  app.get('/bounded', boundedOperation(1)(async (_req, res) => {
    started.resolve();
    await finish.promise;
    res.sendStatus(204);
  }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  assert.equal((await fetch(origin + '/rate')).status, 204);
  assert.equal((await fetch(origin + '/rate')).status, 429);

  const first = fetch(origin + '/bounded');
  try {
    await started.promise;
    const second = await fetch(origin + '/bounded');
    assert.equal(second.status, 503);
    assert.equal(second.headers.get('Retry-After'), '5');
  } finally {
    finish.resolve();
    assert.equal((await first).status, 204);
  }
  assert.equal((await fetch(origin + '/bounded')).status, 204);
});
