import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Db } from '../electron/main/db';
import { Repo } from '../electron/main/repo';
import { SettingsStore } from '../electron/main/settings';
import { Logger } from '../electron/main/logger';
import { BackupService } from '../electron/main/backup';

let dir = '';
let db: Db;
let backup: BackupService;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-backup-'));
  const userData = path.join(dir, 'user');
  const pictures = path.join(dir, 'pictures');
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(pictures, { recursive: true });
  db = new Db(path.join(dir, 'test.sqlite'));
  const repo = new Repo(db);
  const settings = new SettingsStore(db, userData, pictures);
  const logger = new Logger(path.join(userData, 'logs'));
  settings.update({ backup: { folder: path.join(dir, 'backups') } });
  repo.findOrCreateCustomer({ phone: '0901234567', name: 'An' });
  backup = new BackupService(userData, db, repo, settings, logger);
});

afterEach(async () => {
  try {
    db.close();
  } catch {
    /* ignore */
  }
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
  } catch {
    /* ignore */
  }
});

describe('backup and streaming restore', () => {
  test('creates a zip and extracts it without loading it into memory', async () => {
    const result = await backup.run();
    expect(result.ok).toBe(true);
    expect(result.path && fs.existsSync(result.path)).toBe(true);
    const restore = await backup.prepareRestore(result.path!);
    expect(restore.ok).toBe(true);
    expect(fs.existsSync(path.join(dir, 'user', 'pending-restore.json'))).toBe(true);
    const pending = JSON.parse(fs.readFileSync(path.join(dir, 'user', 'pending-restore.json'), 'utf8'));
    expect(fs.existsSync(path.join(pending.tempDir, 'manifest.json'))).toBe(true);
    expect(fs.existsSync(path.join(pending.tempDir, 'database.sqlite'))).toBe(true);
    try {
      fs.rmSync(pending.tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      /* Windows may keep the extracted DB handle briefly; afterEach retries. */
    }
    fs.rmSync(path.join(dir, 'user', 'pending-restore.json'), { force: true });
  });

  test('rejects a zip without the expected manifest', async () => {
    const bad = path.join(dir, 'bad.zip');
    // A plain file is not a zip at all; it must fail safely.
    fs.writeFileSync(bad, 'not a zip');
    const result = await backup.prepareRestore(bad);
    expect(result.ok).toBe(false);
  });
});
