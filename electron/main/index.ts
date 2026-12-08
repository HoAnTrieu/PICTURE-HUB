import { app, BrowserWindow, Menu, Notification, Tray, clipboard, nativeImage, nativeTheme, protocol, safeStorage, shell } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AppEvent, AppPaths } from '../shared/types';
import { escapeHtml, makeBrand, brandParts } from '../shared/brand';
import { Db } from './db';
import { Repo } from './repo';
import { SettingsStore } from './settings';
import { Logger } from './logger';
import { ThumbService } from './thumbnails';
import { UploadService } from './uploads';
import { SyncService } from './sync';
import { CertManager } from './https';
import { SecretStore } from './secrets';
import { DuckDnsService } from './duckdns';
import { WizardService } from './wizard';
import { ApiServer } from './server';
import { LibraryService } from './library';
import { BackupService } from './backup';
import { MediaService } from './media';
import { registerIpc } from './ipc';
import { currentNetwork } from './stats';
import { primaryLanIp } from './net';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'hhmedia',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, bypassCSP: false },
  },
]);

app.setName('Photohub');
app.setAppUserModelId('com.hunghub.app');
// Optional override for portable installs and isolated integration tests.
app.setPath(
  'userData',
  process.env.HUNGHUB_USER_DATA
    ? path.resolve(process.env.HUNGHUB_USER_DATA)
    : path.join(app.getPath('appData'), 'HungHUB'),
);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app
    .whenReady()
    .then(boot)
    .catch((err) => {
      console.error(err);
      app.quit();
    });
}

let mainWindow: BrowserWindow | null = null;
let splash: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let cleaned = false;
let cleaning = false;

let db: Db;
let repo: Repo;
let settings: SettingsStore;
let logger: Logger;
let thumbs: ThumbService;
let uploads: UploadService;
let sync: SyncService;
let certs: CertManager;
let secrets: SecretStore;
let duck: DuckDnsService;
let server: ApiServer;
let wizard: WizardService;
let wizardWindow: BrowserWindow | null = null;
let wizardPair = '';
const launchedForWizard = process.argv.includes('--domain-wizard');
let library: LibraryService;
let backup: BackupService;
let timers: NodeJS.Timeout[] = [];
let lastServerConfig = '';
let lastLanSignature = '';
let lastOnline = true;

function paths(): AppPaths {
  const userData = app.getPath('userData');
  return {
    userData,
    db: path.join(userData, 'data', 'hunghub.sqlite'),
    thumbnails: path.join(userData, 'thumbnails'),
    logs: path.join(userData, 'logs'),
    certs: path.join(userData, 'certs'),
    backup: path.join(userData, 'backups'),
  };
}

function assetsDir(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'assets') : path.join(app.getAppPath(), 'electron', 'assets');
}

function webDir(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..', 'dist-web');
}

function adminIndex(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'admin', 'index.html') : path.join(__dirname, '..', 'dist-admin', 'index.html');
}

