import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { customerFolder, dateFolder, safeJoin, sanitizeFileName, sanitizeFolderName, toPosix } from '../shared/paths';
import { isAcceptedImageExt } from '../shared/imageTypes';

export interface DetectedImage {
  ext: string;
  mime: string;
}

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1']);
const AVIF_BRANDS = new Set(['avif', 'avis']);

export function detectImageBuffer(buf: Buffer): DetectedImage | null {
  if (!buf || buf.length < 12) return null;
  const hex = buf.toString('hex', 0, 8);
  if (hex.startsWith('ffd8ff')) return { ext: 'jpg', mime: 'image/jpeg' };
  if (hex === '89504e470d0a1a0a') return { ext: 'png', mime: 'image/png' };
  if (buf.toString('ascii', 0, 3) === 'GIF') return { ext: 'gif', mime: 'image/gif' };
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP')
    return { ext: 'webp', mime: 'image/webp' };
  if (buf.toString('ascii', 0, 2) === 'BM') return { ext: 'bmp', mime: 'image/bmp' };
  if (hex.startsWith('49492a00') || hex.startsWith('4d4d002a')) return { ext: 'tiff', mime: 'image/tiff' };
  if (buf.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buf.toString('ascii', 8, 12).toLowerCase();
    if (HEIC_BRANDS.has(brand)) return { ext: 'heic', mime: 'image/heic' };
    if (AVIF_BRANDS.has(brand)) return { ext: 'avif', mime: 'image/avif' };
  }
  return null;
}

/**
 * Magic bytes are necessary but not sufficient: a truncated/corrupt file can
 * carry a valid signature. Decode a real frame for formats sharp understands.
 * HEIC is validated by its ISO-BMFF signature because sharp has no HEIC codec.
 */
export async function validateImageFile(filePath: string, detected: DetectedImage): Promise<boolean> {
  if (!isAcceptedImageExt(detected.ext)) return false;
  if (detected.ext === 'heic' || detected.ext === 'heif') return true;
  try {
    // sharp keeps a Windows file handle open for WebP inputs until GC, which
    // makes the following atomic rename fail with EBUSY. Validate WebP from a
    // buffer so the temp file is unlocked before finalization.
    const input = detected.ext === 'webp' ? await fsp.readFile(filePath) : filePath;
    const image = sharp(input, { limitInputPixels: 500_000_000 });
    const meta = await image.metadata();
    if (!meta.width || !meta.height) return false;
    // Force a tiny decode so truncated payloads fail instead of being saved.
    await sharp(input, { limitInputPixels: 500_000_000 }).resize(8, 8, { fit: 'inside' }).toBuffer();
    return true;
  } catch {
    return false;
  }
}

export async function detectImageType(filePath: string): Promise<DetectedImage | null> {
  let handle: fsp.FileHandle | null = null;
  try {
    handle = await fsp.open(filePath, 'r');
    const buf = Buffer.alloc(64);
    const { bytesRead } = await handle.read(buf, 0, 64, 0);
    if (bytesRead < 12) return null;
    return detectImageBuffer(buf);
  } catch {
    return null;
  } finally {
    await handle?.close().catch(() => undefined);
  }
}

