import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream';
import yauzl from 'yauzl';
import { DatabaseSync } from 'node:sqlite';
import type { BackupEntry, BackupResult } from '../shared/types';
import type { Db } from './db';
import type { Repo } from './repo';
import type { SettingsStore } from './settings';
import type { Logger } from './logger';

// archiver 8 is ESM; Electron's Node can require it and expose the class.
const archiverModule = require('archiver') as {
  ZipArchive: new (options?: Record<string, unknown>) => import('archiver').Archiver;
};

const PREFIX = 'hunghub-backup-';
const PENDING = 'pending-restore.json';

export interface PendingRestore {
  tempDir: string;
  createdAt: string;
  from: string;
}

export class BackupService {
  constructor(
    private readonly userData: string,
    private readonly db: Db,
    private readonly repo: Repo,
    private readonly settings: SettingsStore,
    private readonly logger: Logger,
  ) {}

  private folder(): string {
    return this.settings.get().backup.folder;
  }

  async list(): Promise<BackupEntry[]> {
    try {
      const entries = await fsp.readdir(this.folder());
      const out: BackupEntry[] = [];
      for (const name of entries) {
        if (!name.startsWith(PREFIX) || !name.endsWith('.zip')) continue;
        const p = path.join(this.folder(), name);
        const stat = await fsp.stat(p);
        out.push({ name, path: p, size: stat.size, mtime: stat.mtime.toISOString() });
      }
      return out.sort((a, b) => b.mtime.localeCompare(a.mtime));
    } catch {
      return [];
    }
  }

  async run(): Promise<BackupResult> {
    const cfg = this.settings.get();
    const folder = cfg.backup.folder;
    if (!folder) return { ok: false, message: 'Chưa chọn thư mục sao lưu.' };
    await fsp.mkdir(folder, { recursive: true });
    const stamp = new Date();
    const name = `${PREFIX}${stamp.getFullYear()}${String(stamp.getMonth() + 1).padStart(2, '0')}${String(stamp.getDate()).padStart(2, '0')}-${String(stamp.getHours()).padStart(2, '0')}${String(stamp.getMinutes()).padStart(2, '0')}${String(stamp.getSeconds()).padStart(2, '0')}.zip`;
    const target = path.join(folder, name);
    const tmpDir = path.join(this.userData, 'tmp');
    await fsp.mkdir(tmpDir, { recursive: true });
    const dbCopy = path.join(tmpDir, `backup-${Date.now()}.sqlite`);

    try {
      this.db.checkpoint();
      this.db.backupTo(dbCopy);
      const manifest = {
        app: 'hung-hub',
        version: 1,
        createdAt: new Date().toISOString(),
        brand: this.settings.get().brand.name,
        storageRoot: cfg.storage.root,
        includesPhotos: cfg.backup.includePhotos,
        photoCount: this.repo.totals().photosTotal,
      };

      const output = fs.createWriteStream(target);
      const archive = new archiverModule.ZipArchive({ zlib: { level: 6 } });
      const finished = new Promise<void>((resolve, reject) => {
        output.on('close', () => resolve());
        output.on('error', reject);
        archive.on('error', reject);
      });
      archive.pipe(output);
      archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' });
      archive.file(dbCopy, { name: 'database.sqlite' });
      if (cfg.backup.includePhotos) {
        const rows = this.db.all<{ rel_path: string }>(
          "SELECT rel_path FROM photos WHERE status IN ('active','missing') ORDER BY rel_path",
        );
        for (const row of rows) {
          const abs = path.join(cfg.storage.root, row.rel_path);
          if (fs.existsSync(abs)) archive.file(abs, { name: `photos/${row.rel_path}` });
        }
      }
      try {
        await archive.finalize();
        await finished;
      } catch (err) {
        output.destroy();
        (archive as unknown as { abort?: () => void }).abort?.();
        throw err;
      }

      await fsp.rm(dbCopy, { force: true });
      this.settings.updateQuiet({ backup: { lastRunAt: new Date().toISOString() } });
      this.repo.log('backup.run', `Đã sao lưu dữ liệu: ${name}`);
      await this.prune();
      return { ok: true, path: target, message: `Đã sao lưu vào ${name}` };
    } catch (err) {
      this.logger.error('backup', (err as Error).message);
      await fsp.rm(dbCopy, { force: true }).catch(() => undefined);
      await fsp.rm(target, { force: true }).catch(() => undefined);
      return { ok: false, message: `Sao lưu thất bại: ${(err as Error).message}` };
    }
  }

