import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Db } from '../electron/main/db';
import { Repo } from '../electron/main/repo';

let dir = '';
afterEach(() => {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    /* ignore */
  }
});

describe('50,000 photo library', () => {
  test('indexed pagination and search stay fast', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-perf-'));
    const db = new Db(path.join(dir, 'perf.sqlite'));
    const repo = new Repo(db);
    const customer = repo.findOrCreateCustomer({ phone: '0901234567', name: 'Khách Lớn' });
    const sub = repo.createSubmission({ customerId: customer.id, uploadId: 'bulk' });
    repo.refreshSubmissionCounters(sub.id);

    const started = Date.now();
    db.transaction(() => {
      for (let i = 0; i < 50_000; i++) {
        const day = String(1 + (i % 28)).padStart(2, '0');
        db.run(
          `INSERT INTO photos(submission_id, customer_id, rel_path, file_name, ext, mime, size, sha256, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
          [
            sub.id,
            customer.id,
            `2026-01-${day}/Khach_0901234567/120000_HH0001/photo-${i}.jpg`,
            `photo-${i}.jpg`,
            'jpg',
            'image/jpeg',
            2_000_000 + (i % 5000),
            `hash-${i}`,
            new Date(Date.UTC(2026, 0, Number(day), 10, 0, i % 60)).toISOString(),
            new Date().toISOString(),
          ],
        );
      }
    });
    const insertMs = Date.now() - started;
    console.log(`insert 50k: ${insertMs}ms`);

    const t1 = Date.now();
    const page = repo.listPhotos({ status: 'active', limit: 120, offset: 49_800, sort: 'newest' });
    const pageMs = Date.now() - t1;
    expect(page.total).toBe(50_000);
    expect(page.items.length).toBe(120);

    const t2 = Date.now();
    const search = repo.listPhotos({ status: 'active', search: 'photo-49999', limit: 50, offset: 0 });
    const searchMs = Date.now() - t2;
    expect(search.total).toBeGreaterThanOrEqual(1);

    const t3 = Date.now();
    const total = repo.totals();
    const totalsMs = Date.now() - t3;
    expect(total.photosTotal).toBe(50_000);

    console.log(`page: ${pageMs}ms, search: ${searchMs}ms, totals: ${totalsMs}ms`);
    expect(pageMs).toBeLessThan(800);
    expect(searchMs).toBeLessThan(1200);
    expect(totalsMs).toBeLessThan(500);
    db.close();
  }, 120_000);
});
