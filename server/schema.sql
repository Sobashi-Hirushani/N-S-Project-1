CREATE TABLE IF NOT EXISTS accounts (
  id CHAR(36) PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS account_details (
  account_id CHAR(36) PRIMARY KEY,
  display_name VARCHAR(120) NOT NULL,
  terms_accepted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS paid_plan_notifications (
  account_id CHAR(36) PRIMARY KEY,
  requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS workspaces (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  memory TEXT NOT NULL,
  memory_revision INT UNSIGNED NOT NULL DEFAULT 0,
  memory_saved_at DATETIME NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS memberships (
  account_id CHAR(36) NOT NULL,
  workspace_id CHAR(36) NOT NULL,
  role ENUM('owner', 'editor', 'viewer') NOT NULL,
  PRIMARY KEY (account_id, workspace_id),
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) PRIMARY KEY,
  account_id CHAR(36) NOT NULL,
  expires_at DATETIME NOT NULL,
  INDEX (expires_at),
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS documents (
  id CHAR(36) PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  kind VARCHAR(32) NOT NULL,
  title VARCHAR(160) NOT NULL,
  content MEDIUMTEXT NOT NULL,
  status ENUM('draft', 'needs-review', 'approved') NOT NULL DEFAULT 'draft',
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX (workspace_id, updated_at),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS paddle_workspace_billing (
  workspace_id CHAR(36) PRIMARY KEY,
  checkout_ref CHAR(36) NOT NULL UNIQUE,
  requested_plan VARCHAR(20) NOT NULL,
  transaction_id VARCHAR(64) UNIQUE,
  subscription_id VARCHAR(64) UNIQUE,
  customer_id VARCHAR(64),
  plan VARCHAR(20),
  status VARCHAR(30),
  period_end_ms BIGINT UNSIGNED,
  event_time_ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS team_invites (
  token_hash CHAR(64) PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  email VARCHAR(254) NOT NULL,
  role ENUM('editor', 'viewer') NOT NULL,
  expires_at DATETIME NOT NULL,
  INDEX (workspace_id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash CHAR(64) PRIMARY KEY,
  account_id CHAR(36) NOT NULL,
  expires_at DATETIME NOT NULL,
  INDEX (account_id),
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS workspace_brands (
  workspace_id CHAR(36) PRIMARY KEY,
  label VARCHAR(120) NOT NULL,
  color CHAR(7) NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS draft_usage (
  id CHAR(36) PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  kind ENUM('operations','report') NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (workspace_id, kind, created_at),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS memory_profiles (
  id CHAR(36) PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  label VARCHAR(120) NOT NULL,
  notes TEXT NOT NULL,
  profile_type ENUM('general', 'company', 'department', 'client') NOT NULL DEFAULT 'general',
  context JSON NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE (workspace_id, label),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS client_profile_logos (
  profile_id CHAR(36) PRIMARY KEY,
  png MEDIUMBLOB NOT NULL,
  FOREIGN KEY (profile_id) REFERENCES memory_profiles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS workspace_logos (
  workspace_id CHAR(36) PRIMARY KEY,
  png MEDIUMBLOB NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS email_verifications (
  account_id CHAR(36) PRIMARY KEY,
  token_hash CHAR(64) UNIQUE,
  expires_at DATETIME,
  verified_at DATETIME,
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS draft_reservations (
  id CHAR(36) PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  kind ENUM('operations','report') NOT NULL,
  created_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  INDEX (workspace_id, expires_at),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS document_guides (
  document_id CHAR(36) PRIMARY KEY,
  fields JSON NOT NULL,
  step TINYINT UNSIGNED NOT NULL,
  revision INT UNSIGNED NOT NULL,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS client_reports (
  document_id CHAR(36) PRIMARY KEY,
  payload JSON NOT NULL,
  revision INT UNSIGNED NOT NULL,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS document_versions (
  document_id CHAR(36) NOT NULL,
  revision INT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  content MEDIUMTEXT NOT NULL,
  status ENUM('draft','needs-review','approved') NOT NULL,
  archived BOOLEAN NOT NULL,
  saved_at TIMESTAMP NOT NULL,
  PRIMARY KEY (document_id, revision),
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS document_templates (
  id CHAR(36) PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  title VARCHAR(160) NOT NULL,
  kind VARCHAR(32) NOT NULL,
  content MEDIUMTEXT NOT NULL,
  UNIQUE (workspace_id, title),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS account_privacy (
  account_id CHAR(36) PRIMARY KEY,
  allow_gemini BOOLEAN NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS gemini_daily_budget (
  budget_date DATE PRIMARY KEY,
  attempts INT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS document_save_idempotency (
  workspace_id CHAR(36) NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  document_id CHAR(36) NOT NULL,
  response_json MEDIUMTEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (workspace_id, idempotency_key),
  INDEX (document_id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

