import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import convert from 'heic-convert';
import type { Logger } from './logger';

export type ThumbKind = 'thumb' | 'preview';

interface Job {
  key: string;
  run: () => Promise<string | null>;
  resolve: (value: string | null) => void;
}

const SIZES: Record<ThumbKind, number> = { thumb: 560, preview: 1900 };
const QUALITY: Record<ThumbKind, number> = { thumb: 78, preview: 86 };
const MAX_QUEUE = 400;
const JOB_TIMEOUT = 30_000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} quá thời gian`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export class ThumbService {
  private readonly dir: string;
  private readonly logger: Logger;
  private queue: Job[] = [];
  private active = 0;
  private readonly concurrency = 2;
  private inflight = new Map<string, Promise<string | null>>();
  private heicChain: Promise<void> = Promise.resolve();

  constructor(dir: string, logger: Logger) {
    this.dir = dir;
    this.logger = logger;
    fs.mkdirSync(dir, { recursive: true });
  }

  cachePath(photoId: number, version: string, kind: ThumbKind): string {
    return path.join(this.dir, `${kind}-${photoId}-${version.replace(/[^a-z0-9]/gi, '')}.webp`);
  }

  async ensure(photoId: number, absPath: string, version: string, kind: ThumbKind): Promise<string | null> {
    const target = this.cachePath(photoId, version, kind);
    try {
      await fsp.access(target);
      return target;
    } catch {
      /* generate */
    }
    const key = `${kind}:${photoId}:${version}`;
    const existing = this.inflight.get(key);
    if (existing) return existing;
    if (this.queue.length >= MAX_QUEUE) {
      this.logger.warn('thumb', `Hàng đợi thumbnail đầy, bỏ qua tạm thời ảnh #${photoId}`);
      return null;
    }
    const promise = new Promise<string | null>((resolve) => {
      this.queue.push({
        key,
        resolve,
        run: async () => {
          try {
            await withTimeout(this.generate(absPath, target, kind), JOB_TIMEOUT, 'Tạo thumbnail');
            return target;
          } catch (err) {
            this.logger.warn('thumb', `Không tạo được thumbnail cho ảnh #${photoId}: ${(err as Error).message}`);
            return null;
          }
        },
      });
      this.pump();
    }).finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }

  private pump() {
    while (this.active < this.concurrency && this.queue.length > 0) {
      const job = this.queue.shift()!;
      this.active++;
      job
        .run()
        .then(job.resolve)
        .finally(() => {
          this.active--;
          this.pump();
        });
    }
  }

  private async generate(src: string, target: string, kind: ThumbKind): Promise<void> {
    const ext = path.extname(src).toLowerCase();
    const size = SIZES[kind];
    await fsp.mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${crypto.randomUUID()}.tmp`;
    try {
      if (ext === '.heic' || ext === '.heif') {
        const input = await fsp.readFile(src);
        const jpeg = await convert({ buffer: input, format: 'JPEG', quality: 0.92 });
        await sharp(Buffer.from(jpeg))
          .rotate()
          .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: QUALITY[kind] })
          .toFile(temp);
      } else {
        await sharp(src, { failOn: 'none', animated: false })
          .rotate()
          .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: QUALITY[kind] })
          .toFile(temp);
      }
      await fsp.rename(temp, target);
    } catch (err) {
      // Do not leave half-written .tmp files behind when decoding fails or the
      // job times out; repeated failures would otherwise grow the cache dir.
      await fsp.rm(temp, { force: true }).catch(() => undefined);
      throw err;
    }
  }

  /** Decode an in-memory HEIC buffer for an instant client-side preview. */
  async heicPreview(buffer: Buffer, size = 1200): Promise<Buffer> {
    // HEIC decoders are memory-hungry. Serialize previews so a burst from
    // several phones cannot allocate dozens of full-size buffers at once.
    const previous = this.heicChain;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    this.heicChain = previous.then(() => gate);
    await previous;
    try {
      const jpeg = await withTimeout(
        convert({ buffer, format: 'JPEG', quality: 0.9 }),
        30_000,
        'Giải mã HEIC',
      );
      return await sharp(Buffer.from(jpeg))
        .rotate()
        .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 84, mozjpeg: true })
        .toBuffer();
    } finally {
      release();
    }
  }

  async dimensions(src: string): Promise<{ width: number | null; height: number | null }> {
    try {
      const ext = path.extname(src).toLowerCase();
      // Decoding every HEIC just for width/height is expensive and can run
      // dozens of times at once after a multi-file upload. Thumbnails still
      // decode lazily, one at a time, when the admin opens the library.
      if (ext === '.heic' || ext === '.heif') return { width: null, height: null };
      const meta = await sharp(src, { failOn: 'none' }).metadata();
      return { width: meta.width ?? null, height: meta.height ?? null };
    } catch {
      return { width: null, height: null };
    }
  }

  async prune(maxAgeDays = 60): Promise<number> {
    const cutoff = Date.now() - maxAgeDays * 86400000;
    const orphanCutoff = Date.now() - 86400000;
    let removed = 0;
    try {
      const names = await fsp.readdir(this.dir);
      for (const name of names) {
        const isThumb = name.endsWith('.webp');
        const isOrphan = name.endsWith('.tmp');
        if (!isThumb && !isOrphan) continue;
        const file = path.join(this.dir, name);
        try {
          const stat = await fsp.stat(file);
          if (stat.mtimeMs < (isOrphan ? orphanCutoff : cutoff)) {
            await fsp.rm(file, { force: true });
            removed++;
          }
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore */
    }
    if (removed) this.logger.info('thumb', `Đã dọn ${removed} thumbnail cũ`);
    return removed;
  }

  invalidate(photoId: number) {
    try {
      for (const name of fs.readdirSync(this.dir)) {
        if (name.startsWith(`thumb-${photoId}-`) || name.startsWith(`preview-${photoId}-`)) {
          fs.rmSync(path.join(this.dir, name), { force: true });
        }
      }
    } catch {
      /* ignore */
    }
  }
}
