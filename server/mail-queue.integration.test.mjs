import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { createPool } from 'mysql2/promise';
import { createMailQueue, MailThrottle, readMailQueueKey } from './mail-queue.mjs';
import { migrateMailOutbox } from './migrations/006-mail-outbox.mjs';

const uri = process.env.MAIL_TEST_DATABASE_URL;
if (uri && new URL(uri).pathname !== '/scribeops_mail_qa') {
  throw new Error('MAIL_TEST_DATABASE_URL must target the dedicated disposable scribeops_mail_qa database.');
}
test('mail outbox isolates secrets, retries across workers and enforces rolling send and actor limits', { skip: !uri }, async () => {
  const db = createPool({ uri });
  const messages = [];
  const key = readMailQueueKey(randomBytes(32).toString('hex'));
  let rejectFirst = true;
  const transport = { async send(message) {
    if (rejectFirst) { rejectFirst = false; throw new Error('temporary'); }
    messages.push(message);
  } };
  const queue = createMailQueue(db, key, transport);
  const restarted = createMailQueue(db, key, transport);
  const email = 'test@example.test';
  const message = { to: email, subject: 'Fixture', text: 'Recover with a secret test token' };
  const enqueue = (actor = randomUUID(), ttlSeconds = 1800) => queue.enqueue(message, { actor, ttlSeconds });
  try {
    await migrateMailOutbox(db);
    await migrateMailOutbox(db);
    await db.execute('DELETE FROM mail_outbox');
    await db.execute('DELETE FROM mail_dispatch_attempts');
    const actor = randomUUID();
    const scheduled = await Promise.allSettled(Array.from({ length: 6 }, () => enqueue(actor)));
    assert.equal(scheduled.filter(result => result.status === 'fulfilled').length, 5);
    assert(scheduled.find(result => result.status === 'rejected').reason instanceof MailThrottle);
    const [[first]] = await db.execute('SELECT id, payload FROM mail_outbox ORDER BY next_attempt_at, id LIMIT 1');
    assert(!first.payload.includes(Buffer.from(email)));
    assert(!first.payload.includes(Buffer.from(message.text)));

    assert.equal(await queue.dispatchNext(), true);
    const [[leased]] = await db.execute('SELECT attempts, state, next_attempt_at>UTC_TIMESTAMP(6) AS is_delayed FROM mail_outbox WHERE id=?', [first.id]);
    assert.deepEqual(leased, { attempts: 1, state: 'queued', is_delayed: 1 });
    await db.execute('UPDATE mail_outbox SET next_attempt_at=DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 SECOND) WHERE id=?', [first.id]);
    assert.equal(await restarted.dispatchNext(), true);
    assert.deepEqual(messages, [message]);
    const [[sent]] = await db.execute('SELECT attempts, state, payload FROM mail_outbox WHERE id=?', [first.id]);
    assert.deepEqual(sent, { attempts: 2, state: 'sent', payload: null });

    await enqueue(randomUUID(), -1);
    for (let i = 0; i < 10; i++) await enqueue();
    const admissions = await Promise.all(Array.from({ length: 12 }, (_, index) => (index % 2 === 0 ? queue : restarted).dispatchNext()));
    assert.equal(admissions.filter(Boolean).length, 8);
    assert.equal((await queue.status()).used, 10);
    assert.equal((await db.execute("SELECT COUNT(*) AS count FROM mail_outbox WHERE state='expired' AND payload IS NULL"))[0][0].count, 1);

    await db.execute('UPDATE mail_dispatch_attempts SET attempted_at=DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 2 MINUTE)');
    for (let i = 0; i < 89; i++) {
      await db.execute('INSERT INTO mail_dispatch_attempts VALUES (?, DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 2 MINUTE))', [randomUUID()]);
    }
    assert.equal((await queue.status()).nearLimit, true);
    assert.equal((await queue.status()).remaining, 1);
    assert.equal(await restarted.dispatchNext(), true);
    assert.equal(await queue.dispatchNext(), false);
    assert.equal((await queue.status()).used, 100);
    await db.execute('UPDATE mail_dispatch_attempts SET attempted_at=DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 25 HOUR)');
    assert.equal(await queue.dispatchNext(), true);
    assert.equal((await queue.status()).used, 1);
  } finally {
    await db.execute('DELETE FROM mail_outbox');
    await db.execute('DELETE FROM mail_dispatch_attempts');
    await db.end();
  }
});
