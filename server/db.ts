import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const INSTANCE_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'instance');
export const UPLOAD_DIR = path.join(INSTANCE_DIR, 'uploads');
const DB_PATH = path.join(INSTANCE_DIR, 'conjin.db');

let dbInstance: DatabaseSync | null = null;

export function closeDb(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors during shutdown
    }
    dbInstance = null;
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(INSTANCE_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });

  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  createSchema(db);
  seedDatabase(db);

  dbInstance = db;
  return db;
}

function createSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mobile_number TEXT NOT NULL UNIQUE,
      mobile_verified INTEGER NOT NULL DEFAULT 0,
      mobile_alerts_enabled INTEGER NOT NULL DEFAULT 1,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      birth_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,
      avatar_url TEXT,
      age INTEGER NOT NULL,
      city TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'members', 'public')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS interests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_interests (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      interest_id INTEGER NOT NULL REFERENCES interests(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, interest_id)
    );

    CREATE TABLE IF NOT EXISTS preferences (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      min_age INTEGER NOT NULL DEFAULT 18,
      max_age INTEGER NOT NULL DEFAULT 65,
      preferred_city TEXT NOT NULL DEFAULT '',
      prioritize_shared_interests INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS connection_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS connections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_a_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_b_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_a_id, user_b_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      connection_id INTEGER NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reported_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved', 'dismissed')),
      admin_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS blocked_users (
      blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (blocker_id, blocked_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      target_mobile TEXT NOT NULL DEFAULT '',
      channel TEXT NOT NULL DEFAULT 'mobile_push',
      delivery_status TEXT NOT NULL DEFAULT 'delivered',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      passcode_hash TEXT NOT NULL,
      is_locked INTEGER NOT NULL DEFAULT 1 CHECK (is_locked = 1),
      claimed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TRIGGER IF NOT EXISTS prevent_admin_password_update
    BEFORE UPDATE ON admin_config
    BEGIN
      SELECT RAISE(ABORT, 'Admin password is permanently locked and cannot be changed');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_admin_password_delete
    BEFORE DELETE ON admin_config
    BEGIN
      SELECT RAISE(ABORT, 'Admin password is permanently locked and cannot be deleted');
    END;

    CREATE TABLE IF NOT EXISTS mobile_otps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mobile_number TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'mobile_verified')) {
    db.exec('ALTER TABLE users ADD COLUMN mobile_verified INTEGER NOT NULL DEFAULT 0');
  }

  const adminCols = db.prepare('PRAGMA table_info(admin_config)').all() as Array<{ name: string }>;
  if (!adminCols.some((c) => c.name === 'is_locked')) {
    db.exec('ALTER TABLE admin_config ADD COLUMN is_locked INTEGER NOT NULL DEFAULT 1');
  }
}

function seedDatabase(db: DatabaseSync): void {
  const existingInterests = db.prepare('SELECT COUNT(*) as count FROM interests').get() as { count: number };
  if (existingInterests.count === 0) {
    const interestsSeed: Array<[string, string]> = [
      ['Analog Photography', 'Creative Arts'],
      ['Architecture', 'Creative Arts'],
      ['Electronic Music', 'Creative Arts'],
      ['Ceramics', 'Creative Arts'],
      ['Product Design', 'Technology & Craft'],
      ['Creative Coding', 'Technology & Craft'],
      ['Acoustic Engineering', 'Technology & Craft'],
      ['Open Hardware', 'Technology & Craft'],
      ['Trail Running', 'Outdoors & Wellness'],
      ['Alpine Climbing', 'Outdoors & Wellness'],
      ['Cycling', 'Outdoors & Wellness'],
      ['Urban Gardening', 'Outdoors & Wellness'],
      ['Specialty Coffee', 'Culture & Dialogue'],
      ['Indie Cinema', 'Culture & Dialogue'],
      ['Literary Fiction', 'Culture & Dialogue'],
      ['Culinary Arts', 'Culture & Dialogue'],
    ];
    const insertInterest = db.prepare('INSERT INTO interests (name, category) VALUES (?, ?)');
    for (const [name, category] of interestsSeed) {
      insertInterest.run(name, category);
    }
  }
}
