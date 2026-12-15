import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

function start(env = {}, args = []) {
  return spawnSync(process.execPath, [fileURLToPath(new URL('./start.mjs', import.meta.url)), ...args], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    encoding: 'utf8',
    timeout: 10000,
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://scribeops.example.test',
      SITE_URL: '',
      DATABASE_URL: '',
      DATABASE_CA_FILE: '',
      DATABASE_SERVER_KEY_FILE: '',
      ...env,
    },
  });
}

test('production and explicit migrations require persistent storage', () => {
  for (const [env, args] of [[{}, []], [{ NODE_ENV: 'development' }, ['--migrate']]]) {
    const result = start(env, args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Set DATABASE_URL/);
    assert.doesNotMatch(result.stdout, /skipping SQL migrations|Workspace API listening/);
  }
});

test('production refuses to start when the database connection fails', () => {
  const result = start({ DATABASE_URL: 'mysql://fixture:fixture@127.0.0.1:1/fixture' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Could not connect to the database/);
  assert.doesNotMatch(result.stderr, /in-memory mock database/);
});

test('production requires an explicit HTTPS origin', () => {
  const result = start({ APP_ORIGIN: '' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /production HTTPS origin/);
});
