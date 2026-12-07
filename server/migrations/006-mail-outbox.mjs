export async function migrateMailOutbox(db) {
  await db.execute(`CREATE TABLE IF NOT EXISTS mail_queue_lock (
    id TINYINT UNSIGNED PRIMARY KEY
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.execute('INSERT IGNORE INTO mail_queue_lock VALUES (1)');
  await db.execute(`CREATE TABLE IF NOT EXISTS mail_outbox (
    id CHAR(36) PRIMARY KEY,
    throttle_key CHAR(64) NOT NULL,
    payload MEDIUMBLOB,
    state ENUM('queued','sent','failed','expired') NOT NULL DEFAULT 'queued',
    attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    created_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6),
    next_attempt_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6),
    expires_at DATETIME(6) NOT NULL,
    INDEX (state, next_attempt_at),
    INDEX (throttle_key, created_at),
    INDEX (created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.execute(`CREATE TABLE IF NOT EXISTS mail_dispatch_attempts (
    id CHAR(36) PRIMARY KEY,
    attempted_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6),
    INDEX (attempted_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}
