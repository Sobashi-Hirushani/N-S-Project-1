import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';

export class MailThrottle extends Error {
  constructor() { super('Too many email requests. Try again in 15 minutes.'); }
}

const perMinute = 10;
const perDay = 100;
const retryDelays = [30, 120, 480];
const perUser = 5;

export function readMailQueueKey(value) {
  if (!/^[a-f0-9]{64}$/i.test(value ?? '')) throw new Error('MAIL_QUEUE_ENCRYPTION_KEY must be 64 hexadecimal characters when SMTP is configured.');
  return Buffer.from(value, 'hex');
}

export function createMailQueue(db, key, transport) {
  function encrypt(id, message) {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(Buffer.from(id));
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(message), 'utf8'), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]);
  }

  function decrypt(id, bytes) {
    const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(id));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'));
  }

  async function locked(action) {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute('SELECT id FROM mail_queue_lock WHERE id=1 FOR UPDATE');
      const result = await action(connection);
      await connection.commit();
      return result;
    } finally {
      try { await connection.rollback(); } finally { connection.release(); }
    }
  }

  async function enqueue(message, { actor, ttlSeconds }) {
    const id = randomUUID();
    const scope = createHash('sha256').update(actor.toLowerCase()).digest('hex');
    await locked(async connection => {
      const [[recent]] = await connection.execute(`SELECT COUNT(*) AS count FROM mail_outbox
        WHERE throttle_key=? AND created_at>DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 15 MINUTE)`, [scope]);
      if (Number(recent.count) >= perUser) throw new MailThrottle();
      await connection.execute(`INSERT INTO mail_outbox (id, throttle_key, payload, expires_at)
        VALUES (?, ?, ?, TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP(6)))`, [id, scope, encrypt(id, message), ttlSeconds]);
    });
    return { queued: true };
  }

  async function counts(connection = db) {
    const [[row]] = await connection.execute(`SELECT COUNT(*) AS today,
      COUNT(IF(attempted_at>DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 MINUTE),1,NULL)) AS minute
      FROM mail_dispatch_attempts WHERE attempted_at>DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 DAY)`);
    return { minute: Number(row.minute), today: Number(row.today) };
  }

  async function status() {
    const { today } = await counts();
    const [[waiting]] = await db.execute("SELECT COUNT(*) AS count FROM mail_outbox WHERE state='queued' AND expires_at>UTC_TIMESTAMP(6)");
    return { used: today, limit: perDay, remaining: Math.max(0, perDay - today), nearLimit: today >= 80, queued: Number(waiting.count) };
  }

  async function claim() {
    return locked(async connection => {
      await connection.execute(`UPDATE mail_outbox SET state='expired', payload=NULL
        WHERE state='queued' AND expires_at<=UTC_TIMESTAMP(6)`);
      await connection.execute(`DELETE FROM mail_outbox WHERE state<>'queued' AND created_at<DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 DAY)`);
      await connection.execute('DELETE FROM mail_dispatch_attempts WHERE attempted_at<=DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 DAY)');
      const { minute, today } = await counts(connection);
      if (minute >= perMinute || today >= perDay) return null;
      const [[job]] = await connection.execute(`SELECT id, payload, attempts FROM mail_outbox WHERE state='queued'
        AND next_attempt_at<=UTC_TIMESTAMP(6) AND expires_at>UTC_TIMESTAMP(6) ORDER BY next_attempt_at, id LIMIT 1 FOR UPDATE`);
      if (!job) return null;
      if (job.attempts >= retryDelays.length + 1) {
        await connection.execute("UPDATE mail_outbox SET state='failed', payload=NULL WHERE id=?", [job.id]);
        return null;
      }
      // Leave a lease for process restarts and commit the quota charge before contacting SMTP.
      await connection.execute('UPDATE mail_outbox SET attempts=attempts+1, next_attempt_at=DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 2 MINUTE) WHERE id=?', [job.id]);
      await connection.execute('INSERT INTO mail_dispatch_attempts (id) VALUES (?)', [randomUUID()]);
      return { ...job, attempts: job.attempts + 1 };
    });
  }

  async function dispatchNext() {
    const job = await claim();
    if (!job) return false;
    let delivered = false;
    try {
      await transport.send(decrypt(job.id, job.payload));
      delivered = true;
    } catch { /* Keep provider details and message contents out of logs. */ }
    const delay = retryDelays[job.attempts - 1];
    if (!delivered && delay !== undefined) {
      await db.execute(`UPDATE mail_outbox SET next_attempt_at=TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP(6))
        WHERE id=? AND attempts=? AND state='queued'`, [delay, job.id, job.attempts]);
    } else {
      await db.execute("UPDATE mail_outbox SET state=?, payload=NULL WHERE id=? AND attempts=? AND state='queued'",
        [delivered ? 'sent' : 'failed', job.id, job.attempts]);
    }
    return true;
  }

  function start() {
    let running;
    const timer = setInterval(() => {
      if (!running) running = dispatchNext().catch(() => {
        console.error('The email queue could not dispatch a message.');
      }).finally(() => { running = undefined; });
    }, 5000);
    timer.unref();
    return async () => { clearInterval(timer); await running; };
  }

  return { enqueue, dispatchNext, start, status };
}
