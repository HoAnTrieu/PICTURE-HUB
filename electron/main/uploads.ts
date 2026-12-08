import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { Db } from './db';
import type { Repo } from './repo';
import type { SettingsStore } from './settings';
import type { Logger } from './logger';
import type { ThumbService } from './thumbnails';
import { detectImageType, finalizeFile, hashFile, validateImageFile } from './storage';
import { ACCEPTED_LABEL, fileExtension, isAcceptedImageExt } from '../shared/imageTypes';
import { safeJoin } from '../shared/paths';
import { formatPhone } from '../shared/phone';
import { makeBrand } from '../shared/brand';
import type { Photo, SubmissionSummary, UploadFileInput, UploadState } from '../shared/types';

export class UploadError extends Error {
  statusCode: number;
  code: string;
  constructor(message: string, statusCode = 400, code = 'upload_error') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

const ID_RE = /^[a-zA-Z0-9-]{8,64}$/;
const MUTEX = new Map<string, Promise<void>>();

async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = MUTEX.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const chain = prev.then(() => gate);
  MUTEX.set(key, chain);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (MUTEX.get(key) === chain) MUTEX.delete(key);
  }
}

export class UploadService extends EventEmitter {
  constructor(
    private readonly db: Db,
    private readonly repo: Repo,
    private readonly settings: SettingsStore,
    private readonly logger: Logger,
    private readonly thumbs: ThumbService,
  ) {
    super();
  }

  private get root(): string {
    return this.settings.get().storage.root;
  }

  async start(input: {
    uploadId: string;
    customerId: number;
    files: UploadFileInput[];
    ip?: string;
    userAgent?: string;
  }): Promise<UploadState> {
    const { uploadId, customerId, files } = input;
    if (!ID_RE.test(uploadId)) throw new UploadError('Mã lượt gửi không hợp lệ.', 400, 'invalid_upload');
    const cfg = this.settings.get();
    if (cfg.network.paused) throw new UploadError('Tiệm đang tạm dừng nhận ảnh.', 503, 'paused');
    if (!Array.isArray(files) || files.length === 0) throw new UploadError('Chưa chọn ảnh nào.');
    if (files.length > cfg.upload.maxFiles)
      throw new UploadError(`Mỗi lượt gửi tối đa ${cfg.upload.maxFiles} ảnh.`, 400, 'too_many');

    const maxBytes = cfg.upload.maxFileMb * 1024 * 1024;
    const seen = new Set<string>();
    for (const f of files) {
      if (!f || !ID_RE.test(String(f.fileId))) throw new UploadError('Mã file không hợp lệ.', 400, 'invalid_file');
      if (seen.has(f.fileId)) throw new UploadError('Danh sách ảnh bị trùng.', 400, 'duplicate_file');
      seen.add(f.fileId);
      if (!Number.isFinite(f.size) || f.size <= 0) throw new UploadError('File ảnh rỗng.', 400, 'empty_file');
      if (f.size > maxBytes) {
        throw new UploadError(
          `Ảnh "${String(f.name).slice(0, 80)}" vượt quá ${cfg.upload.maxFileMb} MB.`,
          413,
          'too_large',
        );
      }
    }

    const existing = this.repo.getSubmissionByUploadId(uploadId);
    if (existing) {
      if (existing.customerId !== customerId) throw new UploadError('Mã lượt gửi đã được dùng.', 409, 'conflict');
      return this.getState(uploadId);
    }

    const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    const submission = this.repo.createSubmission({
      customerId,
      uploadId,
      source: 'web',
      ip: input.ip ?? null,
      userAgent: (input.userAgent ?? '').slice(0, 300),
    });

    const t = new Date().toISOString();
    const tempDir = safeJoin(this.root, '.incoming', uploadId);
    await fsp.mkdir(tempDir, { recursive: true });
    this.db.transaction(() => {
      this.db.run(
        'INSERT INTO uploads(id, customer_id, status, file_count, total_bytes, ip, user_agent, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [uploadId, customerId, 'open', files.length, totalBytes, input.ip ?? null, (input.userAgent ?? '').slice(0, 300), t, t],
      );
      for (const f of files) {
        this.db.run(
          `INSERT INTO upload_files(upload_id, file_id, name, size, received, status, temp_path, created_at, updated_at)
           VALUES (?, ?, ?, ?, 0, 'pending', ?, ?, ?)`,
          [uploadId, f.fileId, String(f.name).slice(0, 255), f.size, f.fileId, t, t],
        );
      }
    });
    this.repo.log('upload.start', `Bắt đầu nhận ${files.length} ảnh (${submission.code})`, {
      submissionId: submission.id,
      customerId,
    });
    return this.getState(uploadId);
  }

