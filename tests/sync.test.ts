import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Db } from '../electron/main/db';
import { Repo } from '../electron/main/repo';
import { SettingsStore } from '../electron/main/settings';
import { Logger } from '../electron/main/logger';
import { SyncService } from '../electron/main/sync';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

let dir = '';
let db: Db;
let repo: Repo;
let settings: SettingsStore;
let sync: SyncService;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-sync-'));
  const userData = path.join(dir, 'user');
  const pictures = path.join(dir, 'pictures');
  db = new Db(path.join(dir, 'test.sqlite'));
  repo = new Repo(db);
  settings = new SettingsStore(db, userData, pictures);
  sync = new SyncService(repo, db, settings, new Logger(path.join(userData, 'logs')));
});

afterEach(() => {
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

function writeRel(rel: string, content = png) {
  const abs = path.join(settings.get().storage.root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
  return abs;
}

describe('library sync with Windows Explorer', () => {
  test('imports unknown files, follows renames, missing files and reappearance', async () => {
    const rel = '2026-12-07/unknown/a.png';
    writeRel(rel);
    let state = await sync.full('manual');
    expect(state.error).toBeNull();
    expect(state.added).toBe(1);
    const photo = repo.getPhotoByRelPath(rel)!;
    expect(photo.customerId).toBeNull();
    expect(photo.status).toBe('active');
    const submission = repo.getSubmission(photo.submissionId!)!;
    expect(submission.source).toBe('sync');

    // rename is detected by content, not duplicated
    const abs = path.join(settings.get().storage.root, rel);
    const moved = path.join(path.dirname(abs), 'b.png');
    fs.renameSync(abs, moved);
    state = await sync.full('manual');
    expect(state.updated).toBeGreaterThanOrEqual(1);
    expect(repo.listPhotos({ status: 'active', limit: 10, offset: 0 }).total).toBe(1);
    const renamed = repo.getPhotoByRelPath('2026-12-07/unknown/b.png')!;
    expect(renamed.id).toBe(photo.id);

    // deletion only marks missing and keeps history
    fs.rmSync(moved);
    state = await sync.full('manual');
    expect(state.missing).toBeGreaterThanOrEqual(1);
    const missing = repo.getPhotoByRelPath('2026-12-07/unknown/b.png')!;
    expect(missing.status).toBe('missing');
    expect(repo.getSubmission(missing.submissionId!)).not.toBeNull();

    // reappearance restores the same row
    fs.writeFileSync(moved, png);
    state = await sync.full('manual');
    expect(repo.getPhotoByRelPath('2026-12-07/unknown/b.png')!.status).toBe('active');
  });

  test('detects duplicate content while keeping both files', async () => {
    writeRel('2026-12-07/unknown/a.png');
    await sync.full('manual');
    writeRel('2026-12-07/unknown/copy.png');
    await sync.full('manual');
    const list = repo.listPhotos({ status: 'active', limit: 10, offset: 0 });
    expect(list.total).toBe(2);
    expect(list.items.filter((p) => p.duplicateOfId !== null).length).toBe(1);
  });

  test('matches a submission folder by HH code without a time prefix', async () => {
    const customer = repo.findOrCreateCustomer({ phone: '0901234567', name: 'Nguyễn Văn An' });
    const submission = repo.createSubmission({ customerId: customer.id, code: 'HH0042' });
    writeRel('2026-12-07/Nguyễn Văn An_0901234567/HH0042/a.png');
    const state = await sync.full('manual');
    expect(state.error).toBeNull();
    const photo = repo.getPhotoByRelPath('2026-12-07/Nguyễn Văn An_0901234567/HH0042/a.png')!;
    expect(photo.submissionId).toBe(submission.id);
    expect(photo.customerId).toBe(customer.id);
  });

  test('can assign unknown submissions to a customer without moving files', async () => {
    writeRel('2026-12-07/unknown/a.png');
    await sync.full('manual');
    const photo = repo.getPhotoByRelPath('2026-12-07/unknown/a.png')!;
    const customer = repo.findOrCreateCustomer({ phone: '0901234567', name: 'Nguyễn Văn An' });
    const updated = repo.assignSubmissionCustomer(photo.submissionId!, customer.id);
    expect(updated.customerId).toBe(customer.id);
    const after = repo.getPhoto(photo.id)!;
    expect(after.customerId).toBe(customer.id);
    expect(fs.existsSync(path.join(settings.get().storage.root, after.relPath))).toBe(true);
  });
});
