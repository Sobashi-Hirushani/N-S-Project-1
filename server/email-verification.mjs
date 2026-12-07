import { MailThrottle } from './mail-queue.mjs';
import { randomBytes } from 'node:crypto';

export function requireVerifiedEmail(req, res, next) {
  if (req.account.emailVerified) return next();
  return res.status(403).json({ error: 'Verify your email address to continue.' });
}

export function mountEmailVerification({ app, db, authenticated, digest, sendVerification }) {
  app.get('/api/auth/email-verification', authenticated, (_req, res) => res.json({ available: Boolean(sendVerification) }));
  app.post('/api/auth/email-verification', authenticated, async (req, res) => {
    if (req.account.emailVerified) return res.sendStatus(204);
    if (!sendVerification) return res.status(503).json({ error: 'Verification email is unavailable. Contact support.' });
    const token = randomBytes(32).toString('hex');
    const hash = digest(token);
    await db.execute('INSERT IGNORE INTO email_verifications (account_id) VALUES (?)', [req.account.id]);
    const [result] = await db.execute(
      'UPDATE email_verifications SET token_hash=?, expires_at=DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE) WHERE account_id=? AND verified_at IS NULL AND (expires_at IS NULL OR expires_at <= DATE_ADD(UTC_TIMESTAMP(), INTERVAL 29 MINUTE))',
      [hash, req.account.id],
    );
    if (!result.affectedRows) return res.status(429).json({ error: 'Wait one minute before requesting another code.' });
    try {
      await sendVerification({ email: req.account.email, token, accountId: req.account.id });
    } catch (error) {
      await db.execute('UPDATE email_verifications SET token_hash=NULL, expires_at=NULL WHERE account_id=? AND token_hash=?',
        [req.account.id, hash]);
      if (error instanceof MailThrottle) return res.set('Retry-After', '900').status(429).json({ error: error.message });
      return res.status(503).json({ error: 'Verification email could not be requested. Try again.' });
    }
    return res.sendStatus(204);
  });

  app.post('/api/auth/email-verification/confirm', authenticated, async (req, res) => {
    const token = req.body?.token;
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
      return res.status(400).json({ error: 'Enter the 64-character code from your verification email.' });
    }
    const [result] = await db.execute(
      'UPDATE email_verifications SET verified_at=UTC_TIMESTAMP(), token_hash=NULL, expires_at=NULL WHERE account_id=? AND token_hash=? AND expires_at>UTC_TIMESTAMP() AND verified_at IS NULL',
      [req.account.id, digest(token)],
    );
    if (!result.affectedRows) return res.status(400).json({ error: 'The verification code is invalid or expired.' });
    return res.sendStatus(204);
  });
}
