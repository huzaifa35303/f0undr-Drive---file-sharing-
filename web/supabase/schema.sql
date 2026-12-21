CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  storage_quota_bytes BIGINT NOT NULL DEFAULT 5368709120,
  age_confirmed INTEGER NOT NULL DEFAULT 1,
  accepted_terms_at TEXT,
  marketing_opt_in INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_starred INTEGER NOT NULL DEFAULT 0,
  trashed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  folder_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  storage_key TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  is_starred INTEGER NOT NULL DEFAULT 0,
  trashed_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS share_links (
  id TEXT PRIMARY KEY,
  token TEXT UNIQUE NOT NULL,
  resource_type TEXT NOT NULL CHECK(resource_type IN ('file','folder')),
  resource_id TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission TEXT NOT NULL CHECK(permission IN ('viewer','editor')),
  password_hash TEXT,
  expires_at TEXT,
  download_count BIGINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS item_shares (
  id TEXT PRIMARY KEY,
  resource_type TEXT NOT NULL CHECK(resource_type IN ('file','folder')),
  resource_id TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shared_with_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission TEXT NOT NULL CHECK(permission IN ('viewer','editor')),
  created_at TEXT NOT NULL,
  UNIQUE(resource_type, resource_id, shared_with_user_id)
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  resource_name TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS system_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level TEXT NOT NULL DEFAULT 'info',
  event TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_folders_owner_parent ON folders(owner_id, parent_id);
CREATE INDEX IF NOT EXISTS idx_files_owner_folder ON files(owner_id, folder_id);
CREATE INDEX IF NOT EXISTS idx_share_links_token ON share_links(token);
CREATE INDEX IF NOT EXISTS idx_item_shares_target ON item_shares(shared_with_user_id);
CREATE INDEX IF NOT EXISTS idx_system_logs_user ON system_logs(user_id, created_at);

ALTER TABLE users ADD COLUMN IF NOT EXISTS account_key_hash TEXT;

ALTER TABLE users ADD COLUMN IF NOT EXISTS storage_choice TEXT;

ALTER TABLE users ADD COLUMN IF NOT EXISTS key_changed BIGINT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_keys INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS access_state TEXT NOT NULL DEFAULT 'active';
ALTER TABLE users ADD COLUMN IF NOT EXISTS appeal TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS decision TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS epoch INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS epoch INTEGER NOT NULL DEFAULT -1;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device TEXT;
ALTER TABLE files ADD COLUMN IF NOT EXISTS color TEXT;
ALTER TABLE folders ADD COLUMN IF NOT EXISTS color TEXT;
CREATE TABLE IF NOT EXISTS storage_history (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, payload TEXT NOT NULL, created_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS file_descriptions (item_id TEXT PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE, description TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS folder_descriptions (item_id TEXT PRIMARY KEY REFERENCES folders(id) ON DELETE CASCADE, description TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS drive_notes (id TEXT PRIMARY KEY, kind TEXT NOT NULL, item TEXT NOT NULL, author TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, message TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS drive_requests (token TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE, expires BIGINT NOT NULL, remaining INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS drive_limits (id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, until_ms BIGINT, base_bytes BIGINT, temporary_bytes BIGINT, resume_ms BIGINT);
CREATE TABLE IF NOT EXISTS drive_usage (id TEXT REFERENCES users(id) ON DELETE CASCADE, day TEXT, bytes BIGINT NOT NULL, PRIMARY KEY(id,day));
CREATE TABLE IF NOT EXISTS drive_preferences (id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, cleanup INTEGER DEFAULT 0, checked BIGINT DEFAULT 0);
CREATE TABLE IF NOT EXISTS drive_vault (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, payload TEXT NOT NULL, bytes BIGINT NOT NULL);
ALTER TABLE files ADD COLUMN IF NOT EXISTS tags TEXT;
ALTER TABLE files ADD COLUMN IF NOT EXISTS cover TEXT;
ALTER TABLE folders ADD COLUMN IF NOT EXISTS tags TEXT;
ALTER TABLE folders ADD COLUMN IF NOT EXISTS cover TEXT;

ALTER TABLE users ADD COLUMN IF NOT EXISTS verified_email TEXT;
