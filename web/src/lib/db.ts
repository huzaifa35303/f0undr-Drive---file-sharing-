import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, SQLInputValue } from "node:sqlite";
import { Pool, types } from "pg";

types.setTypeParser(20, (value) => Number(value));

const DATA_DIR = path.resolve(process.cwd(), ".data");
const DB_PATH = path.join(DATA_DIR, "drive.sqlite");
export const BLOBS_DIR = path.join(DATA_DIR, "blobs");

export interface DbClient {
  queryAll<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  execute(sql: string, params?: unknown[]): Promise<void>;
}

const linkColumns = {
  max_downloads: "INTEGER",
  views: "BIGINT NOT NULL DEFAULT 0",
  last_access: "TEXT",
  notify: "INTEGER NOT NULL DEFAULT 0",
};

const migrations = [
{table:"folders",name:"icon",type:"TEXT"},
{"table":"files","name":"tags","type":"TEXT"},
{"table":"files","name":"cover","type":"TEXT"},
{"table":"folders","name":"tags","type":"TEXT"},
{"table":"folders","name":"cover","type":"TEXT"},

  {
    "table": "users",
    "name": "key_changed",
    "type": "BIGINT"
  },
  {
    "table": "users",
    "name": "failed_keys",
    "type": "INTEGER NOT NULL DEFAULT 0"
  },
  {
    "table": "users",
    "name": "access_state",
    "type": "TEXT NOT NULL DEFAULT 'active'"
  },
  {
    "table": "users",
    "name": "appeal",
    "type": "TEXT"
  },
  {
    "table": "users",
    "name": "decision",
    "type": "TEXT"
  },
  {
    "table": "users",
    "name": "epoch",
    "type": "INTEGER NOT NULL DEFAULT 0"
  },
  {
    "table": "sessions",
    "name": "epoch",
    "type": "INTEGER NOT NULL DEFAULT -1"
  },
  {
    "table": "sessions",
    "name": "device",
    "type": "TEXT"
  },
  {
    "table": "files",
    "name": "color",
    "type": "TEXT"
  },
  {
    "table": "folders",
    "name": "color",
    "type": "TEXT"
  }
];
const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    account_key_hash TEXT,
    storage_choice TEXT,
    role TEXT NOT NULL DEFAULT 'user',
    storage_quota_bytes BIGINT NOT NULL DEFAULT 5368709120,
    age_confirmed INTEGER NOT NULL DEFAULT 1,
    accepted_terms_at TEXT,
    marketing_opt_in INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  "CREATE TABLE IF NOT EXISTS storage_history (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, payload TEXT NOT NULL, created_at TEXT NOT NULL)",
  `CREATE TABLE IF NOT EXISTS verification_challenges (
    id TEXT PRIMARY KEY, purpose TEXT NOT NULL, answer TEXT NOT NULL, expires BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS login_steps (
    digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    password_hash TEXT NOT NULL, setup INTEGER NOT NULL, expires BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS verification_limits (
    id TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT UNIQUE NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    is_starred INTEGER NOT NULL DEFAULT 0,
    trashed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS files (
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
  )`,
  "CREATE TABLE IF NOT EXISTS file_descriptions (item_id TEXT PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE, description TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS folder_descriptions (item_id TEXT PRIMARY KEY REFERENCES folders(id) ON DELETE CASCADE, description TEXT NOT NULL)",
