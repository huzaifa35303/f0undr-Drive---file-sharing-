import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const DATA_DIR = path.resolve(process.cwd(), ".data");
const DB_PATH = path.join(DATA_DIR, "drive.sqlite");
export const BLOBS_DIR = path.join(DATA_DIR, "blobs");

let dbInstance: DatabaseSync | null = null;

function hashPasswordSync(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      storage_quota_bytes INTEGER NOT NULL DEFAULT 5368709120,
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
      size_bytes INTEGER NOT NULL,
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
      download_count INTEGER NOT NULL DEFAULT 0,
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

    CREATE INDEX IF NOT EXISTS idx_folders_owner_parent ON folders(owner_id, parent_id);
    CREATE INDEX IF NOT EXISTS idx_files_owner_folder ON files(owner_id, folder_id);
    CREATE INDEX IF NOT EXISTS idx_share_links_token ON share_links(token);
    CREATE INDEX IF NOT EXISTS idx_item_shares_target ON item_shares(shared_with_user_id);
  `);

  // Safe migration for existing databases created before users.role existed
  const userColumns = db.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>;
  if (!userColumns.some((col) => col.name === "role")) {
    db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
  }
  db.prepare("UPDATE users SET role = 'admin' WHERE email = 'demo@f0undr.drive'").run();
}

function seedDemoWorkspace(db: DatabaseSync): void {
  const existing = db.prepare("SELECT COUNT(*) as count FROM users").get() as { count: number };
  if (existing.count > 0) return;

  const now = new Date().toISOString();
  const demoId = "user-demo-001";
  const collabId = "user-alex-002";

  const insertUser = db.prepare(
    "INSERT INTO users (id, email, name, password_hash, role, storage_quota_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  insertUser.run(demoId, "demo@f0undr.drive", "Demo Workspace", hashPasswordSync("demo1234"), "admin", 5 * 1024 * 1024 * 1024, now);
  insertUser.run(collabId, "alex@f0undr.drive", "Alex Rivera", hashPasswordSync("demo1234"), "user", 5 * 1024 * 1024 * 1024, now);

  const docsFolderId = "fld-docs-001";
  const mediaFolderId = "fld-media-002";
  const sharedFolderId = "fld-shared-003";

  const insertFolder = db.prepare(
    "INSERT INTO folders (id, owner_id, parent_id, name, is_starred, trashed_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)"
  );
  insertFolder.run(docsFolderId, demoId, null, "Product Docs", 1, now, now);
  insertFolder.run(mediaFolderId, demoId, null, "Design Assets", 0, now, now);
  insertFolder.run(sharedFolderId, collabId, null, "Q4 Launch Kit", 0, now, now);

  // Create welcome README file blob
  const welcomeText = `# Welcome to f0undr Drive

Your self-hosted, Google Drive-style file storage and sharing platform.

## Included Capabilities
- Folder hierarchies, breadcrumbs, starring, rename, move, and trash/restore
- Drag-and-drop multi-file uploads with SHA-256 deduplication metadata
- Inline previews for images, PDFs, code, markdown, audio, and video
- Public share links with optional password protection, expiry, and view/edit roles
- Direct account-to-account sharing (try sharing with alex@f0undr.drive)
`;
  const welcomeBuf = Buffer.from(welcomeText, "utf8");
  const blobRelKey = `${demoId}/welcome-readme.md`;
  const blobAbsPath = path.join(BLOBS_DIR, blobRelKey);
  fs.mkdirSync(path.dirname(blobAbsPath), { recursive: true });
  fs.writeFileSync(blobAbsPath, welcomeBuf);
  const sha = crypto.createHash("sha256").update(welcomeBuf).digest("hex");

  db.prepare(
    `INSERT INTO files (id, owner_id, folder_id, name, mime_type, size_bytes, storage_key, sha256, is_starred, trashed_at, version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, ?, ?)`
  ).run(
    "file-welcome-001",
    demoId,
    null,
    "Welcome to f0undr Drive.md",
    "text/markdown",
    welcomeBuf.byteLength,
    blobRelKey,
    sha,
    1,
    now,
    now
  );

  // Create a shared file from Alex -> Demo so "Shared with me" is populated immediately
  const roadmapText = JSON.stringify(
    {
      project: "f0undr Drive",
      milestones: ["Web Workspace", "Public Share Links", "Mobile Expo Client", "S3/R2 Adapter"],
      owner: "alex@f0undr.drive",
    },
    null,
    2
  );
  const roadmapBuf = Buffer.from(roadmapText, "utf8");
  const roadmapKey = `${collabId}/launch-roadmap.json`;
  const roadmapAbs = path.join(BLOBS_DIR, roadmapKey);
  fs.mkdirSync(path.dirname(roadmapAbs), { recursive: true });
  fs.writeFileSync(roadmapAbs, roadmapBuf);
  const roadmapSha = crypto.createHash("sha256").update(roadmapBuf).digest("hex");

  db.prepare(
    `INSERT INTO files (id, owner_id, folder_id, name, mime_type, size_bytes, storage_key, sha256, is_starred, trashed_at, version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, ?, ?)`
  ).run(
    "file-roadmap-002",
    collabId,
    sharedFolderId,
    "launch-roadmap.json",
    "application/json",
    roadmapBuf.byteLength,
    roadmapKey,
    roadmapSha,
    0,
    now,
    now
  );

  db.prepare(
    `INSERT INTO item_shares (id, resource_type, resource_id, owner_id, shared_with_user_id, permission, created_at)
     VALUES (?, 'folder', ?, ?, ?, 'editor', ?)`
  ).run("share-seed-001", sharedFolderId, collabId, demoId, now);

  db.prepare(
    `INSERT INTO activity_logs (id, user_id, action, resource_type, resource_id, resource_name, details, created_at)
     VALUES (?, ?, 'upload', 'file', 'file-welcome-001', 'Welcome to f0undr Drive.md', 'Initialized demo workspace', ?)`
  ).run("act-seed-001", demoId, now);
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(BLOBS_DIR, { recursive: true });
    dbInstance = new DatabaseSync(DB_PATH);
    initSchema(dbInstance);
    seedDemoWorkspace(dbInstance);
  }
  return dbInstance;
}