  getState(uploadId: string): UploadState {
    const upload = this.db.get<Record<string, any>>('SELECT * FROM uploads WHERE id = ?', [uploadId]);
    if (!upload) throw new UploadError('Không tìm thấy lượt gửi.', 404, 'not_found');
    const files = this.db.all<Record<string, any>>(
      'SELECT file_id, name, size, received, status, error, photo_id FROM upload_files WHERE upload_id = ? ORDER BY created_at, file_id',
      [uploadId],
    );
    const submission = this.repo.getSubmissionByUploadId(uploadId);
    return {
      uploadId,
      status: upload.status,
      files: files.map((f) => ({
        fileId: String(f.file_id),
        name: String(f.name),
        size: Number(f.size),
        received: Number(f.received),
        status: f.status,
        error: f.error ? String(f.error) : null,
        photoId: f.photo_id == null ? null : Number(f.photo_id),
      })),
      receiptCode: submission?.code ?? null,
      createdAt: String(upload.created_at),
    };
  }

  receipt(uploadId: string): { code: string; status: 'open' | 'complete'; photoCount: number; createdAt: string } | null {
    const row = this.db.get<Record<string, any>>(
      `SELECT s.code, u.status, s.photo_count, s.created_at FROM uploads u JOIN submissions s ON s.upload_id = u.id WHERE u.id = ?`,
      [uploadId],
    );
    if (!row) return null;
    return {
      code: String(row.code),
      status: row.status === 'complete' ? 'complete' : 'open',
      photoCount: Number(row.photo_count ?? 0),
      createdAt: String(row.created_at),
    };
  }

  async writeChunk(uploadId: string, fileId: string, offset: number, chunk: Buffer): Promise<{ received: number }> {
    if (!ID_RE.test(uploadId) || !ID_RE.test(fileId)) throw new UploadError('Yêu cầu không hợp lệ.');
    if (!Buffer.isBuffer(chunk) || chunk.length === 0) throw new UploadError('Không có dữ liệu.');
    return withLock(`${uploadId}:${fileId}`, async () => {
      const upload = this.db.get<Record<string, any>>('SELECT status FROM uploads WHERE id = ?', [uploadId]);
      if (!upload) throw new UploadError('Không tìm thấy lượt gửi.', 404, 'not_found');
      if (upload.status !== 'open') throw new UploadError('Lượt gửi đã kết thúc.', 409, 'closed');
      const file = this.db.get<Record<string, any>>(
        'SELECT * FROM upload_files WHERE upload_id = ? AND file_id = ?',
        [uploadId, fileId],
      );
      if (!file) throw new UploadError('Không tìm thấy file trong lượt gửi.', 404, 'not_found');
      if (file.status === 'complete') throw new UploadError('File đã hoàn tất.', 409, 'complete');
      const received = Number(file.received);
      if (offset !== received) throw new UploadError(`Sai vị trí gửi (cần ${received}).`, 409, 'offset');
      if (received + chunk.length > Number(file.size)) throw new UploadError('Dữ liệu vượt quá kích thước file.');

      const tempPath = safeJoin(this.root, '.incoming', uploadId, `${fileId}.part`);
      await fsp.mkdir(path.dirname(tempPath), { recursive: true });
      await fsp.appendFile(tempPath, chunk);
      const now = new Date().toISOString();
      this.db.run('UPDATE upload_files SET received = ?, status = ?, updated_at = ? WHERE upload_id = ? AND file_id = ?', [
        received + chunk.length,
        'uploading',
        now,
        uploadId,
        fileId,
      ]);
      this.db.run('UPDATE uploads SET updated_at = ? WHERE id = ?', [now, uploadId]);
      return { received: received + chunk.length };
    });
  }

