import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Db } from '../electron/main/db';
import { Repo } from '../electron/main/repo';
import { SettingsStore } from '../electron/main/settings';
import { Logger } from '../electron/main/logger';
import { UploadService } from '../electron/main/uploads';
import sharp from 'sharp';
import type { ThumbService } from '../electron/main/thumbnails';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

let dir = '';
let db: Db;
let repo: Repo;
let settings: SettingsStore;
let uploads: UploadService;

function id() {
  return crypto.randomUUID();
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-upload-'));
  const userData = path.join(dir, 'user');
  const pictures = path.join(dir, 'pictures');
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(pictures, { recursive: true });
  db = new Db(path.join(dir, 'test.sqlite'));
  repo = new Repo(db);
  settings = new SettingsStore(db, userData, pictures);
  const logger = new Logger(path.join(userData, 'logs'));
  const thumbs = {
    dimensions: async () => ({ width: 1, height: 1 }),
    ensure: async () => null,
    invalidate: () => undefined,
    heicPreview: async () => Buffer.alloc(0),
  } as unknown as ThumbService;
  uploads = new UploadService(db, repo, settings, logger, thumbs);
  repo.findOrCreateCustomer({ phone: '0901234567', name: 'Nguyễn Văn An' });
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

async function createUpload(files: { name: string; buffer: Buffer }[], uploadId = id()) {
  const manifest = files.map((f) => ({ fileId: id(), name: f.name, size: f.buffer.length, type: 'image/png' }));
  const state = await uploads.start({
    uploadId,
    customerId: repo.findCustomerByPhone('0901234567')!.id,
    files: manifest,
  });
  const byId = new Map<string, Buffer>(manifest.map((m, i) => [m.fileId, files[i].buffer]));
  return { uploadId, state, buffers: state.files.map((f) => byId.get(f.fileId)!) };
}

async function sendAll(uploadId: string, files: { fileId: string; name: string; size: number }[], buffers: Buffer[]) {
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const buf = buffers[i];
    const half = Math.ceil(buf.length / 2);
    await uploads.writeChunk(uploadId, file.fileId, 0, buf.subarray(0, half));
    await uploads.writeChunk(uploadId, file.fileId, half, buf.subarray(half));
    await uploads.completeFile(uploadId, file.fileId);
  }
}

