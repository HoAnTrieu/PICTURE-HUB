import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Db } from '../electron/main/db';
import { Repo } from '../electron/main/repo';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
    } catch {
      /* Windows may hold the WAL briefly. */
    }
  }
});

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-notif-'));
  dirs.push(dir);
  const db = new Db(path.join(dir, 'test.sqlite'));
  const repo = new Repo(db);
  const customer = repo.findOrCreateCustomer({ phone: '0901234567', name: 'Nguyễn Văn An' });
  const submission = repo.createSubmission({ customerId: customer.id, uploadId: 'upload-notif-1' });
  return { dir, db, repo, submission };
}

describe('notification lifecycle', () => {
  test('new → unread → read → delete keeps the submission and photos', () => {
    const { db, repo, submission } = setup();
    const first = repo.createNotification({ submissionId: submission.id, title: 'Ảnh mới', body: '2 ảnh', photoCount: 2 });
    const second = repo.createNotification({ submissionId: submission.id, title: 'Ảnh mới', body: '1 ảnh', photoCount: 1 });
    expect(repo.unreadNotifications()).toBe(2);
    expect(repo.listNotifications()[0].id).toBe(second.id);

    repo.markNotificationRead(first.id);
    expect(repo.unreadNotifications()).toBe(1);
    expect(repo.getNotification(first.id)?.readAt).not.toBeNull();

    repo.markAllNotificationsRead();
    expect(repo.unreadNotifications()).toBe(0);

    repo.deleteReadNotifications();
    expect(repo.listNotifications().length).toBe(0);
    expect(repo.getSubmission(submission.id)?.id).toBe(submission.id);
    db.close();
  });

  test('read state and deleted history survive a restart', () => {
    const { dir, db, repo, submission } = setup();
    const one = repo.createNotification({ submissionId: submission.id, title: 'A', body: 'a', photoCount: 1 });
    repo.createNotification({ submissionId: submission.id, title: 'B', body: 'b', photoCount: 1 });
    repo.markNotificationRead(one.id);
    repo.deleteNotification(one.id);
    db.close();

    const reopened = new Db(path.join(dir, 'test.sqlite'));
    const repo2 = new Repo(reopened);
    const list = repo2.listNotifications();
    expect(list.length).toBe(1);
    expect(list[0].title).toBe('B');
    expect(repo2.unreadNotifications()).toBe(1);
    repo2.deleteAllNotifications();
    expect(repo2.listNotifications().length).toBe(0);
    expect(repo2.getSubmission(submission.id)?.id).toBe(submission.id);
    reopened.close();
  });
});