  private async prune() {
    const keep = this.settings.get().backup.keep;
    const list = await this.list();
    for (const entry of list.slice(keep)) {
      await fsp.rm(entry.path, { force: true }).catch(() => undefined);
    }
  }

  async prepareRestore(zipPath: string): Promise<BackupResult> {
    let tempDir = '';
    try {
      const stat = await fsp.stat(zipPath);
      if (stat.size > 20 * 1024 ** 3) return { ok: false, message: 'File sao lưu quá lớn.' };
      tempDir = path.join(this.userData, 'tmp', `restore-${Date.now()}`);
      await fsp.mkdir(tempDir, { recursive: true });
      await extractZipSafe(zipPath, tempDir);
      const manifestFile = path.join(tempDir, 'manifest.json');
      const dbFile = path.join(tempDir, 'database.sqlite');
      if (!fs.existsSync(manifestFile) || !fs.existsSync(dbFile)) {
        await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
        return { ok: false, message: 'File sao lưu thiếu dữ liệu cần thiết.' };
      }
      const manifest = JSON.parse(await fsp.readFile(manifestFile, 'utf8')) as { app?: string; version?: number };
      if (manifest.app !== 'hung-hub' || manifest.version !== 1) {
        await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
        return { ok: false, message: 'File sao lưu không đúng định dạng hoặc phiên bản không hỗ trợ.' };
      }
      const probe = new DatabaseSync(dbFile, { readOnly: true });
      try {
        const check = probe.prepare('PRAGMA quick_check').get() as Record<string, string>;
        if (Object.values(check)[0] !== 'ok') throw new Error('Database trong bản sao lưu bị hỏng.');
      } finally {
        probe.close();
      }
      await fsp.writeFile(
        path.join(this.userData, PENDING),
        JSON.stringify({ tempDir, createdAt: new Date().toISOString(), from: zipPath } satisfies PendingRestore),
      );
      return { ok: true, message: 'Đã kiểm tra bản sao lưu. Ứng dụng sẽ khởi động lại để khôi phục.' };
    } catch (err) {
      if (tempDir) await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
      this.logger.error('backup', `Restore lỗi: ${(err as Error).message}`);
      return { ok: false, message: `Không đọc được bản sao lưu: ${(err as Error).message}` };
    }
  }

  static async applyPending(userData: string, dbPath: string, log: (msg: string) => void): Promise<boolean> {
    const pendingFile = path.join(userData, PENDING);
    if (!fs.existsSync(pendingFile)) return false;
    try {
      const pending = JSON.parse(await fsp.readFile(pendingFile, 'utf8')) as PendingRestore;
      const dbFile = path.join(pending.tempDir, 'database.sqlite');
      if (!fs.existsSync(dbFile)) throw new Error('Thiếu database trong thư mục khôi phục.');
      await fsp.mkdir(path.dirname(dbPath), { recursive: true });
      const staged = `${dbPath}.restore-${Date.now()}`;
      await fsp.copyFile(dbFile, staged);
      for (const suffix of ['-wal', '-shm']) {
        await fsp.rm(`${dbPath}${suffix}`, { force: true }).catch(() => undefined);
      }
      const previous = `${dbPath}.pre-restore`;
      if (fs.existsSync(dbPath)) {
        await fsp.rm(previous, { force: true }).catch(() => undefined);
        await fsp.rename(dbPath, previous);
        try {
          await fsp.rename(staged, dbPath);
        } catch (swapError) {
          // Put the old database back if the staged file cannot be activated.
          await fsp.rename(previous, dbPath).catch(() => undefined);
          throw swapError;
        }
      } else {
        await fsp.rename(staged, dbPath);
      }
      const manifestPath = path.join(pending.tempDir, 'manifest.json');
      let storageRoot = '';
      if (fs.existsSync(manifestPath)) {
        const manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8')) as { storageRoot?: string };
        storageRoot = manifest.storageRoot ?? '';
      }
      const photosDir = path.join(pending.tempDir, 'photos');
      if (storageRoot && fs.existsSync(photosDir)) {
        await fsp.mkdir(storageRoot, { recursive: true });
        await copyDir(photosDir, storageRoot);
        log(`Đã khôi phục ảnh vào ${storageRoot}`);
      }
      await fsp.rm(pending.tempDir, { recursive: true, force: true }).catch(() => undefined);
      await fsp.rm(pendingFile, { force: true }).catch(() => undefined);
      log('Khôi phục dữ liệu thành công.');
      return true;
    } catch (err) {
      log(`Khôi phục thất bại: ${(err as Error).message}`);
      return false;
    }
  }
}