  async completeFile(
    uploadId: string,
    fileId: string,
  ): Promise<{ photoId: number; duplicate: boolean }> {
    return withLock(`${uploadId}:${fileId}`, async () => {
      const file = this.db.get<Record<string, any>>(
        'SELECT * FROM upload_files WHERE upload_id = ? AND file_id = ?',
        [uploadId, fileId],
      );
      if (!file) throw new UploadError('Không tìm thấy file.', 404, 'not_found');
      if (file.status === 'complete' && file.photo_id) {
        return { photoId: Number(file.photo_id), duplicate: false };
      }
      if (Number(file.received) !== Number(file.size)) {
        throw new UploadError('File chưa được gửi đầy đủ.', 409, 'incomplete');
      }
      const upload = this.db.get<Record<string, any>>('SELECT * FROM uploads WHERE id = ?', [uploadId]);
      if (!upload) throw new UploadError('Không tìm thấy lượt gửi.', 404, 'not_found');
      const submission = this.repo.getSubmissionByUploadId(uploadId);
      if (!submission) throw new UploadError('Không tìm thấy phiên nhận ảnh.', 404, 'not_found');
      const tempPath = safeJoin(this.root, '.incoming', uploadId, `${fileId}.part`);

      let stat: fs.Stats;
      try {
        stat = await fsp.stat(tempPath);
      } catch {
        throw new UploadError('File tạm không còn. Vui lòng gửi lại ảnh này.', 410, 'lost');
      }
      if (stat.size !== Number(file.size)) {
        throw new UploadError('Kích thước file không khớp. Vui lòng gửi lại.', 409, 'size_mismatch');
      }
      const detected = await detectImageType(tempPath);
      const rejectImage = async (reason: string): Promise<never> => {
        await fsp.rm(tempPath, { force: true });
        const message = `“${String(file.name).slice(0, 80)}”: ${reason} Chỉ nhận ${ACCEPTED_LABEL}.`;
        this.db.run('UPDATE upload_files SET status = ?, error = ?, updated_at = ? WHERE upload_id = ? AND file_id = ?', [
          'error',
          message,
          new Date().toISOString(),
          uploadId,
          fileId,
        ]);
        this.repo.log('upload.reject', message, { submissionId: submission.id, fileId });
        throw new UploadError(message, 415, 'unsupported_type');
      };
      if (!detected) {
        const ext = fileExtension(String(file.name));
        await rejectImage(
          ext && !isAcceptedImageExt(ext) ? `File .${ext} không được hỗ trợ.` : 'File không phải ảnh hợp lệ.',
        );
      }
      if (!(await validateImageFile(tempPath, detected!))) {
        await rejectImage('File ảnh bị hỏng hoặc không đọc được.');
      }
      const image = detected!;
      const customer = submission.customerId ? this.repo.getCustomer(submission.customerId) : null;
      const receivedAt = new Date();
      // Files of one submission finish in parallel. Serialize the final rename
      // so uniquePath() cannot hand the same name to two files in the folder.
      const finalized = await withLock(`finalize:${submission.id}`, () =>
        finalizeFile(
          {
            root: this.root,
            tempPath,
            originalName: String(file.name),
            customerName: customer?.name ?? null,
            customerPhone: customer?.phone ?? null,
            submissionCode: submission.code,
            submissionCreatedAt: new Date(submission.createdAt),
            receivedAt,
          },
          image,
        ),
      );
      const sha256 = await hashFile(finalized.absPath);
      const duplicateOfId = this.repo.findDuplicate(sha256);
      const photo = this.repo.insertPhoto({
        submissionId: submission.id,
        customerId: submission.customerId,
        relPath: finalized.relPath,
        fileName: finalized.fileName,
        ext: finalized.ext,
        mime: finalized.mime,
        size: finalized.size,
        sha256,
        createdAt: receivedAt.toISOString(),
        mtimeMs: Math.round(stat.mtimeMs),
        duplicateOfId,
      });
      this.db.run(
        "UPDATE upload_files SET status = 'complete', photo_id = ?, sha256 = ?, mime = ?, updated_at = ? WHERE upload_id = ? AND file_id = ?",
        [photo.id, sha256, finalized.mime, new Date().toISOString(), uploadId, fileId],
      );
      this.repo.refreshSubmissionCounters(submission.id);
      this.db.run('UPDATE uploads SET updated_at = ? WHERE id = ?', [new Date().toISOString(), uploadId]);

      void this.thumbs
        .dimensions(finalized.absPath)
        .then((d) => {
          if (d.width && d.height) {
            this.db.run('UPDATE photos SET width = ?, height = ? WHERE id = ?', [d.width, d.height, photo.id]);
          }
        })
        .catch(() => undefined);
      void this.thumbs
        .ensure(photo.id, finalized.absPath, `${photo.id}-${photo.size}-${Date.parse(photo.updatedAt) || 0}`, 'thumb')
        .catch(() => undefined);

      return { photoId: photo.id, duplicate: duplicateOfId !== null };
    });
  }