"CREATE TABLE IF NOT EXISTS drive_notes (id TEXT PRIMARY KEY, kind TEXT NOT NULL, item TEXT NOT NULL, author TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, message TEXT NOT NULL, created TEXT NOT NULL)",
"CREATE TABLE IF NOT EXISTS drive_requests (token TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE, expires BIGINT NOT NULL, remaining INTEGER NOT NULL)",
"CREATE TABLE IF NOT EXISTS drive_limits (id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, until_ms BIGINT, base_bytes BIGINT, temporary_bytes BIGINT, resume_ms BIGINT)",
"CREATE TABLE IF NOT EXISTS drive_transfers (id TEXT PRIMARY KEY, file_id TEXT NOT NULL UNIQUE REFERENCES files(id) ON DELETE CASCADE, sender TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, recipient TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, revision TEXT NOT NULL, expires BIGINT NOT NULL)",
"CREATE TABLE IF NOT EXISTS drive_tickets (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, message TEXT NOT NULL, created TEXT NOT NULL, reply TEXT)",
"CREATE TABLE IF NOT EXISTS drive_opens (owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE, opened TEXT NOT NULL, visits INTEGER NOT NULL, PRIMARY KEY(owner,file_id))",
"CREATE TABLE IF NOT EXISTS drive_usage (id TEXT REFERENCES users(id) ON DELETE CASCADE, day TEXT, bytes BIGINT NOT NULL, PRIMARY KEY(id,day))",
"CREATE TABLE IF NOT EXISTS drive_preferences (id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, cleanup INTEGER DEFAULT 0, checked BIGINT DEFAULT 0)",
"CREATE TABLE IF NOT EXISTS drive_vault (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, payload TEXT NOT NULL, bytes BIGINT NOT NULL)",
  `CREATE TABLE IF NOT EXISTS share_links (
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
  )`,
  `CREATE TABLE IF NOT EXISTS item_shares (
    id TEXT PRIMARY KEY,
    resource_type TEXT NOT NULL CHECK(resource_type IN ('file','folder')),
    resource_id TEXT NOT NULL,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    shared_with_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permission TEXT NOT NULL CHECK(permission IN ('viewer','editor')),
    created_at TEXT NOT NULL,
    UNIQUE(resource_type, resource_id, shared_with_user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS assistant_records (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    kind TEXT NOT NULL,
    payload TEXT NOT NULL,
    pinned INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY(user_id, id)
  )`,
  `CREATE TABLE IF NOT EXISTS activity_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    resource_name TEXT NOT NULL,
    details TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS system_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    level TEXT NOT NULL DEFAULT 'info',
    event TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_activity_user_time ON activity_logs(user_id,created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_steps_expiry ON login_steps(expires)`,
  `CREATE INDEX IF NOT EXISTS idx_challenge_expiry ON verification_challenges(expires)`,
  `CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id)`,
  `CREATE INDEX IF NOT EXISTS idx_files_folder ON files(folder_id)`,
  `CREATE INDEX IF NOT EXISTS idx_folders_owner_parent ON folders(owner_id, parent_id)`,
  `CREATE INDEX IF NOT EXISTS idx_files_owner_folder ON files(owner_id, folder_id)`,
  `CREATE INDEX IF NOT EXISTS idx_share_links_token ON share_links(token)`,
  `CREATE INDEX IF NOT EXISTS idx_item_shares_target ON item_shares(shared_with_user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_system_logs_user ON system_logs(user_id, created_at)`,
];

function convertPlaceholders(sql: string): string {
  let idx = 0;
  let inSingle = false;
  let out = "";
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== "\\") {
      inSingle = !inSingle;
      out += ch;
      continue;
    }
    if (ch === "?" && !inSingle) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

const globalForDb = globalThis as typeof globalThis & {
  __f0undrDriveSqlite?: DatabaseSync;
  __f0undrDrivePgPool?: Pool;
  __f0undrDrivePgReady?: Promise<void>;
};