export async function hashFile(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export async function ensureStorageDirs(root: string) {
  await fsp.mkdir(root, { recursive: true });
  await fsp.mkdir(path.join(root, '.incoming'), { recursive: true });
  await fsp.mkdir(path.join(root, '.trash'), { recursive: true });
}

export async function uniquePath(dir: string, fileName: string): Promise<string> {
  const safe = sanitizeFileName(fileName);
  const ext = path.extname(safe);
  const base = safe.slice(0, safe.length - ext.length);
  let candidate = path.join(dir, safe);
  let i = 1;
  while (true) {
    try {
      await fsp.access(candidate);
      candidate = path.join(dir, `${base}-${i}${ext}`);
      i++;
    } catch {
      return candidate;
    }
  }
}

export interface FinalizeInput {
  root: string;
  tempPath: string;
  originalName: string;
  customerName: string | null;
  customerPhone: string | null;
  submissionCode: string;
  submissionCreatedAt: Date;
  receivedAt: Date;
}

export interface FinalizeResult {
  absPath: string;
  relPath: string;
  fileName: string;
  size: number;
  ext: string;
  mime: string;
}

/**
 * Moves a completed .part file into its final day/customer/submission folder.
 * The folder is derived from the submission, never from per-file completion
 * time: files belonging to one submission share one folder even when they
 * finish seconds (or days) apart.
 */
export async function finalizeFile(input: FinalizeInput, detected: DetectedImage): Promise<FinalizeResult> {
  const day = dateFolder(input.submissionCreatedAt);
  const folderName = customerFolder(input.customerName, input.customerPhone);
  const session = sanitizeFolderName(input.submissionCode, 'HH0000');
  const dir = safeJoin(input.root, day, folderName, session);
  await fsp.mkdir(dir, { recursive: true });

  let baseName = sanitizeFileName(input.originalName, 'photo');
  const origExt = path.extname(baseName);
  const stem = baseName.slice(0, baseName.length - origExt.length) || 'photo';
  baseName = `${stem}.${detected.ext}`;
  const target = await uniquePath(dir, baseName);
  // rename is atomic on the same volume; retry briefly for AV/Explorer locks.
  let lastErr: unknown;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await fsp.rename(input.tempPath, target);
      const stat = await fsp.stat(target);
      return {
        absPath: target,
        relPath: toPosix(path.relative(input.root, target)),
        fileName: path.basename(target),
        size: stat.size,
        ext: detected.ext,
        mime: detected.mime,
      };
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 120 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Không thể lưu file ảnh.');
}

export interface TrashResult {
  trashPath: string;
  relPath: string;
}

export async function moveToTrash(root: string, photoId: number, absPath: string): Promise<TrashResult> {
  const trashDir = path.join(root, '.trash');
  await fsp.mkdir(trashDir, { recursive: true });
  const name = `${photoId}_${path.basename(absPath)}`;
  const target = await uniquePath(trashDir, name);
  await fsp.rename(absPath, target);
  return { trashPath: target, relPath: toPosix(path.relative(root, target)) };
}

export async function restoreFromTrash(root: string, relTrashPath: string, relTargetPath: string): Promise<string> {
  const from = safeJoin(root, relTrashPath);
  const to = safeJoin(root, relTargetPath);
  await fsp.mkdir(path.dirname(to), { recursive: true });
  const target = await uniquePath(path.dirname(to), path.basename(to));
  await fsp.rename(from, target);
  return toPosix(path.relative(root, target));
}

export interface WalkFile {
  relPath: string;
  absPath: string;
  size: number;
  mtimeMs: number;
}

const IGNORED_DIRS = new Set(['.incoming', '.trash', '.thumbnails', '$RECYCLE.BIN', 'System Volume Information', '.git']);

export async function walkStorage(root: string, onBatch?: (files: WalkFile[]) => Promise<void>): Promise<WalkFile[]> {
  const all: WalkFile[] = [];
  let batch: WalkFile[] = [];
  async function visit(dir: string) {
    let entries: fs.Dirent[];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) continue;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await visit(abs);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).slice(1).toLowerCase();
        if (!['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'heic', 'heif', 'avif'].includes(ext)) continue;
        try {
          const stat = await fsp.stat(abs);
          const file: WalkFile = {
            relPath: toPosix(path.relative(root, abs)),
            absPath: abs,
            size: stat.size,
            mtimeMs: Math.round(stat.mtimeMs),
          };
          all.push(file);
          batch.push(file);
          if (batch.length >= 400) {
            if (onBatch) await onBatch(batch);
            batch = [];
          }
        } catch {
          /* skip unreadable */
        }
      }
    }
  }
  await visit(root);
  if (batch.length && onBatch) await onBatch(batch);
  return all;
}

export interface StorageUsage {
  usedBytes: number;
  freeBytes: number;
  totalBytes: number;
}

export async function diskUsage(root: string): Promise<StorageUsage> {
  try {
    const statfs = await fsp.statfs(root);
    const totalBytes = Number(statfs.bsize) * Number(statfs.blocks);
    const freeBytes = Number(statfs.bsize) * Number(statfs.bavail);
    return { usedBytes: Math.max(0, totalBytes - freeBytes), freeBytes, totalBytes };
  } catch {
    return { usedBytes: 0, freeBytes: 0, totalBytes: 0 };
  }
}

export async function sumPhotoBytes(root: string): Promise<number> {
  let total = 0;
  try {
    const files = await walkStorage(root);
    for (const f of files) total += f.size;
  } catch {
    /* ignore */
  }
  return total;
}

export async function removeEmptyDirs(root: string, dir: string): Promise<void> {
  try {
    const entries = await fsp.readdir(dir);
    if (entries.length === 0 && path.resolve(dir) !== path.resolve(root)) {
      await fsp.rmdir(dir);
      await removeEmptyDirs(root, path.dirname(dir));
    }
  } catch {
    /* ignore */
  }
}
