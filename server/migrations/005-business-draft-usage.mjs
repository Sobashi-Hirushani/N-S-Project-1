export async function migrateBusinessDraftUsage(db) {
  await db.execute(`CREATE TABLE IF NOT EXISTS business_draft_months (
    account_id CHAR(36) NOT NULL,
    month_start DATE NOT NULL,
    kind ENUM('operations','report') NOT NULL,
    used INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (account_id, month_start, kind),
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.execute(`CREATE TABLE IF NOT EXISTS business_draft_reservations (
    id CHAR(36) PRIMARY KEY,
    account_id CHAR(36) NOT NULL,
    month_start DATE NOT NULL,
    kind ENUM('operations','report') NOT NULL,
    expires_at DATETIME NOT NULL,
    INDEX (account_id, month_start, kind, expires_at),
    FOREIGN KEY (account_id, month_start, kind)
      REFERENCES business_draft_months(account_id, month_start, kind) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}