function getSqliteClient(): DbClient {
  if (!globalForDb.__f0undrDriveSqlite) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(BLOBS_DIR, { recursive: true });
    const db = new DatabaseSync(DB_PATH);
    db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
    for (const stmt of SCHEMA_STATEMENTS) {
      db.exec(stmt);
    }
    const userColumns = db.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>;
    const colNames = new Set(userColumns.map((c) => c.name));
    if (!colNames.has("verified_email")) db.exec("ALTER TABLE users ADD COLUMN verified_email TEXT");
    if (!colNames.has("foundr_subject")) db.exec("ALTER TABLE users ADD COLUMN foundr_subject TEXT");
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_foundr_subject ON users(foundr_subject)");
    if (!colNames.has("account_key_hash")) db.exec("ALTER TABLE users ADD COLUMN account_key_hash TEXT");
    if (!colNames.has("storage_choice")) db.exec("ALTER TABLE users ADD COLUMN storage_choice TEXT");
    if (!colNames.has("role")) db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
    if (!colNames.has("age_confirmed")) db.exec("ALTER TABLE users ADD COLUMN age_confirmed INTEGER NOT NULL DEFAULT 1");
    if (!colNames.has("accepted_terms_at")) db.exec("ALTER TABLE users ADD COLUMN accepted_terms_at TEXT");
    if (!colNames.has("marketing_opt_in")) db.exec("ALTER TABLE users ADD COLUMN marketing_opt_in INTEGER NOT NULL DEFAULT 0");
    for (const {table,name,type} of migrations) {
      const columns = db.prepare("PRAGMA table_info("+table+")").all();
      if (!columns.some(c=>c.name===name)) db.exec("ALTER TABLE "+table+" ADD COLUMN "+name+" "+type);
    }
    db.prepare("UPDATE users SET key_changed=? WHERE account_key_hash IS NOT NULL AND key_changed IS NULL").run(Date.now());
    const links = db.prepare("PRAGMA table_info(share_links)").all();
    for (const [name, type] of Object.entries(linkColumns)) {
      if (!links.some(c => c.name === name)) db.exec("ALTER TABLE share_links ADD COLUMN " + name + " " + type);
    }
    globalForDb.__f0undrDriveSqlite = db;
  }

  const sqlite = globalForDb.__f0undrDriveSqlite;
  return {
    async queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      return sqlite.prepare(sql).all(...(params as SQLInputValue[])) as T[];
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
      return sqlite.prepare(sql).get(...(params as SQLInputValue[])) as T | undefined;
    },
    async execute(sql: string, params: unknown[] = []): Promise<void> {
      sqlite.prepare(sql).run(...(params as SQLInputValue[]));
    },
  };
}

async function getPgClient(): Promise<DbClient> {
  const connectionString = process.env.DATABASE_URL!;
  if (!globalForDb.__f0undrDrivePgPool) {
    const isLocal = connectionString.includes("localhost") || connectionString.includes("127.0.0.1");
    globalForDb.__f0undrDrivePgPool = new Pool({
      connectionString,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
      max: 10,
    });
  }

  const pool = globalForDb.__f0undrDrivePgPool;
  if (!globalForDb.__f0undrDrivePgReady) {
    globalForDb.__f0undrDrivePgReady = (async () => {
      const setup = [
        ...SCHEMA_STATEMENTS,
        "ALTER TABLE drive_transfers ENABLE ROW LEVEL SECURITY",
        "ALTER TABLE drive_tickets ENABLE ROW LEVEL SECURITY",
        "ALTER TABLE drive_opens ENABLE ROW LEVEL SECURITY",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS verified_email TEXT",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS foundr_subject TEXT",
        "CREATE UNIQUE INDEX IF NOT EXISTS users_foundr_subject ON users(foundr_subject)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS account_key_hash TEXT",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS storage_choice TEXT",
        ...migrations.map(({table,name,type}) => "ALTER TABLE "+table+" ADD COLUMN IF NOT EXISTS "+name+" "+type),
        ...Object.entries(linkColumns).map(([name,type]) => "ALTER TABLE share_links ADD COLUMN IF NOT EXISTS "+name+" "+type),
        "UPDATE users SET key_changed=CAST(EXTRACT(EPOCH FROM CURRENT_TIMESTAMP)*1000 AS BIGINT) WHERE account_key_hash IS NOT NULL AND key_changed IS NULL"
      ];
      await pool.query(setup.join(";\n"));
    })().catch(error => {
      globalForDb.__f0undrDrivePgReady = undefined;
      throw error;
    });
  }
  await globalForDb.__f0undrDrivePgReady;

  return {
    async queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const res = await pool.query(convertPlaceholders(sql), params);
      return res.rows as T[];
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
      const res = await pool.query(convertPlaceholders(sql), params);
      return res.rows[0] as T | undefined;
    },
    async execute(sql: string, params: unknown[] = []): Promise<void> {
      await pool.query(convertPlaceholders(sql), params);
    },
  };
}

export async function getDb(): Promise<DbClient> {
  if (process.env.DATABASE_URL) {
    return getPgClient();
  }
  return getSqliteClient();
}
