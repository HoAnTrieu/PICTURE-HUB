import { app, BrowserWindow, clipboard, dialog, ipcMain, shell, type OpenDialogOptions, type SaveDialogOptions, type IpcMainInvokeEvent } from 'electron';
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { AppEvent, AppPaths, BackupResult, DashboardStats, SettingsPatch, SubmissionStatus } from '../shared/types';
import type { ApiServer } from './server';
import type { CertManager } from './https';
import type { Db } from './db';
import type { Repo } from './repo';
import type { SettingsStore } from './settings';
import type { Logger } from './logger';
import type { ThumbService } from './thumbnails';
import type { UploadService } from './uploads';
import type { SyncService } from './sync';
import type { LibraryService } from './library';
import type { BackupService } from './backup';
import type { WizardService } from './wizard';
import { makeBrand, validateBrandName } from '../shared/brand';
import { buildDashboard, currentNetwork, primaryAccessUrl } from './stats';
import { buildPosterHtmlAsync, getQrPayload } from './qr';
import { ensureStorageDirs } from './storage';
import { toPosix } from '../shared/paths';

export interface IpcContext {
  appPaths: AppPaths;
  db: Db;
  repo: Repo;
  settings: SettingsStore;
  logger: Logger;
  thumbs: ThumbService;
  uploads: UploadService;
  sync: SyncService;
  certs: CertManager;
  server: ApiServer;
  library: LibraryService;
  backup: BackupService;
  getWindow: () => BrowserWindow | null;
  openWizard: () => void;
  getWizardPair: () => string;
  getWizardWindow: () => BrowserWindow | null;
  wizard: WizardService;
  broadcast: (event: AppEvent) => void;
  quit: () => void;
  fontsDir: string;
  soundsDir: string;
  webDir: string;
}

function requireWindow(ctx: IpcContext): BrowserWindow | null {
  return ctx.getWindow();
}

async function dashboard(ctx: IpcContext, opts?: { days?: number; from?: string; to?: string }): Promise<DashboardStats> {
  return buildDashboard({
    repo: ctx.repo,
    settings: ctx.settings,
    certs: ctx.certs,
    sync: ctx.sync,
    serverRunning: ctx.server.isRunning,
    serverUrls: ctx.server.accessUrls,
    days: opts?.days,
    from: opts?.from,
    to: opts?.to,
  });
}

