import { EventEmitter } from 'node:events';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { Photo } from '../shared/types';
import { safeJoin, sanitizeFileName, toPosix } from '../shared/paths';
import type { Db } from './db';
import type { Repo } from './repo';
import type { SettingsStore } from './settings';
import type { Logger } from './logger';
import { moveToTrash, restoreFromTrash, uniquePath } from './storage';
import type { ThumbService } from './thumbnails';

export class LibraryService extends EventEmitter {
  constructor(
    private readonly db: Db,
    private readonly repo: Repo,
    private readonly settings: SettingsStore,
    private readonly logger: Logger,
    private readonly thumbs: ThumbService,
  ) {
    super();
  }

  get root(): string {
    return this.settings.get().storage.root;
  }

  absPath(photo: Photo): string {
    const rel = photo.status === 'trashed' && photo.trashPath ? photo.trashPath : photo.relPath;
    return safeJoin(this.root, rel);
  }

  async exists(photo: Photo): Promise<boolean> {
    try {
      await fsp.access(this.absPath(photo));
      return true;
    } catch {
      return false;
    }
  }

  async trash(ids: number[]): Promise<{ moved: number }> {
    let moved = 0;
    const affected = new Set<number>();
    for (const id of [...new Set(ids)].slice(0, 500)) {
      const photo = this.repo.getPhoto(id);
      if (!photo || (photo.status !== 'active' && photo.status !== 'missing')) continue;
      let trashRel: string | null = null;
      try {
        const abs = safeJoin(this.root, photo.relPath);
        await fsp.access(abs);
        const res = await moveToTrash(this.root, photo.id, abs);
        trashRel = res.relPath;
      } catch {
        trashRel = null;
      }
      this.repo.setPhotoStatus(id, 'trashed', { trashPath: trashRel });
      if (photo.submissionId) affected.add(photo.submissionId);
      moved++;
    }
    for (const sub of affected) this.repo.refreshSubmissionCounters(sub);
    if (moved) {
      this.repo.log('photo.trash', `Đã chuyển ${moved} ảnh vào thùng rác`);
      this.emit('changed');
    }
    return { moved };
  }

  async restore(ids: number[]): Promise<{ restored: number }> {
    let restored = 0;
    const affected = new Set<number>();
    for (const id of [...new Set(ids)].slice(0, 500)) {
      const photo = this.repo.getPhoto(id);
      if (!photo || photo.status !== 'trashed') continue;
      if (!photo.trashPath) {
        this.repo.setPhotoStatus(id, 'missing');
        restored++;
        continue;
      }
      try {
        const src = safeJoin(this.root, photo.trashPath);
        await fsp.access(src);
        const newRel = await restoreFromTrash(this.root, photo.trashPath, photo.relPath);
        const stat = await fsp.stat(safeJoin(this.root, newRel));
        this.repo.restorePhotoPath(id, newRel, stat.size, Math.round(stat.mtimeMs));
        if (photo.submissionId) affected.add(photo.submissionId);
        restored++;
      } catch (err) {
        this.logger.warn('library', `Không phục hồi được ảnh #${id}: ${(err as Error).message}`);
      }
    }
    for (const sub of affected) this.repo.refreshSubmissionCounters(sub);
    if (restored) {
      this.repo.log('photo.restore', `Đã phục hồi ${restored} ảnh`);
      this.emit('changed');
    }
    return { restored };
  }

  async emptyTrash(): Promise<{ deleted: number }> {
    const rows = this.db.all<{ id: number; trash_path: string | null }>(
      "SELECT id, trash_path FROM photos WHERE status = 'trashed' LIMIT 5000",
    );
    let deleted = 0;
    for (const row of rows) {
      if (row.trash_path) {
        try {
          await fsp.rm(safeJoin(this.root, row.trash_path), { force: true });
        } catch {
          /* ignore */
        }
      }
      this.db.run("UPDATE photos SET status = 'deleted', trash_path = NULL, updated_at = ? WHERE id = ?", [
        new Date().toISOString(),
        row.id,
      ]);
      this.thumbs.invalidate(row.id);
      deleted++;
    }
    if (deleted) {
      this.repo.log('photo.empty_trash', `Đã xóa vĩnh viễn ${deleted} ảnh trong thùng rác`);
      this.emit('changed');
    }
    return { deleted };
  }

  async reveal(id: number): Promise<string> {
    const photo = this.repo.getPhoto(id);
    if (!photo) throw new Error('Không tìm thấy ảnh.');
    const abs = this.absPath(photo);
    await fsp.access(abs);
    return abs;
  }

  async exportCopy(ids: number[], targetDir: string): Promise<{ count: number }> {
    await fsp.mkdir(targetDir, { recursive: true });
    let count = 0;
    for (const id of [...new Set(ids)].slice(0, 2000)) {
      const photo = this.repo.getPhoto(id);
      if (!photo) continue;
      try {
        const src = this.absPath(photo);
        await fsp.access(src);
        const target = await uniquePath(targetDir, sanitizeFileName(photo.fileName));
        await fsp.copyFile(src, target);
        count++;
      } catch (err) {
        this.logger.warn('library', `Không sao chép được ảnh #${id}: ${(err as Error).message}`);
      }
    }
    if (count) this.repo.log('photo.export', `Đã sao chép ${count} ảnh`);
    return { count };
  }

  async applyRetention(): Promise<number> {
    const cfg = this.settings.get().retention;
    if (!cfg.enabled) return 0;
    const cutoff = new Date(Date.now() - cfg.days * 86400000).toISOString();
    const rows = this.db.all<{ id: number }>(
      "SELECT id FROM photos WHERE status = 'active' AND created_at < ? LIMIT 500",
      [cutoff],
    );
    if (!rows.length) return 0;
    const res = await this.trash(rows.map((r) => r.id));
    this.repo.log('photo.retention', `Chính sách lưu giữ: chuyển ${res.moved} ảnh cũ vào thùng rác`);
    return res.moved;
  }

  async fileStats(id: number): Promise<{ path: string; relPath: string; size: number } | null> {
    const photo = this.repo.getPhoto(id);
    if (!photo) return null;
    try {
      const abs = this.absPath(photo);
      const stat = await fsp.stat(abs);
      return { path: abs, relPath: toPosix(path.relative(this.root, abs)), size: stat.size };
    } catch {
      return null;
    }
  }
}