  async completeUpload(uploadId: string): Promise<{ submission: SubmissionSummary; state: UploadState; notificationId: number | null }> {
    return withLock(`upload:${uploadId}`, async () => {
      const upload = this.db.get<Record<string, any>>('SELECT * FROM uploads WHERE id = ?', [uploadId]);
      if (!upload) throw new UploadError('Không tìm thấy lượt gửi.', 404, 'not_found');
      const submission = this.repo.getSubmissionByUploadId(uploadId);
      if (!submission) throw new UploadError('Không tìm thấy phiên nhận ảnh.', 404, 'not_found');
      if (upload.status === 'complete') {
        return { submission, state: this.getState(uploadId), notificationId: null };
      }
      const files = this.db.all<{ status: string }>('SELECT status FROM upload_files WHERE upload_id = ?', [uploadId]);
      if (files.some((f) => f.status !== 'complete' && f.status !== 'error')) {
        throw new UploadError('Còn ảnh chưa gửi xong.', 409, 'incomplete');
      }
      const completeCount = this.db.scalar<number>(
        "SELECT COUNT(*) FROM upload_files WHERE upload_id = ? AND status = 'complete'",
        [uploadId],
      );
      if (!completeCount) {
        throw new UploadError(`Không có ảnh hợp lệ nào. Chỉ nhận ${ACCEPTED_LABEL}.`, 415, 'no_valid_files');
      }
      const now = new Date().toISOString();
      this.db.transaction(() => {
        this.db.run("UPDATE uploads SET status = 'complete', completed_at = ?, updated_at = ? WHERE id = ?", [now, now, uploadId]);
        this.db.run('UPDATE submissions SET updated_at = ? WHERE id = ?', [now, submission.id]);
      });
      this.repo.refreshSubmissionCounters(submission.id);
      const fresh = this.repo.getSubmission(submission.id)!;
      if (fresh.customerId) {
        this.repo.refreshCustomerVisits(fresh.customerId);
        this.db.run('UPDATE customers SET last_visit_at = ? WHERE id = ?', [now, fresh.customerId]);
      }
      const brand = makeBrand(this.settings.get().brand.name);
      const customer = fresh.customerId ? this.repo.getCustomer(fresh.customerId) : null;
      const notification = this.repo.createNotification({
        submissionId: fresh.id,
        title: `Ảnh mới từ ${customer?.name || 'khách hàng'}`,
        body: `${fresh.photoCount} ảnh · ${customer ? formatPhone(customer.phone) : 'chưa có SĐT'} · ${fresh.code}`,
        photoCount: fresh.photoCount,
      });
      this.repo.log('upload.complete', `Nhận ${fresh.photoCount} ảnh từ ${customer?.name || 'khách'} (${fresh.code})`, {
        submissionId: fresh.id,
        photoCount: fresh.photoCount,
      });
      const photos = this.db
        .all<Record<string, any>>(
          'SELECT p.id FROM photos p WHERE p.submission_id = ? AND p.status != \'deleted\' ORDER BY p.id LIMIT 8',
          [fresh.id],
        )
        .map((r) => this.repo.getPhoto(Number(r.id)))
        .filter((p): p is Photo => p !== null);
      this.emit('completed', { submission: fresh, notification, photos, brand });
      return { submission: fresh, state: this.getState(uploadId), notificationId: notification.id };
    });
  }

  async recover(): Promise<void> {
    const rows = this.db.all<Record<string, any>>(
      `SELECT f.*, u.status AS upload_status FROM upload_files f JOIN uploads u ON u.id = f.upload_id
       WHERE f.status != 'complete' AND u.status = 'open'`,
    );
    for (const row of rows) {
      try {
        const tempPath = safeJoin(this.root, '.incoming', String(row.upload_id), `${String(row.file_id)}.part`);
        const stat = await fsp.stat(tempPath).catch(() => null);
        if (!stat) continue;
        if (stat.size !== Number(row.received)) {
          this.db.run('UPDATE upload_files SET received = ?, updated_at = ? WHERE upload_id = ? AND file_id = ?', [
            stat.size,
            new Date().toISOString(),
            row.upload_id,
            row.file_id,
          ]);
        }
        if (stat.size === Number(row.size)) {
          await this.completeFile(String(row.upload_id), String(row.file_id));
          this.logger.info('upload', `Phục hồi file ${row.file_id} của lượt ${row.upload_id}`);
        }
      } catch (err) {
        this.logger.warn('upload', `Không phục hồi được ${row.file_id}: ${(err as Error).message}`);
      }
    }
  }

  async cleanupStale(days = 7): Promise<void> {
    const cutoff = new Date(Date.now() - days * 86400000).toISOString();
    const rows = this.db.all<{ id: string }>("SELECT id FROM uploads WHERE status = 'open' AND updated_at < ?", [cutoff]);
    for (const row of rows) {
      this.db.run("UPDATE uploads SET status = 'abandoned', updated_at = ? WHERE id = ?", [new Date().toISOString(), row.id]);
      await fsp.rm(safeJoin(this.root, '.incoming', row.id), { recursive: true, force: true }).catch(() => undefined);
    }
    const completeCutoff = new Date(Date.now() - 3 * 86400000).toISOString();
    const complete = this.db.all<{ id: string }>("SELECT id FROM uploads WHERE status = 'complete' AND updated_at < ?", [completeCutoff]);
    for (const row of complete) {
      await fsp.rm(safeJoin(this.root, '.incoming', row.id), { recursive: true, force: true }).catch(() => undefined);
    }
  }

  randomToken(): string {
    return crypto.randomBytes(24).toString('hex');
  }
}