/** Streaming restore: avoids loading a multi-gigabyte backup into RAM. */
async function extractZipSafe(zipPath: string, destDir: string): Promise<void> {
  const root = path.resolve(destDir);
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let entryCount = 0;
    let totalBytes = 0;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve();
    };
    yauzl.open(zipPath, { lazyEntries: true, autoClose: true }, (openErr, zip) => {
      if (openErr || !zip) {
        finish(openErr ?? new Error('Không mở được file zip.'));
        return;
      }
      const fail = (err: Error) => {
        try {
          zip.close();
        } catch {
          /* ignore */
        }
        finish(err);
      };
      zip.on('error', fail);
      zip.on('end', () => {
        try {
          zip.close();
        } catch {
          /* ignore */
        }
        finish();
      });
      zip.on('entry', (entry) => {
        try {
          if (settled) return;
          entryCount++;
          if (entryCount > 100_000) throw new Error('File sao lưu có quá nhiều mục.');
          totalBytes += Number(entry.uncompressedSize ?? 0);
          if (totalBytes > 50 * 1024 ** 3) throw new Error('Dung lượng giải nén vượt giới hạn an toàn.');
          const raw = String(entry.fileName ?? '').replace(/\\/g, '/');
          if (!raw || raw.includes('\0') || raw.startsWith('/') || /^[a-zA-Z]:/.test(raw) || raw.split('/').includes('..')) {
            throw new Error('File sao lưu không hợp lệ (đường dẫn nguy hiểm).');
          }
          const target = path.resolve(root, raw);
          if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
            throw new Error('File sao lưu không hợp lệ (đường dẫn nguy hiểm).');
          }
          const mode = (entry.externalFileAttributes >>> 16) & 0o170000;
          if (mode === 0o120000) throw new Error('File sao lưu chứa liên kết tượng trưng không được hỗ trợ.');
          if (raw.endsWith('/')) {
            fs.mkdirSync(target, { recursive: true });
            zip.readEntry();
            return;
          }
          fs.mkdirSync(path.dirname(target), { recursive: true });
          zip.openReadStream(entry, (streamErr, stream) => {
            if (streamErr || !stream) {
              fail(streamErr ?? new Error('Không đọc được mục trong file sao lưu.'));
              return;
            }
            pipeline(stream, fs.createWriteStream(target), (pipeErr) => {
              if (pipeErr) fail(pipeErr);
              else if (!settled) zip.readEntry();
            });
          });
        } catch (err) {
          fail(err instanceof Error ? err : new Error(String(err)));
        }
      });
      zip.readEntry();
    });
  });
}

async function copyDir(from: string, to: string) {
  const entries = await fsp.readdir(from, { withFileTypes: true });
  for (const entry of entries) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) {
      await fsp.mkdir(dst, { recursive: true });
      await copyDir(src, dst);
    } else {
      await fsp.mkdir(path.dirname(dst), { recursive: true });
      if (!fs.existsSync(dst)) await fsp.copyFile(src, dst);
    }
  }
}