describe('upload pipeline', () => {
  test('accepts chunks, resumes by offset, stores the original and is idempotent', async () => {
    const { uploadId, state, buffers } = await createUpload([
      { name: 'Ảnh đẹp.PNG', buffer: png },
      { name: 'Ảnh đẹp.PNG', buffer: Buffer.concat([png, Buffer.from([1, 2, 3])]) },
    ]);
    expect(state.files.length).toBe(2);
    const files = state.files;
    await sendAll(uploadId, files, buffers);
    const res = await uploads.completeUpload(uploadId);
    expect(res.submission.photoCount).toBe(2);
    expect(res.submission.code).toBe('HH0001');

    const list = repo.listPhotos({ submissionId: res.submission.id, status: 'active', limit: 20, offset: 0 });
    expect(list.total).toBe(2);
    const paths = list.items.map((p) => p.relPath);
    expect(new Set(paths).size).toBe(2);
    expect(paths.every((p) => p.endsWith('.png'))).toBe(true);
    expect(paths[0]).toContain('2026-');
    for (const photo of list.items) {
      const abs = path.join(settings.get().storage.root, photo.relPath);
      expect(fs.existsSync(abs)).toBe(true);
      expect(fs.statSync(abs).size).toBe(photo.size);
    }

    // Resuming the same upload must not create new photos.
    const again = uploads.getState(uploadId);
    expect(again.files.length).toBe(2);
    expect(repo.listPhotos({ submissionId: res.submission.id, status: 'active', limit: 20, offset: 0 }).total).toBe(2);
    const dup = await uploads.completeFile(uploadId, files[0].fileId);
    expect(list.items.some((p) => p.id === dup.photoId)).toBe(true);
    expect(repo.listNotifications().length).toBe(1);
    expect(repo.unreadNotifications()).toBe(1);
  });

  test('keeps concurrent same-name files in one HH folder', async () => {
    const { uploadId, state, buffers } = await createUpload([
      { name: 'IMG_001.PNG', buffer: png },
      { name: 'IMG_001.PNG', buffer: Buffer.concat([png, Buffer.from([9])]) },
    ]);
    for (let i = 0; i < state.files.length; i++) {
      const file = state.files[i];
      await uploads.writeChunk(uploadId, file.fileId, 0, buffers[i]);
    }
    await Promise.all(state.files.map((file) => uploads.completeFile(uploadId, file.fileId)));
    const list = repo.listPhotos({ status: 'active', limit: 20, offset: 0 });
    expect(list.total).toBe(2);
    const dirs = new Set(list.items.map((p) => p.relPath.split('/').slice(0, -1).join('/')));
    expect(dirs.size).toBe(1);
    const dir = [...dirs][0];
    expect(dir.split('/').at(-1)).toBe('HH0001');
    expect(dir).not.toMatch(/\d{6}_/);
    expect(new Set(list.items.map((p) => p.fileName)).size).toBe(2);
  });

  test('rejects wrong offsets and invalid file content', async () => {
    const { uploadId, state } = await createUpload([{ name: 'not-image.jpg', buffer: Buffer.from('hello-not-an-image') }]);
    const file = state.files[0];
    await uploads.writeChunk(uploadId, file.fileId, 0, Buffer.from('hello-'));
    await expect(uploads.writeChunk(uploadId, file.fileId, 0, Buffer.from('x'))).rejects.toThrow();
    await uploads.writeChunk(uploadId, file.fileId, 6, Buffer.from('not-an-image'));
    await expect(uploads.completeFile(uploadId, file.fileId)).rejects.toThrow('không phải ảnh');
  });

  test('flags duplicate content but keeps both files', async () => {
    const first = await createUpload([{ name: 'one.png', buffer: png }]);
    await sendAll(first.uploadId, first.state.files, first.buffers);
    await uploads.completeUpload(first.uploadId);
    const second = await createUpload([{ name: 'two.png', buffer: png }]);
    await sendAll(second.uploadId, second.state.files, second.buffers);
    await uploads.completeUpload(second.uploadId);
    const all = repo.listPhotos({ status: 'active', limit: 20, offset: 0 });
    expect(all.total).toBe(2);
    expect(all.items.filter((p) => p.duplicateOfId !== null).length).toBe(1);
  });

  test('recovers a fully received .part file after a crash', async () => {
    const uploadId = id();
    const fileId = id();
    const state = await uploads.start({
      uploadId,
      customerId: repo.findCustomerByPhone('0901234567')!.id,
      files: [{ fileId, name: 'crash.png', size: png.length, type: 'image/png' }],
    });
    const temp = path.join(settings.get().storage.root, '.incoming', uploadId, `${fileId}.part`);
    fs.mkdirSync(path.dirname(temp), { recursive: true });
    fs.writeFileSync(temp, png);
    expect(state.files[0].received).toBe(0);
    await uploads.recover();
    const after = uploads.getState(uploadId);
    expect(after.files[0].received).toBe(png.length);
    expect(after.files[0].status).toBe('complete');
    const sub = repo.getSubmissionByUploadId(uploadId)!;
    expect(sub.photoCount).toBe(1);
  });

  test('honours pause and size limits', async () => {
    const customerId = repo.findCustomerByPhone('0901234567')!.id;
    settings.update({ network: { paused: true } });
    await expect(
      uploads.start({
        uploadId: id(),
        customerId,
        files: [{ fileId: id(), name: 'a.png', size: png.length, type: 'image/png' }],
      }),
    ).rejects.toThrow('tạm dừng');
    settings.update({ network: { paused: false }, upload: { maxFileMb: 5 } });
    await expect(
      uploads.start({
        uploadId: id(),
        customerId,
        files: [{ fileId: id(), name: 'big.png', size: 6 * 1024 * 1024, type: 'image/png' }],
      }),
    ).rejects.toThrow('vượt quá');
  });

  test('accepts WebP after validation and renames the temp file', async () => {
    const webp = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#335577' } }).webp().toBuffer();
    const { uploadId, state, buffers } = await createUpload([{ name: 'photo.webp', buffer: webp }]);
    await sendAll(uploadId, state.files, buffers);
    const res = await uploads.completeUpload(uploadId);
    expect(res.submission.photoCount).toBe(1);
    expect(repo.listPhotos({ submissionId: res.submission.id, status: 'active', limit: 10, offset: 0 }).total).toBe(1);
  });

  test('rejects ICO/spoofed files per file and still uploads valid photos', async () => {
    const ico = Buffer.from('0000010001002020', 'hex');
    const spoof = Buffer.from('MZ\x90\x00not-a-jpeg');
    const { uploadId, state, buffers } = await createUpload([
      { name: 'icon.ICO', buffer: ico },
      { name: 'fake.JPG', buffer: spoof },
      { name: 'real.png', buffer: png },
    ]);
    const icoFile = state.files.find((f) => f.name === 'icon.ICO')!;
    const spoofFile = state.files.find((f) => f.name === 'fake.JPG')!;
    const goodFile = state.files.find((f) => f.name === 'real.png')!;
    await uploads.writeChunk(uploadId, icoFile.fileId, 0, ico);
    await expect(uploads.completeFile(uploadId, icoFile.fileId)).rejects.toThrow('.ico');
    await uploads.writeChunk(uploadId, spoofFile.fileId, 0, spoof);
    await expect(uploads.completeFile(uploadId, spoofFile.fileId)).rejects.toThrow('không phải ảnh');
    await uploads.writeChunk(uploadId, goodFile.fileId, 0, png);
    await uploads.completeFile(uploadId, goodFile.fileId);
    const res = await uploads.completeUpload(uploadId);
    expect(res.submission.photoCount).toBe(1);
    const after = uploads.getState(uploadId);
    expect(after.files.find((f) => f.fileId === icoFile.fileId)?.status).toBe('error');
    expect(after.files.find((f) => f.fileId === icoFile.fileId)?.error).toContain('Chỉ nhận');
    expect(repo.listPhotos({ submissionId: res.submission.id, status: 'active', limit: 20, offset: 0 }).total).toBe(1);
    expect(repo.recentActivity(20).some((a) => a.type === 'upload.reject')).toBe(true);
    expect(buffers.length).toBe(3);
  });

  test('rejects path traversal in identifiers', async () => {
    const customerId = repo.findCustomerByPhone('0901234567')!.id;
    await expect(
      uploads.start({
        uploadId: '../evil',
        customerId,
        files: [{ fileId: id(), name: 'a.png', size: png.length, type: 'image/png' }],
      }),
    ).rejects.toThrow('không hợp lệ');
  });
});
