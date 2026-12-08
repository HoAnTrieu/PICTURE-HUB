import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type StatementSync } from 'node:sqlite';

const nowIso = () => new Date().toISOString();

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

const MIGRATIONS: string[] = [
  `
  CREATE TABLE IF NOT EXISTS counters (
    name TEXT PRIMARY KEY,
    value INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT UNIQUE NOT NULL,
    phone TEXT UNIQUE,
    phone_raw TEXT,
    name TEXT NOT NULL DEFAULT '',
    email TEXT,
    notes TEXT,
    tier TEXT NOT NULL DEFAULT 'auto',
    first_visit_at TEXT,
    last_visit_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    merged_into_id INTEGER,
    deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
  CREATE INDEX IF NOT EXISTS idx_customers_last ON customers(last_visit_at);
  CREATE INDEX IF NOT EXISTS idx_customers_merged ON customers(merged_into_id);

  CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    customer_id INTEGER,
    upload_id TEXT UNIQUE,
    receipt_token TEXT,
    status TEXT NOT NULL DEFAULT 'new',
    note TEXT,
    photo_count INTEGER NOT NULL DEFAULT 0,
    total_bytes INTEGER NOT NULL DEFAULT 0,
    duplicate_count INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'web',
    ip TEXT,
    user_agent TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_submissions_customer ON submissions(customer_id);
  CREATE INDEX IF NOT EXISTS idx_submissions_created ON submissions(created_at);
  CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status);

  CREATE TABLE IF NOT EXISTS photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    submission_id INTEGER,
    customer_id INTEGER,
    rel_path TEXT UNIQUE NOT NULL,
    file_name TEXT NOT NULL,
    ext TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    width INTEGER,
    height INTEGER,
    sha256 TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    duplicate_of_id INTEGER,
    missing_at TEXT,
    trashed_at TEXT,
    trash_path TEXT,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    mtime_ms INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_photos_customer ON photos(customer_id);
  CREATE INDEX IF NOT EXISTS idx_photos_submission ON photos(submission_id);
  CREATE INDEX IF NOT EXISTS idx_photos_created ON photos(created_at);
  CREATE INDEX IF NOT EXISTS idx_photos_sha ON photos(sha256);
  CREATE INDEX IF NOT EXISTS idx_photos_status ON photos(status);
  CREATE INDEX IF NOT EXISTS idx_photos_name ON photos(file_name);

  CREATE TABLE IF NOT EXISTS uploads (
    id TEXT PRIMARY KEY,
    customer_id INTEGER,
    status TEXT NOT NULL DEFAULT 'open',
    file_count INTEGER NOT NULL DEFAULT 0,
    total_bytes INTEGER NOT NULL DEFAULT 0,
    ip TEXT,
    user_agent TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS upload_files (
    upload_id TEXT NOT NULL,
    file_id TEXT NOT NULL,
    name TEXT NOT NULL,
    size INTEGER NOT NULL,
    received INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    temp_path TEXT,
    photo_id INTEGER,
    sha256 TEXT,
    mime TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (upload_id, file_id)
  );
  CREATE INDEX IF NOT EXISTS idx_upload_files_upload ON upload_files(upload_id);

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    submission_id INTEGER,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    photo_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    read_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at);

  CREATE TABLE IF NOT EXISTS activity_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    message TEXT NOT NULL,
    meta TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log(created_at);

  CREATE TABLE IF NOT EXISTS sync_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    added INTEGER NOT NULL DEFAULT 0,
    updated INTEGER NOT NULL DEFAULT 0,
    missing INTEGER NOT NULL DEFAULT 0,
    unmatched INTEGER NOT NULL DEFAULT 0,
    error TEXT
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  `,
  `ALTER TABLE upload_files ADD COLUMN error TEXT;`,
];

export class Db {
  readonly file: string;
  private db: DatabaseSync;
  private statements = new Map<string, StatementSync>();
  private depth = 0;

  constructor(file: string) {
    this.file = file;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA temp_store = MEMORY;');
    this.migrate();
  }

  private migrate() {
    const row = this.get<{ user_version: number }>('PRAGMA user_version');
    let version = Number(row?.user_version ?? 0);
    for (let i = version; i < MIGRATIONS.length; i++) {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        this.db.exec(MIGRATIONS[i]);
        version = i + 1;
        this.db.exec(`PRAGMA user_version = ${version}`);
        this.db.exec('COMMIT');
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }
    }
  }

  prepare(sql: string): StatementSync {
    let stmt = this.statements.get(sql);
    if (!stmt) {
      stmt = this.db.prepare(sql);
      if (this.statements.size > 300) this.statements.clear();
      this.statements.set(sql, stmt);
    }
    return stmt;
  }

  run(sql: string, params: unknown[] = []): RunResult {
    const res = this.prepare(sql).run(...(params as never[]));
    return {
      changes: Number(res.changes ?? 0),
      lastInsertRowid: Number(res.lastInsertRowid ?? 0),
    };
  }

  get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T | undefined {
    return this.prepare(sql).get(...(params as never[])) as T | undefined;
  }

  all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    return this.prepare(sql).all(...(params as never[])) as T[];
  }

  scalar<T = number>(sql: string, params: unknown[] = []): T {
    const row = this.get<Record<string, unknown>>(sql, params);
    if (!row) return 0 as unknown as T;
    const key = Object.keys(row)[0];
    return row[key] as T;
  }

  exec(sql: string) {
    this.db.exec(sql);
  }

  transaction<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.db.exec('BEGIN IMMEDIATE');
    this.depth++;
    try {
      const result = fn();
      this.depth--;
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.depth--;
      try {
        this.db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      throw err;
    }
  }

  nextCounter(name: string): number {
    const row = this.get<{ value: number }>(
      `INSERT INTO counters(name, value) VALUES (?, 1)
       ON CONFLICT(name) DO UPDATE SET value = value + 1
       RETURNING value`,
      [name],
    );
    return Number(row?.value ?? 1);
  }

  nextSubmissionCode(): string {
    const n = this.nextCounter('submission');
    return `HH${String(n).padStart(4, '0')}`;
  }

  nextCustomerCode(): string {
    const n = this.nextCounter('customer');
    return `KH${String(n).padStart(5, '0')}`;
  }

  getSetting(key: string): string | null {
    const row = this.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
    return row?.value ?? null;
  }

  setSetting(key: string, value: unknown) {
    this.run(
      `INSERT INTO settings(key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, JSON.stringify(value), nowIso()],
    );
  }

  log(type: string, message: string, meta?: Record<string, unknown> | null) {
    this.run('INSERT INTO activity_log(type, message, meta, created_at) VALUES (?, ?, ?, ?)', [
      type,
      message,
      meta ? JSON.stringify(meta) : null,
      nowIso(),
    ]);
  }

  checkpoint() {
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      /* ignore */
    }
  }

  backupTo(target: string) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const escaped = target.replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${escaped}'`);
  }

  sizeBytes(): number {
    try {
      const wal = `${this.file}-wal`;
      return fs.statSync(this.file).size + (fs.existsSync(wal) ? fs.statSync(wal).size : 0);
    } catch {
      return 0;
    }
  }

  close() {
    this.statements.clear();
    this.checkpoint();
    this.db.close();
  }
}

export { nowIso };