export function registerIpc(ctx: IpcContext) {
  const { repo, settings, uploads, sync, certs, server, library, backup, logger, db } = ctx;

  ipcMain.handle('app:bootstrap', async () => {
    return {
      settings: settings.get(),
      brand: makeBrand(settings.get().brand.name),
      stats: await dashboard(ctx),
      paths: ctx.appPaths,
      version: app.getVersion(),
      firstRun: !settings.get().firstRun.completed,
      platform: process.platform,
    };
  });

  ipcMain.handle('app:dashboard', async (_e, opts) => dashboard(ctx, opts));
  ipcMain.handle('app:logs', async (_e, limit?: number) => logger.recent(limit ?? 300));
  ipcMain.handle('app:diagnostics', async () => {
    const cfg = settings.get();
    const totals = repo.totals();
    const usage = await buildDashboard({
      repo,
      settings,
      certs,
      sync,
      serverRunning: server.isRunning,
      serverUrls: server.accessUrls,
    });
    return {
      version: app.getVersion(),
      electron: process.versions.electron,
      node: process.versions.node,
      platform: process.platform,
      userData: ctx.appPaths.userData,
      dbSize: db.sizeBytes(),
      photoCount: totals.photosTotal,
      storageRoot: cfg.storage.root,
      freeBytes: usage.storage.freeBytes,
      httpsMode: certs.status().mode,
      domain: cfg.https.domain || null,
      lanIps: currentNetwork(settings, certs, server.isRunning, server.accessUrls).lanIps,
      errors: logger.errorCount,
    };
  });

  ipcMain.handle('settings:get', async () => settings.get());
  ipcMain.handle('settings:update', async (_e, patch: SettingsPatch) => settings.update(patch));
  ipcMain.handle('settings:brand', async (_e, name: string) => {
    const valid = validateBrandName(name);
    if (!valid.ok) throw new Error(valid.error);
    const next = settings.update({ brand: { name: valid.value } });
    return { settings: next, brand: makeBrand(next.brand.name) };
  });
  ipcMain.handle('settings:brand-restore', async () => {
    const next = settings.restoreBrand();
    return { settings: next, brand: makeBrand(next.brand.name) };
  });
  ipcMain.handle('settings:choose-storage', async () => {
    const res = await dialog.showOpenDialog(requireWindow(ctx)!, {
      title: 'Chọn thư mục lưu ảnh',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: settings.get().storage.root,
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const root = res.filePaths[0];
    await ensureStorageDirs(root);
    settings.update({ storage: { root } });
    return root;
  });
  ipcMain.handle('settings:choose-backup-folder', async () => {
    const res = await dialog.showOpenDialog(requireWindow(ctx)!, {
      title: 'Chọn thư mục sao lưu',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: settings.get().backup.folder,
    });
    if (res.canceled || !res.filePaths[0]) return null;
    settings.update({ backup: { folder: res.filePaths[0] } });
    return res.filePaths[0];
  });
  ipcMain.handle('settings:choose-sound', async () => {
    const res = await dialog.showOpenDialog(requireWindow(ctx)!, {
      title: 'Chọn âm thanh thông báo',
      properties: ['openFile'],
      filters: [{ name: 'Âm thanh', extensions: ['mp3', 'wav', 'ogg', 'm4a'] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const src = res.filePaths[0];
    const stat = await fsp.stat(src);
    if (stat.size > 20 * 1024 * 1024) throw new Error('File âm thanh tối đa 20 MB.');
    await fsp.mkdir(ctx.soundsDir, { recursive: true });
    const ext = path.extname(src).toLowerCase();
    const name = `custom-${Date.now()}${ext}`;
    await fsp.copyFile(src, path.join(ctx.soundsDir, name));
    settings.update({ notifications: { sound: 'custom', customSound: `sound:${name}` } });
    return name;
  });
  ipcMain.handle('settings:test-sound', async () => undefined);

  ipcMain.handle('submissions:list', async (_e, q) => repo.listSubmissions(q ?? {}));
  ipcMain.handle('submissions:get', async (_e, id: number) => repo.getSubmission(id));
  ipcMain.handle('submissions:photos', async (_e, id: number) => {
    return repo.listPhotos({ submissionId: id, status: 'all', limit: 1000, offset: 0, sort: 'oldest' }).items;
  });
  ipcMain.handle('submissions:status', async (_e, id: number, status: SubmissionStatus) => {
    repo.setSubmissionStatus(id, status);
    repo.log('submission.status', `Cập nhật lượt gửi #${id} → ${status}`);
    ctx.broadcast({ type: 'stats:changed' });
  });
  ipcMain.handle('submissions:note', async (_e, id: number, note: string) => {
    repo.setSubmissionNote(id, String(note ?? ''));
  });
  ipcMain.handle('submissions:assign', async (_e, id: number, customerId: number) => {
    const result = repo.assignSubmissionCustomer(id, customerId);
    ctx.broadcast({ type: 'stats:changed' });
    return result;
  });
  ipcMain.handle('submissions:reveal', async (_e, id: number) => {
    const photos = repo.listPhotos({ submissionId: id, status: 'all', limit: 1, offset: 0 }).items;
    if (photos[0]) {
      const file = await library.reveal(photos[0].id).catch(() => null);
      if (file) return shell.showItemInFolder(file);
    }
    const sub = repo.getSubmission(id);
    if (sub?.customerId) {
      const customer = repo.getCustomer(sub.customerId);
      if (customer) {
        const day = sub.createdAt.slice(0, 10);
        const folder = path.join(settings.get().storage.root, day);
        if (fs.existsSync(folder)) return shell.openPath(folder);
      }
    }
    return shell.openPath(settings.get().storage.root);
  });

  ipcMain.handle('photos:list', async (_e, q) => repo.listPhotos(q ?? {}));
  ipcMain.handle('photos:get', async (_e, id: number) => repo.getPhoto(id));
  ipcMain.handle('photos:trash', async (_e, ids: number[]) => library.trash(ids ?? []));
  ipcMain.handle('photos:restore', async (_e, ids: number[]) => library.restore(ids ?? []));
  ipcMain.handle('photos:empty-trash', async () => library.emptyTrash());
  ipcMain.handle('photos:trash-list', async () => repo.trashedPhotos(500));
  ipcMain.handle('photos:reveal', async (_e, id: number) => {
    const abs = await library.reveal(id);
    shell.showItemInFolder(abs);
  });
  ipcMain.handle('photos:open', async (_e, id: number) => {
    const abs = await library.reveal(id);
    const err = await shell.openPath(abs);
    if (err) throw new Error(err);
  });
  ipcMain.handle('photos:copy-paths', async (_e, ids: number[]) => {
    const paths: string[] = [];
    for (const id of ids ?? []) {
      const stat = await library.fileStats(id);
      if (stat) paths.push(stat.path);
    }
    clipboard.writeText(paths.join('\r\n'));
    return paths.length;
  });
  ipcMain.handle('photos:export', async (_e, ids: number[]) => {
    const win = requireWindow(ctx);
    const res = await dialog.showOpenDialog(win!, {
      title: 'Chọn thư mục để sao chép ảnh',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return { ok: false, count: 0, message: 'Đã huỷ.' };
    const result = await library.exportCopy(ids ?? [], res.filePaths[0]);
    return { ok: true, count: result.count, message: `Đã sao chép ${result.count} ảnh.` };
  });

  ipcMain.handle('customers:list', async (_e, q) => repo.listCustomers(q ?? {}));
  ipcMain.handle('customers:get', async (_e, id: number) => repo.getCustomerDetail(id));
  ipcMain.handle('customers:update', async (_e, id: number, patch) => {
    const result = repo.updateCustomer(id, patch ?? {});
    ctx.broadcast({ type: 'stats:changed' });
    return result;
  });
  ipcMain.handle('customers:merge', async (_e, sourceId: number, targetId: number) => {
    const result = repo.mergeCustomers(sourceId, targetId);
    ctx.broadcast({ type: 'stats:changed' });
    return result;
  });
  ipcMain.handle('customers:export', async () => {
    const list = repo.exportCustomers();
    const win = requireWindow(ctx);
    const res = await dialog.showSaveDialog(win!, {
      title: 'Xuất danh sách khách hàng',
      defaultPath: path.join(app.getPath('documents'), `khach-hang-${new Date().toISOString().slice(0, 10)}.csv`),
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, count: 0 };
    const csv = [
      ['Mã', 'Tên', 'Số điện thoại', 'Email', 'Phân loại', 'Số lượt', 'Số ảnh', 'Lần đầu', 'Gần nhất', 'Ghi chú'],
      ...list.map((c) => [
        c.publicId,
        c.name,
        c.phone,
        c.email ?? '',
        c.tier === 'vip' ? 'Thân thiết' : c.tier === 'returning' ? 'Quay lại' : 'Mới',
        String(c.submissionCount),
        String(c.photoCount),
        c.firstVisitAt ?? '',
        c.lastVisitAt ?? '',
        c.notes ?? '',
      ]),
    ]
      .map((row) => row.map(csvCell).join(','))
      .join('\r\n');
    await fsp.writeFile(res.filePath, `\uFEFF${csv}`, 'utf8');
    repo.log('customer.export', `Xuất ${list.length} khách hàng`);
    return { ok: true, path: res.filePath, count: list.length };
  });

  ipcMain.handle('notifications:list', async () => repo.listNotifications(100));
  ipcMain.handle('notifications:unread', async () => repo.unreadNotifications());
  ipcMain.handle('notifications:read', async (_e, id: number) => repo.markNotificationRead(id));
  ipcMain.handle('notifications:read-all', async () => repo.markAllNotificationsRead());
  ipcMain.handle('notifications:delete', async (_e, id: number) => {
    repo.deleteNotification(Number(id));
    return { removed: 1 };
  });
  ipcMain.handle('notifications:delete-read', async () => ({ removed: repo.deleteReadNotifications() }));
  ipcMain.handle('notifications:delete-all', async () => ({ removed: repo.deleteAllNotifications() }));

  ipcMain.handle('qr:data', async () => getQrPayload(settings.get(), primaryAccessUrl(settings)));
  ipcMain.handle('qr:export-png', async () => {
    const win = requireWindow(ctx);
    const res = await dialog.showSaveDialog(win!, {
      title: 'Lưu bảng QR (PNG)',
      defaultPath: path.join(app.getPath('pictures'), `bang-qr-${slug(makeBrand(settings.get().brand.name).full)}.png`),
      filters: [{ name: 'PNG', extensions: ['png'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, message: 'Đã huỷ.' };
    await renderPoster(ctx, async (poster) => {
      const png = await capturePosterPng(poster);
      await fsp.writeFile(res.filePath!, png);
    });
    return { ok: true, path: res.filePath, message: 'Đã xuất ảnh PNG.' };
  });
  ipcMain.handle('qr:export-pdf', async () => {
    const win = requireWindow(ctx);
    const res = await dialog.showSaveDialog(win!, {
      title: 'Lưu bảng QR (PDF)',
      defaultPath: path.join(app.getPath('pictures'), `bang-qr-${slug(makeBrand(settings.get().brand.name).full)}.pdf`),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, message: 'Đã huỷ.' };
    await renderPoster(ctx, async (poster) => {
      const pdf = await poster.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        scale: 0.64,
        preferCSSPageSize: false,
      });
      await fsp.writeFile(res.filePath!, pdf);
    });
    return { ok: true, path: res.filePath, message: 'Đã xuất PDF.' };
  });
  ipcMain.handle('qr:print', async () => {
    await new Promise<void>((resolve, reject) => {
      void renderPoster(ctx, async (poster) => {
        poster.webContents.print(
          {
            silent: false,
            printBackground: true,
            pageSize: 'A4',
            margins: { marginType: 'none' },
            scaleFactor: 64,
          },
          (ok, reason) => {
            if (ok) resolve();
            else reject(new Error(reason || 'Không in được.'));
          },
        );
      }).catch(reject);
    });
    return { ok: true, message: 'Đã gửi lệnh in.' };
  });
  ipcMain.handle('qr:save-logo', async () => {
    const win = requireWindow(ctx);
    const res = await dialog.showOpenDialog(win!, {
      title: 'Chọn logo cho bảng QR',
      properties: ['openFile'],
      filters: [{ name: 'Ảnh', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const buf = await sharp(res.filePaths[0]).resize(256, 256, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
    const dataUrl = `data:image/png;base64,${buf.toString('base64')}`;
    settings.update({ qr: { logoDataUrl: dataUrl } });
    return dataUrl;
  });

  ipcMain.handle('https:status', async () => ({
    ...certs.status(),
    accessUrls: server.accessUrls,
  }));
  ipcMain.handle('https:set-duckdns-token', async (_e, token: string | null) => {
    const status = certs.setDuckdnsToken(typeof token === 'string' ? token.trim() || null : null);
    return { ...status, accessUrls: server.accessUrls };
  });
  ipcMain.handle('https:issue', async (_e, manual: boolean) => {
    if (manual) {
      void certs.issueAcme(true).catch((err) => logger.warn('https', (err as Error).message));
      return { ...certs.status(), accessUrls: server.accessUrls };
    }
    const status = await certs.issueAcme(false);
    return { ...status, accessUrls: server.accessUrls };
  });
  ipcMain.handle('https:verify', async () => certs.verifyManual());
  ipcMain.handle('https:cancel', async () => certs.cancelManual());

  ipcMain.handle('sync:run', async () => sync.full('manual'));
  ipcMain.handle('sync:status', async () => sync.status());
  ipcMain.handle('network:info', async () => currentNetwork(settings, certs, server.isRunning, server.accessUrls));
  ipcMain.handle('network:pause', async (_e, paused: boolean) => {
    settings.update({ network: { paused: !!paused } });
    repo.log('network.pause', paused ? 'Tạm dừng nhận ảnh' : 'Tiếp tục nhận ảnh');
    return currentNetwork(settings, certs, server.isRunning, server.accessUrls);
  });

  ipcMain.handle('backup:list', async () => backup.list());
  ipcMain.handle('backup:run', async () => backup.run());
  ipcMain.handle('backup:restore', async (_e, filePath: string) => {
    const res = await backup.prepareRestore(filePath);
    if (res.ok) {
      setTimeout(() => {
        app.relaunch();
        app.exit(0);
      }, 900);
    }
    return res;
  });

  ipcMain.handle('system:open-data', async () => shell.openPath(ctx.appPaths.userData));
  ipcMain.handle('system:open-path', async (_e, target: string) => shell.openPath(target));
  ipcMain.handle('system:open-external', async (_e, url: string) => {
    if (!/^(https?:|mailto:)/i.test(url)) throw new Error('Liên kết không hợp lệ.');
    if (/^https?:/i.test(url)) {
      const host = new URL(url).hostname.toLowerCase();
      const allowed = host === 'duckdns.org' || host.endsWith('.duckdns.org') || host === 'letsencrypt.org' || host.endsWith('.letsencrypt.org');
      if (!allowed) throw new Error('Chỉ mở liên kết DuckDNS hoặc Let\'s Encrypt.');
    }
    await shell.openExternal(url);
  });
  ipcMain.handle('system:open-domain-wizard', async (event) => {
    if (event.sender !== ctx.getWindow()?.webContents) throw new Error('Yêu cầu không hợp lệ.');
    ctx.openWizard();
  });
  ipcMain.handle('system:quit', async () => ctx.quit());
  ipcMain.handle('system:restart', async () => {
    app.relaunch();
    app.exit(0);
  });
  ipcMain.handle('system:set-zoom', async (_e, factor: number) => {
    const win = requireWindow(ctx);
    const value = Math.min(1.5, Math.max(0.7, Number(factor) || 1));
    win?.webContents.setZoomFactor(value);
  });

  /* ---------------- Domain wizard (paired renderer only) ---------------- */
  const guardWizard = (event: IpcMainInvokeEvent, payload: { pair?: string } | undefined) => {
    const win = ctx.getWizardWindow();
    if (!win || win.isDestroyed() || event.sender !== win.webContents || !payload?.pair || payload.pair !== ctx.getWizardPair()) {
      throw new Error('Phiên trợ lý không hợp lệ. Hãy mở lại từ ứng dụng chính.');
    }
  };
  const wizardHandler = <T>(channel: string, fn: (args: unknown[]) => Promise<T> | T) => {
    ipcMain.handle(channel, async (event, payload: { pair?: string; args?: unknown[] } | undefined) => {
      guardWizard(event, payload);
      return fn(Array.isArray(payload?.args) ? payload!.args! : []);
    });
  };

  wizardHandler('wizard:init', async () => ctx.wizard.init());
  wizardHandler('wizard:check', async ([input]) => ctx.wizard.check(input as never));
  wizardHandler('wizard:save', async ([input]) => ctx.wizard.save(input as never));
  wizardHandler('wizard:dns', async () => ctx.wizard.dnsCheck());
  wizardHandler('wizard:start', async () => {
    const win = ctx.getWizardWindow();
    const listener = (event: unknown) => {
      if (win && !win.isDestroyed()) win.webContents.send('wizard:event', event);
    };
    certs.on('progress', listener);
    try {
      return await ctx.wizard.start();
    } finally {
      certs.off('progress', listener);
    }
  });
  wizardHandler('wizard:qr', async () => ctx.wizard.qr());
  wizardHandler('wizard:open-duckdns', async () => shell.openExternal('https://www.duckdns.org'));
  wizardHandler('wizard:open-main', async () => {
    const win = ctx.getWindow();
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });

  // Notifications popup is rendered from uploads.completed in index.ts.
  void uploads;
}

function csvCell(value: unknown): string {
  let text = String(value ?? '');
  // Prevent spreadsheet formula injection while keeping the data readable.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function slug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

async function capturePosterPng(win: BrowserWindow): Promise<Buffer> {
  const dbg = win.webContents.debugger;
  try {
    if (!dbg.isAttached()) dbg.attach('1.3');
    await dbg.sendCommand('Page.enable').catch(() => undefined);
    await dbg.sendCommand('Emulation.setDeviceMetricsOverride', {
      width: 1240,
      height: 1754,
      deviceScaleFactor: 1,
      mobile: false,
      screenWidth: 1240,
      screenHeight: 1754,
    });
    await new Promise((r) => setTimeout(r, 400));
    let timer: NodeJS.Timeout | null = null;
    const shot = dbg.sendCommand('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: 1240, height: 1754, scale: 2 },
    }) as Promise<{ data: string }>;
    const result = await Promise.race([
      shot,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Chụp poster quá thời gian')), 20_000);
      }),
    ]);
    if (timer) clearTimeout(timer);
    return Buffer.from(result.data, 'base64');
  } catch {
    const image = await win.webContents.capturePage();
    return image.toPNG();
  } finally {
    try {
      if (dbg.isAttached()) dbg.detach();
    } catch {
      /* ignore */
    }
  }
}

async function renderPoster(ctx: IpcContext, fn: (win: BrowserWindow) => Promise<void>): Promise<void> {
  const brand = makeBrand(ctx.settings.get().brand.name);
  const html = await buildPosterHtmlAsync({
    settings: ctx.settings.get(),
    accessUrl: primaryAccessUrl(ctx.settings),
    secure: ctx.certs.isSecure(),
    fontsDir: ctx.fontsDir,
  });
  const tmp = path.join(app.getPath('temp'), `hh-poster-${Date.now()}.html`);
  await fsp.writeFile(tmp, html, 'utf8');
  const win = new BrowserWindow({
    show: false,
    width: 1240,
    height: 900,
    useContentSize: true,
    frame: false,
    skipTaskbar: true,
    focusable: false,
    backgroundColor: '#F6F3EC',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.setTitle(`${brand.full} — Bảng QR`);
  try {
    await win.loadFile(tmp);
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)').catch(() => undefined);
    await new Promise((r) => setTimeout(r, 500));
    await fn(win);
  } finally {
    if (!win.isDestroyed()) win.destroy();
    await fsp.rm(tmp, { force: true }).catch(() => undefined);
  }
}

export type { OpenDialogOptions, SaveDialogOptions };
export type { BackupResult };
export { toPosix };
