import { EventEmitter } from 'node:events';
import fsp from 'node:fs/promises';
import path from 'node:path';
import chokidar, { type FSWatcher } from 'chokidar';
import type { Logger } from './logger';
import type { Repo } from './repo';
import type { Db } from './db';
import type { SettingsStore } from './settings';
import type { SyncState } from '../shared/types';
import { detectImageType, hashFile, walkStorage, type WalkFile } from './storage';
import { MIME_BY_EXT } from '../shared/paths';
import { makeBrand } from '../shared/brand';

const PHONE_RE = /_(\d{9,11})$/;
const CODE_RE = /^(?:.*_)?([A-Z]{2}\d{4,})$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export class SyncService extends EventEmitter {
  private watcher: FSWatcher | null = null;
  private timer: NodeJS.Timeout | null = null;
  private pending = new Map<string, 'add' | 'unlink'>();
  private state: SyncState = {
    running: false,
    lastRunAt: null,
    added: 0,
    updated: 0,
    missing: 0,
    unmatched: 0,
    error: null,
  };
  private fullRunning = false;
  private epoch = 0;

  constructor(
    private readonly repo: Repo,
    private readonly db: Db,
    private readonly settings: SettingsStore,
    private readonly logger: Logger,
  ) {
    super();
  }

  get root(): string {
    return this.settings.get().storage.root;
  }

  status(): SyncState {
    return { ...this.state };
  }

  async start() {
    const cfg = this.settings.get();
    if (!cfg.sync.enabled || !cfg.sync.watch) return;
    await this.stop();
    try {
      this.watcher = chokidar.watch(this.root, {
        ignoreInitial: true,
        persistent: true,
        depth: 8,
        awaitWriteFinish: { stabilityThreshold: 700, pollInterval: 120 },
        ignored: (p: string) => {
          const base = path.basename(p);
          return (
            base.startsWith('.') ||
            base === '$RECYCLE.BIN' ||
            base === 'System Volume Information' ||
            p.includes(`${path.sep}.incoming`) ||
            p.includes(`${path.sep}.trash`)
          );
        },
      });
      this.watcher
        .on('add', (p) => this.queue(p, 'add'))
        .on('change', (p) => this.queue(p, 'add'))
        .on('unlink', (p) => this.queue(p, 'unlink'))
        .on('error', (err) => this.logger.warn('sync', `Watcher: ${(err as Error).message}`));
    } catch (err) {
      this.logger.error('sync', `Không theo dõi được thư mục: ${(err as Error).message}`);
    }
  }

  async stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pending.clear();
    if (this.watcher) {
      await this.watcher.close().catch(() => undefined);
      this.watcher = null;
    }
  }

  async restart() {
    this.epoch++;
    await this.stop();
    await this.start();
  }

  /** Invalidate any running full scan, e.g. when the storage root changes. */
  cancel() {
    this.epoch++;
  }

  private queue(absPath: string, kind: 'add' | 'unlink') {
    const ext = path.extname(absPath).slice(1).toLowerCase();
    if (kind === 'add' && !['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'heic', 'heif', 'avif'].includes(ext)) return;
    if (absPath.includes(`${path.sep}.incoming`) || absPath.includes(`${path.sep}.trash`)) return;
    this.pending.set(absPath, kind);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const batch = new Map(this.pending);
      this.pending.clear();
      void this.processBatch(batch);
    }, 800);
  }

  private async processBatch(batch: Map<string, 'add' | 'unlink'>) {
    if (batch.size === 0) return;
    if (batch.size > 250) {
      await this.full('auto');
      return;
    }
    this.setState({ running: true, error: null });
    const epoch = this.epoch;
    const scanRoot = this.root;
    let added = 0;
    let updated = 0;
    let missing = 0;
    try {
      // Process removals first so a rename/move can be matched to the old row
      // instead of creating a duplicate when the add event arrives first.
      for (const [abs, kind] of batch) {
        if (kind !== 'unlink') continue;
        if (epoch !== this.epoch || this.root !== scanRoot) return;
        const rel = this.toRel(abs);
        if (!rel) continue;
        const photo = this.repo.getPhotoByRelPath(rel);
        if (photo && photo.status === 'active') {
          this.repo.setPhotoStatus(photo.id, 'missing');
          missing++;
        }
      }
      for (const [abs, kind] of batch) {
        if (kind !== 'add') continue;
        if (epoch !== this.epoch || this.root !== scanRoot) return;
        const rel = this.toRel(abs);
        if (!rel) continue;
        const result = await this.ingest(rel, abs);
        if (result === 'added' || result === 'unmatched') added++;
        else if (result === 'updated') updated++;
        if (result === 'unmatched') this.state.unmatched += 1;
      }
      this.state.added += added;
      this.state.updated += updated;
      this.state.missing += missing;
      this.state.lastRunAt = new Date().toISOString();
      if (added || updated || missing) this.emit('changed');
    } catch (err) {
      this.logger.warn('sync', (err as Error).message);
      this.setState({ error: (err as Error).message });
    } finally {
      this.setState({ running: false });
    }
  }

  private toRel(absPath: string): string | null {
    const rel = path.relative(this.root, absPath);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
    return rel.split(path.sep).join('/');
  }

  async full(reason: 'startup' | 'manual' | 'auto' = 'manual'): Promise<SyncState> {
    if (this.fullRunning) return this.status();
    this.fullRunning = true;
    this.setState({ running: true, error: null });
    const epoch = this.epoch;
    const scanRoot = this.root;
    const startedAt = new Date().toISOString();
    const logId = this.db.run('INSERT INTO sync_log(started_at) VALUES (?)', [startedAt]).lastInsertRowid;
    let added = 0;
    let updated = 0;
    let missing = 0;
    let unmatched = 0;
    try {
      await fsp.mkdir(scanRoot, { recursive: true });
      const files = await walkStorage(scanRoot);
      const known = new Map<string, { id: number; status: string; size: number; mtime: number | null; sha: string | null }>();
      for (const row of this.db.all<Record<string, any>>(
        "SELECT id, rel_path, status, size, mtime_ms, sha256 FROM photos WHERE status IN ('active','missing')",
      )) {
        known.set(String(row.rel_path), {
          id: Number(row.id),
          status: String(row.status),
          size: Number(row.size),
          mtime: row.mtime_ms == null ? null : Number(row.mtime_ms),
          sha: (row.sha256 as string) ?? null,
        });
      }
      const present = new Set<string>(files.map((f) => f.relPath));
      for (const file of files) {
        if (epoch !== this.epoch || this.root !== scanRoot) {
          throw new Error('Thư mục lưu ảnh vừa thay đổi, đã dừng lần đồng bộ cũ.');
        }
        const hit = known.get(file.relPath);
        if (hit) {
          if (hit.status === 'missing') {
            this.repo.updatePhotoPath(hit.id, file.relPath, path.basename(file.relPath), file.size, file.mtimeMs);
            updated++;
          } else if (hit.size !== file.size || (hit.mtime != null && Math.abs(hit.mtime - file.mtimeMs) > 1500)) {
            const sha = await hashFile(file.absPath).catch(() => null);
            const duplicateOfId = sha ? this.repo.findDuplicate(sha, hit.id) : null;
            this.db.run(
              'UPDATE photos SET size = ?, mtime_ms = ?, sha256 = COALESCE(?, sha256), duplicate_of_id = ?, updated_at = ? WHERE id = ?',
              [file.size, file.mtimeMs, sha, duplicateOfId, new Date().toISOString(), hit.id],
            );
            updated++;
          }
          continue;
        }
        const result = await this.ingest(file.relPath, file.absPath, file, present);
        if (result === 'added' || result === 'unmatched') added++;
        else if (result === 'updated') updated++;
        if (result === 'unmatched') unmatched++;
      }
      if (epoch !== this.epoch || this.root !== scanRoot) {
        throw new Error('Thư mục lưu ảnh vừa thay đổi, đã dừng lần đồng bộ cũ.');
      }
      for (const [rel, info] of known) {
        if (present.has(rel)) continue;
        const current = this.repo.getPhoto(info.id);
        // A rename/move may have claimed this row under a new path during the scan.
        if (current && current.status === 'active' && current.relPath === rel) {
          this.repo.setPhotoStatus(info.id, 'missing');
          missing++;
        }
      }
      this.state = {
        running: false,
        lastRunAt: new Date().toISOString(),
        added,
        updated,
        missing,
        unmatched,
        error: null,
      };
      this.db.run('UPDATE sync_log SET finished_at = ?, added = ?, updated = ?, missing = ?, unmatched = ?, error = NULL WHERE id = ?', [
        this.state.lastRunAt,
        added,
        updated,
        missing,
        unmatched,
        logId,
      ]);
      this.settings.updateQuiet({ sync: { lastRunAt: this.state.lastRunAt } });
      this.logger.info('sync', `Đồng bộ ${reason}: +${added} ~${updated} -${missing} ?${unmatched}`);
      this.emit('state', this.status());
      if (added || updated || missing) this.emit('changed');
      return this.status();
    } catch (err) {
      const message = (err as Error).message;
      this.state = { running: false, lastRunAt: new Date().toISOString(), added, updated, missing, unmatched, error: message };
      this.db.run('UPDATE sync_log SET finished_at = ?, added = ?, updated = ?, missing = ?, unmatched = ?, error = ? WHERE id = ?', [
        this.state.lastRunAt,
        added,
        updated,
        missing,
        unmatched,
        message,
        logId,
      ]);
      this.logger.error('sync', `Đồng bộ lỗi: ${message}`);
      this.emit('state', this.status());
      return this.status();
    } finally {
      this.fullRunning = false;
    }
  }

  /**
   * Adds a file that exists on disk but not yet in the DB. Returns 'updated'
   * when a missing/renamed photo was matched instead of inserting a new row.
   */
  private async ingest(
    relPath: string,
    absPath: string,
    pre?: WalkFile,
    present?: Set<string>,
  ): Promise<'added' | 'updated' | 'unmatched' | 'skipped'> {
    const existing = this.repo.getPhotoByRelPath(relPath);
    let stat = pre;
    if (!stat) {
      const info = await fsp.stat(absPath);
      stat = { relPath, absPath, size: info.size, mtimeMs: Math.round(info.mtimeMs) };
    }
    if (existing) {
      if (existing.status !== 'active') {
        this.repo.updatePhotoPath(existing.id, relPath, path.basename(relPath), stat.size, stat.mtimeMs);
        return 'updated';
      }
      const current = this.db.get<{ mtime_ms: number | null }>('SELECT mtime_ms FROM photos WHERE id = ?', [existing.id]);
      const unchanged =
        existing.size === stat.size &&
        (current?.mtime_ms == null || Math.abs(Number(current.mtime_ms) - stat.mtimeMs) <= 1500);
      if (unchanged) return 'skipped';
      const sha = await hashFile(absPath).catch(() => null);
      const duplicateOfId = sha ? this.repo.findDuplicate(sha, existing.id) : null;
      this.db.run(
        'UPDATE photos SET size = ?, mtime_ms = ?, sha256 = COALESCE(?, sha256), duplicate_of_id = ?, updated_at = ? WHERE id = ?',
        [stat.size, stat.mtimeMs, sha, duplicateOfId, new Date().toISOString(), existing.id],
      );
      return 'updated';
    }
    const detected = await detectImageType(absPath);
    if (!detected) return 'skipped';

    const sha = await hashFile(absPath);
    const type = MIME_BY_EXT[detected.ext] ?? detected.mime;

    // Rename / move: the same content exists under an old path that is now gone.
    const sameSha = this.db.get<Record<string, any>>(
      "SELECT id, rel_path, status FROM photos WHERE sha256 = ? AND rel_path != ? ORDER BY id LIMIT 1",
      [sha, relPath],
    );
    if (sameSha && (sameSha.status !== 'active' || (present && !present.has(String(sameSha.rel_path))))) {
      this.repo.updatePhotoPath(
        Number(sameSha.id),
        relPath,
        path.basename(absPath),
        stat.size,
        stat.mtimeMs,
        sha,
      );
      return 'updated';
    }
    // Same name+size heuristic for renamed files without a previous hash.
    const missingMatch = this.db.get<Record<string, any>>(
      `SELECT id, sha256, size FROM photos WHERE status = 'missing' AND file_name = ? AND size = ? ORDER BY id LIMIT 1`,
      [path.basename(absPath), stat.size],
    );
    if (missingMatch && (missingMatch.sha256 == null || missingMatch.sha256 === sha)) {
      this.repo.updatePhotoPath(Number(missingMatch.id), relPath, path.basename(absPath), stat.size, stat.mtimeMs, sha);
      return 'updated';
    }

    let submissionId: number | null = null;
    let customerId: number | null = null;
    let unmatched = false;
    const parts = relPath.split('/');
    const fileName = parts[parts.length - 1];
    const sessionName = parts.length >= 3 ? parts[parts.length - 2] : '';
    const customerFolderName = parts.length >= 3 ? parts[parts.length - 3] : '';
    const day = parts.length >= 1 && DAY_RE.test(parts[0]) ? parts[0] : null;
    const codeMatch = CODE_RE.exec(sessionName);
    if (codeMatch) {
      const sub = this.repo.getSubmissionByCode(codeMatch[1]);
      if (sub) {
        submissionId = sub.id;
        customerId = sub.customerId;
      }
    }
    if (!submissionId) {
      const phoneMatch = PHONE_RE.exec(customerFolderName);
      let customer = phoneMatch ? this.repo.findCustomerByPhone(phoneMatch[1]) : null;
      if (customer) {
        customerId = customer.id;
        const groupKey = `sync:${day ?? 'unknown'}:${customer.id}`;
        let sub = this.repo.getSubmissionByUploadId(groupKey);
        if (!sub) {
          sub = this.repo.createSubmission({
            customerId: customer.id,
            uploadId: groupKey,
            source: 'sync',
            status: 'new',
            createdAt: new Date(stat.mtimeMs).toISOString(),
          });
        }
        submissionId = sub.id;
      } else {
        unmatched = true;
        const groupKey = `sync:${day ?? 'unknown'}:unknown`;
        let sub = this.repo.getSubmissionByUploadId(groupKey);
        if (!sub) {
          sub = this.repo.createSubmission({
            customerId: null,
            uploadId: groupKey,
            source: 'sync',
            status: 'new',
            createdAt: new Date(stat.mtimeMs).toISOString(),
          });
        }
        submissionId = sub.id;
      }
    }
    const duplicateOfId = this.repo.findDuplicate(sha);
    this.repo.insertPhoto({
      submissionId,
      customerId,
      relPath,
      fileName,
      ext: detected.ext,
      mime: type,
      size: stat.size,
      sha256: sha,
      createdAt: new Date(stat.mtimeMs).toISOString(),
      mtimeMs: stat.mtimeMs,
      duplicateOfId,
    });
    if (submissionId) this.repo.refreshSubmissionCounters(submissionId);
    if (unmatched) this.state.unmatched += 1;
    return unmatched ? 'unmatched' : 'added';
  }

  private setState(patch: Partial<SyncState>) {
    this.state = { ...this.state, ...patch };
    this.emit('state', this.status());
  }

  brandLabel(): string {
    return makeBrand(this.settings.get().brand.name).full;
  }
}