function openWizardWindow() {
  if (!settings || !wizard) return;
  if (wizardWindow && !wizardWindow.isDestroyed()) {
    if (wizardWindow.isMinimized()) wizardWindow.restore();
    wizardWindow.show();
    wizardWindow.focus();
    return;
  }
  wizardPair = crypto.randomBytes(24).toString('hex');
  const brand = makeBrand(settings.get().brand.name);
  wizardWindow = new BrowserWindow({
    width: 980,
    height: 780,
    minWidth: 860,
    minHeight: 680,
    show: false,
    backgroundColor: resolvedDark() ? '#0B0B0C' : '#F6F3EC',
    title: `${brand.full} — Trợ lý tên miền`,
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBarColors(),
    webPreferences: {
      preload: path.join(__dirname, 'wizard-preload.js'),
      additionalArguments: [`--hh-pair=${wizardPair}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      webSecurity: true,
    },
  });
  wizardWindow.setMenuBarVisibility(false);
  wizardWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  wizardWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });
  wizardWindow.once('ready-to-show', () => wizardWindow?.show());
  wizardWindow.on('closed', () => {
    wizardWindow = null;
    wizardPair = '';
  });
  void wizardWindow.loadFile(adminIndex(), { query: { wizard: '1' } });
}

function applyLoginItem() {
  if (!app.isPackaged) return;
  try {
    app.setLoginItemSettings({ openAtLogin: settings.get().startup.openAtLogin, path: process.execPath });
  } catch {
    /* ignore */
  }
}

function resolvedDark(): boolean {
  const theme = settings.get().appearance.theme;
  return theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors);
}

function titleBarColors() {
  const dark = resolvedDark();
  return {
    color: dark ? '#0B0B0C' : '#F6F3EC',
    symbolColor: dark ? '#F4F1EA' : '#0B0B0C',
    height: 64,
  };
}

function updateChrome() {
  const brand = makeBrand(settings.get().brand.name);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitle(`${brand.full} — Quản trị`);
    try {
      mainWindow.setTitleBarOverlay(titleBarColors());
      mainWindow.setBackgroundColor(resolvedDark() ? '#0B0B0C' : '#F6F3EC');
    } catch {
      /* older platforms */
    }
  }
  if (tray && !tray.isDestroyed()) {
    tray.setToolTip(`${brand.full} · ${settings.get().network.paused ? 'Tạm dừng nhận ảnh' : 'Đang nhận ảnh'}`);
    tray.setContextMenu(buildTrayMenu());
  }
}

function broadcast(event: AppEvent) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:event', event);
  }
  server?.broadcast(event);
}

function showWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

async function createMainWindow() {
  const brand = makeBrand(settings.get().brand.name);
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 930,
    minWidth: 1160,
    minHeight: 720,
    show: false,
    backgroundColor: resolvedDark() ? '#0B0B0C' : '#F6F3EC',
    title: `${brand.full} — Quản trị`,
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBarColors(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      webSecurity: true,
    },
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      const host = new URL(url).hostname.toLowerCase();
      if (host === 'duckdns.org' || host.endsWith('.duckdns.org') || host === 'letsencrypt.org' || host.endsWith('.letsencrypt.org')) {
        void shell.openExternal(url);
      }
    }
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });
  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.key === 'F12' && !app.isPackaged) mainWindow?.webContents.toggleDevTools();
    if (input.key === 'F5' && !app.isPackaged) mainWindow?.webContents.reload();
  });

  const logo = path.join(assetsDir(), 'icon-256.png');
  if (fs.existsSync(logo)) mainWindow.setIcon(logo);

  const started = Date.now();
  const ready = new Promise<void>((resolve) => mainWindow?.once('ready-to-show', () => resolve()));
  await mainWindow.loadFile(adminIndex());
  const showMain = () => {
    const wait = Math.max(0, 1150 - (Date.now() - started));
    setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      mainWindow.show();
      splash?.destroy();
      splash = null;
    }, wait);
  };
  await Promise.race([ready, new Promise((r) => setTimeout(r, 5000))]);
  showMain();
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) showWindow();
  }, 8000);

  mainWindow.on('close', (event) => {
    if (!quitting && settings.get().startup.closeToTray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
  mainWindow.on('minimize', () => {
    if (settings.get().startup.minimizeToTray) {
      mainWindow?.hide();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createSplash() {
  if (!fs.existsSync(path.join(assetsDir(), 'fonts'))) return;
  const brand = makeBrand(settings.get().brand.name);
  const font = (name: string) => {
    try {
      return fs.readFileSync(path.join(assetsDir(), 'fonts', name)).toString('base64');
    } catch {
      return '';
    }
  };
  const bvp800 = `${font('bevietnampro-800-vi.woff2')}${'|'}${font('bevietnampro-800-latin.woff2')}`;
  const playfair = `${font('playfair-vi.woff2')}${'|'}${font('playfair-latin.woff2')}`;
  const [bvpVi, bvpLat] = bvp800.split('|');
  const [pfVi, pfLat] = playfair.split('|');
  const parts = brandParts(settings.get().brand.name);
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:"><style>
  @font-face{font-family:BVP;font-weight:800;src:url(data:font/woff2;base64,${bvpVi}) format('woff2');unicode-range:U+0102-0103,U+0110-0111,U+1EA0-1EF9}
  @font-face{font-family:BVP;font-weight:800;src:url(data:font/woff2;base64,${bvpLat}) format('woff2')}
  @font-face{font-family:PF;font-weight:700;src:url(data:font/woff2;base64,${pfVi}) format('woff2');unicode-range:U+0102-0103,U+0110-0111,U+1EA0-1EF9}
  @font-face{font-family:PF;font-weight:700;src:url(data:font/woff2;base64,${pfLat}) format('woff2')}
  *{box-sizing:border-box;margin:0}
  html,body{width:480px;height:320px;overflow:hidden;background:#0B0B0C;color:#fff;font-family:BVP,Segoe UI,sans-serif}
  .wrap{position:relative;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;overflow:hidden}
  .glow{position:absolute;width:420px;height:420px;border-radius:50%;background:radial-gradient(circle,rgba(245,194,66,.20),transparent 62%);top:-160px;right:-120px}
  .glow2{position:absolute;width:360px;height:360px;border-radius:50%;background:radial-gradient(circle,rgba(245,194,66,.10),transparent 65%);bottom:-180px;left:-100px}
  .word{display:flex;align-items:baseline;gap:9px;font-family:PF,Georgia,serif;font-size:64px;font-weight:700;letter-spacing:-2.4px;line-height:1;position:relative}
  .word b{font-family:BVP,sans-serif;font-size:50px;letter-spacing:5px;color:#F5C242;-webkit-text-stroke:1px rgba(245,194,66,.25)}
  .sub{font-size:11px;letter-spacing:5px;text-transform:uppercase;color:rgba(255,255,255,.42);font-weight:600}
  .bar{width:150px;height:3px;border-radius:2px;background:rgba(255,255,255,.10);overflow:hidden;margin-top:12px}
  .bar i{display:block;height:100%;width:40%;border-radius:2px;background:#F5C242;animation:load 1.15s cubic-bezier(.4,0,.2,1) infinite}
  @keyframes load{0%{transform:translateX(-120%)}100%{transform:translateX(320%)}}
  </style></head><body><div class="wrap"><div class="glow"></div><div class="glow2"></div>
  <div class="word">${escapeHtml(parts.name)}<b>${parts.fixed}</b></div>
  <div class="sub">Photo intake studio</div><div class="bar"><i></i></div></div></body></html>`;
  splash = new BrowserWindow({
    width: 480,
    height: 320,
    frame: false,
    resizable: false,
    transparent: true,
    show: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    webPreferences: { sandbox: true, contextIsolation: true },
  });
  splash.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  splash.on('closed', () => {
    splash = null;
  });
}

function buildTrayMenu(): Menu {
  const cfg = settings.get();
  const brand = makeBrand(cfg.brand.name);
  const url = server?.accessUrls[0] ?? '';
  return Menu.buildFromTemplate([
    { label: `Mở ${brand.full}`, click: () => showWindow() },
    {
      label: cfg.network.paused ? 'Tiếp tục nhận ảnh' : 'Tạm dừng nhận ảnh',
      click: () => {
        settings.update({ network: { paused: !cfg.network.paused } });
        repo.log('network.pause', cfg.network.paused ? 'Tiếp tục nhận ảnh' : 'Tạm dừng nhận ảnh');
        broadcast({ type: 'stats:changed' });
      },
    },
    { type: 'separator' },
    {
      label: 'Mã QR cho khách',
      click: () => {
        showWindow();
        broadcast({ type: 'navigate', page: 'qr' });
      },
    },
    {
      label: 'Sao chép địa chỉ truy cập',
      enabled: !!url,
      click: () => url && clipboard.writeText(url),
    },
    {
      label: 'Đồng bộ thư viện ngay',
      click: () => void sync.full('manual'),
    },
    { type: 'separator' },
    {
      label: 'Thoát',
      click: () => {
        void quitApp();
      },
    },
  ]);
}

function createTray() {
  const png = path.join(assetsDir(), 'tray.png');
  let image = nativeImage.createEmpty();
  try {
    image = nativeImage.createFromPath(png).resize({ width: 20, height: 20 });
  } catch {
    /* ignore */
  }
  tray = new Tray(image);
  updateChrome();
  tray.on('double-click', () => showWindow());
  tray.on('click', () => showWindow());
}

let restartPromise: Promise<void> | null = null;
let restartAgain = false;

async function restartServer(): Promise<void> {
  if (restartPromise) {
    restartAgain = true;
    return restartPromise;
  }
  restartPromise = (async () => {
    try {
      do {
        restartAgain = false;
        await server.stop();
        try {
          await server.start();
        } catch (err) {
          logger.error('server', (err as Error).message);
          broadcast({ type: 'toast', kind: 'error', message: `Không khởi động được máy chủ: ${(err as Error).message}` });
          break;
        }
      } while (restartAgain);
      broadcast({ type: 'network:changed', network: currentNetwork(settings, certs, server.isRunning, server.accessUrls) });
    } finally {
      restartPromise = null;
    }
  })();
  return restartPromise;
}

async function boot() {
  const p = paths();
  fs.mkdirSync(p.logs, { recursive: true });
  logger = new Logger(p.logs);
  try {
    await BackupService.applyPending(p.userData, p.db, (msg) => logger.info('restore', msg));
  } catch {
    /* ignore */
  }
  fs.mkdirSync(path.dirname(p.db), { recursive: true });
  fs.mkdirSync(p.thumbnails, { recursive: true });
  fs.mkdirSync(p.backup, { recursive: true });

  db = new Db(p.db);
  repo = new Repo(db);
  settings = new SettingsStore(db, p.userData, app.getPath('pictures'));
  secrets = new SecretStore(db, {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (value) => safeStorage.encryptString(value).toString('base64'),
    decrypt: (value) => safeStorage.decryptString(Buffer.from(value, 'base64')),
  });
  duck = new DuckDnsService(logger);
  thumbs = new ThumbService(p.thumbnails, logger);
  uploads = new UploadService(db, repo, settings, logger, thumbs);
  sync = new SyncService(repo, db, settings, logger);
  certs = new CertManager(p.userData, db, settings, logger, secrets, duck);
  library = new LibraryService(db, repo, settings, logger, thumbs);
  backup = new BackupService(p.userData, db, repo, settings, logger);
  server = new ApiServer({
    repo,
    db,
    settings,
    uploads,
    certs,
    sync,
    logger,
    thumbs,
    webDir: webDir(),
  });
  wizard = new WizardService(settings, secrets, duck, certs, server, logger);

  await certs.init();
  await fs.promises.mkdir(settings.get().storage.root, { recursive: true });
  lastServerConfig = JSON.stringify({
    port: settings.get().network.port,
    mode: settings.get().https.mode,
    domain: settings.get().https.domain,
    lanIp: settings.get().https.lanIp,
  });

  registerIpc({
    appPaths: p,
    db,
    repo,
    settings,
    logger,
    thumbs,
    uploads,
    sync,
    certs,
    server,
    library,
    backup,
    getWindow: () => mainWindow,
    openWizard: () => openWizardWindow(),
    getWizardPair: () => wizardPair,
    getWizardWindow: () => wizardWindow,
    wizard,
    broadcast,
    quit: () => void quitApp(),
    fontsDir: path.join(assetsDir(), 'fonts'),
    soundsDir: path.join(p.userData, 'sounds'),
    webDir: webDir(),
  });

  new MediaService(repo, settings, thumbs, path.join(p.userData, 'sounds')).register();

  createSplash();
  await createMainWindow();
  if (launchedForWizard) openWizardWindow();
  createTray();
  updateChrome();
  applyLoginItem();

  try {
    await server.start();
  } catch (err) {
    logger.error('server', (err as Error).message);
    setTimeout(() => {
      broadcast({
        type: 'toast',
        kind: 'error',
        message: `Customer Web chưa chạy: ${(err as Error).message}`,
      });
    }, 7000);
  }

  setTimeout(() => {
    void uploads
      .recover()
      .then(() => uploads.cleanupStale())
      .catch((err) => logger.warn('upload', `Phục hồi upload lỗi: ${(err as Error).message}`));
  }, 1200);

  certs.on('changed', () => {
    logger.info('https', 'Chứng chỉ thay đổi, khởi động lại máy chủ.');
    void restartServer();
  });
  certs.on('status', () => {
    broadcast({ type: 'https:status', status: { ...certs.status(), accessUrls: server.accessUrls } });
  });

  settings.on('brand', (name: string) => {
    const brand = makeBrand(name);
    broadcast({ type: 'brand:updated', brand });
    updateChrome();
  });
  settings.on('changed', (next, prev) => {
    updateChrome();
    broadcast({ type: 'settings:updated', settings: next });
    const config = JSON.stringify({
      port: next.network.port,
      mode: next.https.mode,
      domain: next.https.domain,
      lanIp: next.https.lanIp,
    });
    if (config !== lastServerConfig) {
      lastServerConfig = config;
      void restartServer();
    }
    if (next.storage.root !== prev.storage.root) {
      sync.cancel();
      void fs.promises.mkdir(next.storage.root, { recursive: true }).then(() => sync.restart());
    } else if (next.sync.watch !== prev.sync.watch || next.sync.enabled !== prev.sync.enabled) {
      void sync.restart();
    }
    if (next.startup.openAtLogin !== prev.startup.openAtLogin) applyLoginItem();
    if (JSON.stringify(next.https) !== JSON.stringify(prev.https)) {
      void certs.ensure();
    }
    if (next.appearance.theme !== prev.appearance.theme) updateChrome();
  });

  uploads.on('completed', (payload: { submission: any; notification: any; photos: any[]; brand: any }) => {
    broadcast({ type: 'upload:completed', ...payload });
    broadcast({ type: 'stats:changed' });
    if (settings.get().notifications.desktopPopup && !mainWindow?.isFocused()) {
      try {
        const n = new Notification({
          title: payload.notification.title,
          body: payload.notification.body,
          icon: path.join(assetsDir(), 'icon-256.png'),
        });
        n.on('click', () => showWindow());
        n.show();
      } catch {
        /* ignore */
      }
    }
  });

  sync.on('state', (state) => broadcast({ type: 'sync:state', state }));
  sync.on('changed', () => broadcast({ type: 'stats:changed' }));
  library.on('changed', () => broadcast({ type: 'stats:changed' }));

  if (settings.get().sync.enabled) {
    await sync.start();
    setTimeout(() => void sync.full('startup'), 2000);
  }

  scheduleJobs();
  const certDays = certs.daysLeft();
  if (settings.get().https.mode === 'acme' && certDays !== null && certDays <= 21) {
    setTimeout(() => {
      broadcast({
        type: 'toast',
        kind: 'info',
        message: `Chứng chỉ HTTPS còn ${certDays} ngày. Ứng dụng sẽ tự gia hạn khi đã cấu hình DuckDNS.`,
      });
    }, 6000);
  }
  lastLanSignature = JSON.stringify(currentNetwork(settings, certs, server.isRunning, server.accessUrls).lanIps);

  if (settings.get().https.mode === 'acme' && settings.get().https.domain) {
    setTimeout(() => {
      void certs.ensure();
    }, 4000);
    setTimeout(() => {
      void certs.autoRenew();
    }, 12000);
    setTimeout(() => {
      void certs.verifyDns().then((dns) => {
        if (!dns || dns.public.length === 0 || dns.publicMatches) return;
        broadcast({
          type: 'toast',
          kind: 'error',
          message: `Tên miền HTTPS đang trỏ về ${dns.public[0]}, không phải IP LAN hiện tại. Mở Trợ lý tên miền để cập nhật.`,
        });
      });
    }, 7000);
  }
}

function scheduleJobs() {
  timers.push(
    setInterval(() => {
      const cfg = settings.get();
      if (!cfg.https.autoRenew) return;
      void certs.autoRenew();
    }, 6 * 60 * 60 * 1000),
  );
  timers.push(
    setInterval(() => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const cfg = settings.get();
      if (!cfg.backup.enabled || cfg.backup.time !== hhmm) return;
      const last = cfg.backup.lastRunAt ? new Date(cfg.backup.lastRunAt) : null;
      if (last && last.toDateString() === now.toDateString()) return;
      void backup.run().then((res) => {
        if (res.ok) broadcast({ type: 'toast', kind: 'success', message: res.message });
      });
    }, 60 * 1000),
  );
  timers.push(
    setInterval(() => {
      void library.applyRetention().catch(() => undefined);
      void uploads.cleanupStale().catch(() => undefined);
      void certs.autoRenew().catch(() => undefined);
      void thumbs.prune(60).catch(() => undefined);
      repo.pruneHistory();
      repo.pruneEmptySubmissions();
    }, 12 * 60 * 60 * 1000),
  );
  timers.push(
    setInterval(() => {
      const network = currentNetwork(settings, certs, server.isRunning, server.accessUrls);
      const signature = JSON.stringify(network.lanIps);
      if (signature !== lastLanSignature) {
        lastLanSignature = signature;
        const primary = primaryLanIp();
        const configured = settings.get().https.lanIp;
        if (configured && !network.lanIps.includes(configured) && primary) {
          settings.updateQuiet({ https: { lanIp: primary } });
        }
        broadcast({ type: 'network:changed', network });
        broadcast({ type: 'stats:changed' });
        updateChrome();
        if (settings.get().https.mode === 'selfsigned') {
          // Keep the development certificate in sync with the LAN address.
          void certs.generateSelfSigned().catch(() => undefined);
        }
        // The HTTPS server binds one LAN interface. Re-bind when Windows moves
        // the address (Wi-Fi reconnect, hotspot start/stop) and refresh the
        // DuckDNS A record when managed by the wizard.
        void restartServer();
        if (settings.get().https.provider === 'duckdns') {
          void certs.updateARecord().catch(() => undefined);
        }
        const url = network.accessUrls[0];
        if (!network.online) {
          if (lastOnline) {
            broadcast({
              type: 'toast',
              kind: 'error',
              message: 'Không phát hiện kết nối mạng LAN. Điện thoại có thể không truy cập được Customer Web.',
            });
          }
          lastOnline = false;
        } else if (!lastOnline) {
          lastOnline = true;
          broadcast({ type: 'toast', kind: 'success', message: `Đã kết nối lại mạng LAN${url ? `: ${url}` : ''}` });
        } else if (url) {
          broadcast({ type: 'toast', kind: 'info', message: `Địa chỉ mạng đã thay đổi: ${url}` });
        }
      }
    }, 20 * 1000),
  );
}

async function quitApp() {
  quitting = true;
  await cleanup();
  app.quit();
}

async function cleanup() {
  if (cleaning) return;
  cleaning = true;
  for (const timer of timers) clearInterval(timer);
  timers = [];
  certs?.dispose();
  wizardWindow?.destroy();
  wizardWindow = null;
  await sync?.stop().catch(() => undefined);
  await server?.stop().catch(() => undefined);
  try {
    db?.close();
  } catch {
    /* ignore */
  }
  logger?.close();
  cleaned = true;
}

app.on('second-instance', (_event, argv) => {
  if (argv.includes('--domain-wizard')) openWizardWindow();
  else showWindow();
});

app.on('before-quit', (event) => {
  quitting = true;
  if (cleaned) return;
  event.preventDefault();
  void cleanup().finally(() => app.quit());
});

app.on('window-all-closed', () => {
  if (!settings || !settings.get().startup.closeToTray) {
    quitting = true;
    void cleanup().then(() => app.quit());
  }
});

app.on('activate', () => showWindow());

nativeTheme.on('updated', () => {
  if (settings) updateChrome();
});
