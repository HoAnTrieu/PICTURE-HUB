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

export class ThumbService {
  private readonly dir: string;
  private readonly logger: Logger;
  private queue: Job[] = [];
  private active = 0;
  private readonly concurrency = 3;
  private inflight = new Map<string, Promise<string | null>>();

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
    const promise = new Promise<string | null>((resolve) => {
      this.queue.push({
        key,
        resolve,
        run: async () => {
          try {
            await this.generate(absPath, target, kind);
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
  }

  /** Decode an in-memory HEIC buffer for an instant client-side preview. */
  async heicPreview(buffer: Buffer, size = 1200): Promise<Buffer> {
    const jpeg = await convert({ buffer, format: 'JPEG', quality: 0.9 });
    return sharp(Buffer.from(jpeg))
      .rotate()
      .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer();
  }

  async dimensions(src: string): Promise<{ width: number | null; height: number | null }> {
    try {
      const ext = path.extname(src).toLowerCase();
      if (ext === '.heic' || ext === '.heif') {
        const input = await fsp.readFile(src);
        const jpeg = await convert({ buffer: input, format: 'JPEG', quality: 0.8 });
        const meta = await sharp(Buffer.from(jpeg)).metadata();
        return { width: meta.width ?? null, height: meta.height ?? null };
      }
      const meta = await sharp(src, { failOn: 'none' }).metadata();
      return { width: meta.width ?? null, height: meta.height ?? null };
    } catch {
      return { width: null, height: null };
    }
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
