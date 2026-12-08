import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Db } from '../electron/main/db';
import { Repo } from '../electron/main/repo';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) {
    try {
      fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
    } catch {
      /* Windows may keep the WAL handle briefly; the OS temp folder is disposable. */
    }
  }
});

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-db-'));
  dirs.push(dir);
  const db = new Db(path.join(dir, 'test.sqlite'));
  const repo = new Repo(db);
  return { dir, db, repo };
}

describe('database and repository', () => {
  test('migrates, persists and keeps counters unique', () => {
    const { dir, db, repo } = setup();
    const a = repo.findOrCreateCustomer({ phone: '0901234567', name: 'Nguyễn Văn An' });
    const b = repo.findOrCreateCustomer({ phone: '0901234567', name: 'Nguyễn Văn An' });
    expect(a.id).toBe(b.id);
    expect(a.publicId).toBe('KH00001');
    const c = repo.findOrCreateCustomer({ phone: '0912345678', name: 'Trần Bình' });
    expect(c.publicId).toBe('KH00002');
    db.close();

    const db2 = new Db(path.join(dir, 'test.sqlite'));
    const repo2 = new Repo(db2);
    expect(repo2.findCustomerByPhone('0901234567')?.name).toBe('Nguyễn Văn An');
    expect(repo2.listCustomers({ limit: 10, offset: 0 }).total).toBe(2);
    db2.close();
  });

  test('creates submissions, photos and recomputes counters', () => {
    const { db, repo } = setup();
    const customer = repo.findOrCreateCustomer({ phone: '0901234567', name: 'An' });
    const sub = repo.createSubmission({ customerId: customer.id, uploadId: 'upload-1' });
    expect(sub.code).toBe('HH0001');
    const first = repo.insertPhoto({
      submissionId: sub.id,
      customerId: customer.id,
      relPath: '2026-12-07/An_0901234567/120000_HH0001/a.jpg',
      fileName: 'a.jpg',
      ext: 'jpg',
      mime: 'image/jpeg',
      size: 1234,
      sha256: 'hash-a',
    });
    repo.insertPhoto({
      submissionId: sub.id,
      customerId: customer.id,
      relPath: '2026-12-07/An_0901234567/120000_HH0001/b.jpg',
      fileName: 'b.jpg',
      ext: 'jpg',
      mime: 'image/jpeg',
      size: 2345,
      sha256: 'hash-b',
      duplicateOfId: first.id,
    });
    repo.refreshSubmissionCounters(sub.id);
    const fresh = repo.getSubmission(sub.id)!;
    expect(fresh.photoCount).toBe(2);
    expect(fresh.totalBytes).toBe(3579);
    expect(fresh.duplicateCount).toBe(1);
    expect(repo.findDuplicate('hash-a')).toBe(1);
    expect(repo.listPhotos({ search: 'b.jpg', status: 'active', limit: 10, offset: 0 }).total).toBe(1);
    expect(repo.listCustomers({ search: '0901', limit: 10, offset: 0 }).total).toBe(1);
    db.close();
  });

  test('merges duplicate customers without losing history', () => {
    const { db, repo } = setup();
    const a = repo.findOrCreateCustomer({ phone: '0901111111', name: 'An' });
    const b = repo.findOrCreateCustomer({ phone: '0902222222', name: 'An Nguyễn' });
    const subA = repo.createSubmission({ customerId: a.id, uploadId: 'u-a' });
    const subB = repo.createSubmission({ customerId: b.id, uploadId: 'u-b' });
    repo.insertPhoto({
      submissionId: subA.id,
      customerId: a.id,
      relPath: 'a.jpg',
      fileName: 'a.jpg',
      ext: 'jpg',
      mime: 'image/jpeg',
      size: 10,
      sha256: 'a',
    });
    repo.insertPhoto({
      submissionId: subB.id,
      customerId: b.id,
      relPath: 'b.jpg',
      fileName: 'b.jpg',
      ext: 'jpg',
      mime: 'image/jpeg',
      size: 20,
      sha256: 'b',
    });
    repo.refreshSubmissionCounters(subA.id);
    repo.refreshSubmissionCounters(subB.id);
    const merged = repo.mergeCustomers(a.id, b.id);
    expect(merged.id).toBe(b.id);
    expect(repo.listSubmissions({}).total).toBe(2);
    expect(repo.listSubmissions({ customerId: b.id }).total).toBe(2);
    expect(repo.getCustomer(a.id)).toBeNull();
    expect(repo.listCustomers({ limit: 10, offset: 0 }).total).toBe(1);
    expect(repo.listPhotos({ status: 'active', customerId: b.id, limit: 10, offset: 0 }).total).toBe(2);
    db.close();
  });

  test('notification lifecycle and dashboard aggregates', () => {
    const { db, repo } = setup();
    const c = repo.findOrCreateCustomer({ phone: '0901234567', name: 'An' });
    const s = repo.createSubmission({ customerId: c.id, uploadId: 'upload-9' });
    repo.insertPhoto({
      submissionId: s.id,
      customerId: c.id,
      relPath: 'photo.jpg',
      fileName: 'photo.jpg',
      ext: 'jpg',
      mime: 'image/jpeg',
      size: 10,
      sha256: 'photo',
    });
    repo.refreshSubmissionCounters(s.id);
    const n = repo.createNotification({ submissionId: s.id, title: 'Ảnh mới', body: '1 ảnh', photoCount: 1 });
    expect(repo.unreadNotifications()).toBe(1);
    repo.markNotificationRead(n.id);
    expect(repo.unreadNotifications()).toBe(0);
    expect(repo.listNotifications().length).toBe(1);
    expect(repo.totals().submissionsTotal).toBe(1);
    expect(repo.totals().customersTotal).toBe(1);
    db.close();
  });

  test('hides and prunes submissions without files', () => {
    const { db, repo } = setup();
    const c = repo.findOrCreateCustomer({ phone: '0901234567', name: 'An' });
    const old = new Date(Date.now() - 2 * 86400000).toISOString();
    repo.createSubmission({ customerId: c.id, uploadId: 'empty-1', createdAt: old });
    expect(repo.listSubmissions({}).total).toBe(0);
    expect(repo.totals().submissionsTotal).toBe(0);
    expect(repo.todayCounts().submissions).toBe(0);
    repo.pruneEmptySubmissions(1);
    db.close();
  });
});
