import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyStatic from '@fastify/static';
import rateLimit from '@fastify/rate-limit';
import { WebSocketServer, type WebSocket } from 'ws';
import type { AppEvent, PublicConfig } from '../shared/types';
import { makeBrand } from '../shared/brand';
import { normalizePhone, maskPhone } from '../shared/phone';
import { IMAGE_FORMATS } from '../shared/imageTypes';
import { accessUrls, bindAddress, isAllowedClient, isLoopback, lanAddresses } from './net';
import { detectImageBuffer } from './storage';
import { primaryAccessUrl, buildDashboard } from './stats';
import type { Repo } from './repo';
import type { Db } from './db';
import type { SettingsStore } from './settings';
import type { UploadService } from './uploads';
import type { CertManager } from './https';
import type { SyncService } from './sync';
import type { Logger } from './logger';
import type { ThumbService } from './thumbnails';

interface ServerDeps {
  repo: Repo;
  db: Db;
  settings: SettingsStore;
  uploads: UploadService;
  certs: CertManager;
  sync: SyncService;
  logger: Logger;
  thumbs: ThumbService;
  webDir: string;
}

const ADMIN_PREFIX = '/api/admin';
const SESSION_TTL = 3 * 60 * 60 * 1000;

export class ApiServer {
  private app: FastifyInstance | null = null;
  private wss: WebSocketServer | null = null;
  private readonly deps: ServerDeps;
  private sessions = new Map<string, { customerId: number; expiresAt: number }>();
  private sessionTimer: NodeJS.Timeout | null = null;
  private wsHeartbeat: NodeJS.Timeout | null = null;
  private previewActive = 0;
  private running = false;
  private urls: string[] = [];
  private lastError: string | null = null;

  constructor(deps: ServerDeps) {
    this.deps = deps;
  }

  get isRunning() {
    return this.running;
  }

  get accessUrls(): string[] {
    return this.urls;
  }

  get error(): string | null {
    return this.lastError;
  }

  async start(): Promise<void> {
    const cfg = this.deps.settings.get();
    const tls = this.deps.certs.tls;
    if (!tls) throw new Error('Chưa có chứng chỉ TLS.');
    const webDir = this.deps.webDir;
    if (!fs.existsSync(path.join(webDir, 'index.html'))) {
      this.deps.logger.warn('server', `Chưa có Customer Web tại ${webDir}`);
    }
    const uploadBodyLimit = Math.max(48, cfg.upload.chunkMb + 2) * 1024 * 1024;
    const app = Fastify({
      logger: false,
      trustProxy: false,
      // JSON bodies stay small; binary uploads get their own parser/route limits.
      bodyLimit: 2 * 1024 * 1024,
      https: { key: tls.key, cert: tls.cert },
      disableRequestLogging: true,
      requestTimeout: 120000,
    });
    this.app = app;

    app.addContentTypeParser(
      'application/octet-stream',
      { parseAs: 'buffer', bodyLimit: uploadBodyLimit },
      (_req, body, done) => done(null, body),
    );

    await app.register(rateLimit, { global: false, max: 120, timeWindow: '1 minute', allowList: ['127.0.0.1', '::1'] });

    app.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
      const ip = req.socket.remoteAddress;
      const current = this.deps.settings.get();
      const admin = req.url.startsWith(ADMIN_PREFIX);
      if (admin) {
        if (!isLoopback(ip)) {
          return reply.code(403).send({ error: 'Khu vực quản trị chỉ truy cập được trên máy chủ.' });
        }
        return;
      }
      if (!isAllowedClient(ip, current.network.allowedCidrs)) {
        return reply.code(403).type('text/html; charset=utf-8').send(forbiddenHtml());
      }
      const host = String(req.headers.host ?? '').split(':')[0].toLowerCase();
      const allowedHosts = ['localhost', '127.0.0.1', current.https.domain, ...lanAddresses().map((x) => x.address)].filter(Boolean);
      if (host && !allowedHosts.includes(host) && !/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
        return reply.code(421).type('text/html; charset=utf-8').send(forbiddenHtml('Tên miền không hợp lệ.'));
      }
      // Do not let several phones hold large HEIC buffers at the same time.
      if (req.url === '/api/preview/heic') {
        if (this.previewActive >= 2) {
          return reply.code(429).send({ error: 'Đang xử lý ảnh HEIC khác, vui lòng thử lại sau vài giây.' });
        }
        this.previewActive++;
        let released = false;
        const release = () => {
          if (released) return;
          released = true;
          this.previewActive = Math.max(0, this.previewActive - 1);
        };
        reply.raw.once('finish', release);
        reply.raw.once('close', release);
      }
    });

    app.addHook('onSend', async (_req, reply, payload) => {
      reply.header('X-Content-Type-Options', 'nosniff');
      reply.header('X-Frame-Options', 'DENY');
      reply.header('Referrer-Policy', 'no-referrer');
      reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
      reply.header(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data: blob:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; worker-src 'self' blob:; font-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      );
      if (this.deps.certs.isSecure()) reply.header('Strict-Transport-Security', 'max-age=15552000');
      if (String(reply.getHeader('content-type') ?? '').includes('application/json')) {
        reply.header('Cache-Control', 'no-store');
      }
      return payload;
    });

    this.registerPublic(app);
    this.registerAdmin(app);

    await app.register(fastifyStatic, {
      root: webDir,
      prefix: '/',
      wildcard: true,
      index: false,
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (/[\\/]assets[\\/]/.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        else res.setHeader('Cache-Control', 'no-cache');
      },
    });

    app.get('/', async (_req, reply) => reply.type('text/html; charset=utf-8').sendFile('index.html'));

    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) {
        return reply.type('text/html; charset=utf-8').sendFile('index.html');
      }
      return reply.code(404).send({ error: 'Không tìm thấy.' });
    });

    app.setErrorHandler((err, req, reply) => {
      const e = err as { statusCode?: number; message?: string; code?: string };
      const status = e.statusCode ?? 500;
      if (status >= 500) this.deps.logger.error('server', `${req.method} ${req.url}: ${e.message ?? err}`);
      const message = status >= 500 ? 'Có lỗi xảy ra, vui lòng thử lại.' : e.message ?? 'Yêu cầu không hợp lệ.';
      reply.code(status).send({ error: message, code: e.code });
    });

    try {
      const bindHost = bindAddress(cfg.https.lanIp);
      await app.listen({ host: bindHost, port: cfg.network.port });
      this.running = true;
      this.lastError = null;
      const ipUrls = bindHost === '127.0.0.1' ? [] : [bindHost];
      this.urls = accessUrls(cfg.https.domain, cfg.network.port, ipUrls);
      this.attachWebSocket(app);
      this.startSessionCleanup();
      this.deps.logger.info('server', `Customer Web chỉ lắng nghe trên ${bindHost}: ${this.urls.join(', ')}`);
    } catch (err) {
      this.running = false;
      const message =
        (err as NodeJS.ErrnoException).code === 'EADDRINUSE'
          ? `Cổng ${cfg.network.port} đang bị chiếm. Hãy đổi cổng trong Cài đặt.`
          : (err as Error).message;
      this.lastError = message;
      this.deps.logger.error('server', message);
      await app.close().catch(() => undefined);
      if (this.app === app) this.app = null;
      throw new Error(message);
    }
  }

  private registerPublic(app: FastifyInstance) {
    app.get('/api/public-config', { config: { rateLimit: { max: 240, timeWindow: '1 minute' } } }, async () => {
      const cfg = this.deps.settings.get();
      const config: PublicConfig = {
        brand: makeBrand(cfg.brand.name),
        paused: cfg.network.paused,
        maxFileMb: cfg.upload.maxFileMb,
        maxFiles: cfg.upload.maxFiles,
        chunkMb: cfg.upload.chunkMb,
        accept: [...new Set(IMAGE_FORMATS.map((x) => x.ext))],
        accessUrl: primaryAccessUrl(this.deps.settings),
        httpsSecure: this.deps.certs.isSecure(),
      };
      return config;
    });

    app.post<{ Body: { phone?: string } }>(
      '/api/identify',
      { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
      async (req, reply) => {
        if (this.deps.settings.get().network.paused) {
          return reply.code(503).send({ error: 'Tiệm đang tạm dừng nhận ảnh.' });
        }
        const result = normalizePhone(req.body?.phone ?? '');
        if (!result.ok) return reply.code(400).send({ error: result.error });
        const customer = this.deps.repo.findCustomerByPhone(result.phone);
        if (!customer) {
          return { existing: false, name: null, token: null, maskedPhone: maskPhone(result.phone) };
        }
        const token = this.issueSession(customer.id);
        return {
          existing: true,
          name: customer.name,
          token,
          maskedPhone: maskPhone(result.phone),
        };
      },
    );

    app.post<{ Body: { phone?: string; name?: string; email?: string } }>(
      '/api/register',
      { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
      async (req, reply) => {
        if (this.deps.settings.get().network.paused) {
          return reply.code(503).send({ error: 'Tiệm đang tạm dừng nhận ảnh.' });
        }
        const phone = normalizePhone(req.body?.phone ?? '');
        if (!phone.ok) return reply.code(400).send({ error: phone.error });
        const name = String(req.body?.name ?? '').trim().slice(0, 60);
        if (name.length < 2) return reply.code(400).send({ error: 'Vui lòng nhập tên của bạn.' });
        const email = String(req.body?.email ?? '').trim().slice(0, 160);
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return reply.code(400).send({ error: 'Email chưa đúng định dạng.' });
        }
        const customer = this.deps.repo.findOrCreateCustomer({
          phone: phone.phone,
          phoneRaw: String(req.body?.phone ?? ''),
          name,
          email: email || undefined,
        });
        const token = this.issueSession(customer.id);
        return { existing: true, name: customer.name, token, maskedPhone: maskPhone(phone.phone) };
      },
    );

    app.post<{ Body: Buffer }>(
      '/api/preview/heic',
      { config: { rateLimit: { max: 30, timeWindow: '1 minute' } }, bodyLimit: 48 * 1024 * 1024 },
      async (req, reply) => {
        if (!this.sessionCustomer(req.headers['x-session-token'])) {
          return reply.code(401).send({ error: 'Phiên làm việc đã hết. Vui lòng nhập lại số điện thoại.' });
        }
        const buffer = req.body;
        if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
          return reply.code(400).send({ error: 'Không có dữ liệu ảnh.' });
        }
        const kind = detectImageBuffer(buffer);
        if (!kind || (kind.ext !== 'heic' && kind.ext !== 'heif')) {
          return reply.code(415).send({ error: 'Chỉ hỗ trợ xem trước ảnh HEIC.' });
        }
        try {
          const jpeg = await this.deps.thumbs.heicPreview(buffer, 640);
          return reply.type('image/jpeg').header('Cache-Control', 'no-store').send(jpeg);
        } catch {
          return reply.code(422).send({ error: 'Không đọc được ảnh HEIC này.' });
        }
      },
    );

    app.post<{ Body: { uploadId?: string; files?: unknown } }>(
      '/api/uploads',
      { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
      async (req, reply) => {
        const customerId = this.sessionCustomer(req.headers['x-session-token']);
        if (!customerId) return reply.code(401).send({ error: 'Phiên làm việc đã hết. Vui lòng nhập lại số điện thoại.' });
        const device = String(req.headers['x-device-label'] ?? '').slice(0, 60);
        try {
          const state = await this.deps.uploads.start({
            uploadId: String(req.body?.uploadId ?? ''),
            customerId,
            files: Array.isArray(req.body?.files) ? (req.body!.files as never[]) : [],
            ip: req.socket.remoteAddress,
            userAgent: String(req.headers['user-agent'] ?? '') + (device ? ` ${device}` : ''),
          });
          return state;
        } catch (err) {
          const e = err as { statusCode?: number; message: string; code?: string };
          return reply.code(e.statusCode ?? 400).send({ error: e.message, code: e.code });
        }
      },
    );

    app.get<{ Params: { uploadId: string } }>(
      '/api/uploads/:uploadId',
      { config: { rateLimit: { max: 240, timeWindow: '1 minute' } } },
      async (req, reply) => {
      try {
        return this.deps.uploads.getState(req.params.uploadId);
      } catch (err) {
        return reply.code(404).send({ error: (err as Error).message });
      }
    });

    app.put<{ Params: { uploadId: string; fileId: string }; Querystring: { offset?: string }; Body: Buffer }>(
      '/api/uploads/:uploadId/files/:fileId',
      {
        config: { rateLimit: { max: 9000, timeWindow: '1 minute' } },
        bodyLimit: 20 * 1024 * 1024,
      },
      async (req, reply) => {
        const offset = Number(req.query?.offset ?? -1);
        if (!Number.isInteger(offset) || offset < 0) return reply.code(400).send({ error: 'Vị trí gửi không hợp lệ.' });
        const chunk = req.body;
        if (!Buffer.isBuffer(chunk)) return reply.code(400).send({ error: 'Dữ liệu không hợp lệ.' });
        try {
          return await this.deps.uploads.writeChunk(req.params.uploadId, req.params.fileId, offset, chunk);
        } catch (err) {
          const e = err as { statusCode?: number; message: string; code?: string };
          return reply.code(e.statusCode ?? 400).send({ error: e.message, code: e.code });
        }
      },
    );

    app.post<{ Params: { uploadId: string; fileId: string } }>(
      '/api/uploads/:uploadId/files/:fileId/complete',
      async (req, reply) => {
        try {
          return await this.deps.uploads.completeFile(req.params.uploadId, req.params.fileId);
        } catch (err) {
          const e = err as { statusCode?: number; message: string; code?: string };
          return reply.code(e.statusCode ?? 400).send({ error: e.message, code: e.code });
        }
      },
    );

    app.post<{ Params: { uploadId: string } }>('/api/uploads/:uploadId/complete', async (req, reply) => {
      try {
        const result = await this.deps.uploads.completeUpload(req.params.uploadId);
        return { receiptCode: result.submission.code, photoCount: result.submission.photoCount };
      } catch (err) {
        const e = err as { statusCode?: number; message: string; code?: string };
        return reply.code(e.statusCode ?? 400).send({ error: e.message, code: e.code });
      }
    });

    app.get<{ Params: { uploadId: string } }>(
      '/api/receipt/:uploadId',
      { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
      async (req, reply) => {
      const receipt = this.deps.uploads.receipt(req.params.uploadId);
      if (!receipt) return reply.code(404).send({ error: 'Không tìm thấy lượt gửi.' });
      return receipt;
    });

    app.get('/api/status', { config: { rateLimit: { max: 240, timeWindow: '1 minute' } } }, async () => {
      const cfg = this.deps.settings.get();
      return {
        paused: cfg.network.paused,
        brand: makeBrand(cfg.brand.name),
        secure: this.deps.certs.isSecure(),
        serverTime: new Date().toISOString(),
      };
    });
  }

  private registerAdmin(app: FastifyInstance) {
    app.get<{ Querystring: { days?: string } }>('/api/admin/dashboard', async (req) => {
      return buildDashboard({
        repo: this.deps.repo,
        settings: this.deps.settings,
        certs: this.deps.certs,
        sync: this.deps.sync,
        serverRunning: this.running,
        serverUrls: this.urls,
        days: Number(req.query?.days ?? 30),
      });
    });

    app.get<{ Querystring: Record<string, string> }>('/api/admin/photos', async (req) => {
      const q = req.query ?? {};
      return this.deps.repo.listPhotos({
        search: q.search,
        from: q.from,
        to: q.to,
        format: q.format,
        status: (q.status as never) ?? 'active',
        sort: (q.sort as never) ?? 'newest',
        limit: Number(q.limit ?? 100),
        offset: Number(q.offset ?? 0),
      });
    });

    app.get('/api/admin/customers', async () => this.deps.repo.listCustomers({ limit: 100, offset: 0 }));

    app.get<{ Querystring: Record<string, string> }>('/api/admin/submissions', async (req) => {
      const q = req.query ?? {};
      return this.deps.repo.listSubmissions({
        search: q.search,
        status: (q.status as never) ?? 'all',
        limit: Number(q.limit ?? 50),
        offset: Number(q.offset ?? 0),
      });
    });

    app.get('/api/admin/health', async () => ({
      ok: this.running,
      urls: this.urls,
      secure: this.deps.certs.isSecure(),
      paused: this.deps.settings.get().network.paused,
      photos: this.deps.repo.totals().photosTotal,
    }));
  }

  private startSessionCleanup() {
    if (this.sessionTimer) return;
    this.sessionTimer = setInterval(() => {
      const now = Date.now();
      for (const [token, session] of this.sessions) {
        if (session.expiresAt < now) this.sessions.delete(token);
      }
      // Hard boundary against token flooding from a compromised LAN device.
      while (this.sessions.size > 3000) {
        const oldest = this.sessions.keys().next().value;
        if (!oldest) break;
        this.sessions.delete(oldest);
      }
    }, 10 * 60 * 1000);
    this.sessionTimer.unref?.();
  }

  private issueSession(customerId: number): string {
    const token = crypto.randomBytes(24).toString('hex');
    this.sessions.set(token, { customerId, expiresAt: Date.now() + SESSION_TTL });
    if (this.sessions.size > 500) {
      const now = Date.now();
      for (const [k, v] of this.sessions) if (v.expiresAt < now) this.sessions.delete(k);
    }
    return token;
  }

  private sessionCustomer(token: unknown): number | null {
    if (typeof token !== 'string') return null;
    const session = this.sessions.get(token);
    if (!session) return null;
    if (session.expiresAt < Date.now()) {
      this.sessions.delete(token);
      return null;
    }
    return session.customerId;
  }

  private attachWebSocket(app: FastifyInstance) {
    const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 64 });
    this.wss = wss;
    app.server.on('upgrade', (req, socket, head) => {
      try {
        const url = new URL(req.url ?? '/', 'https://local');
        if (url.pathname !== '/ws') {
          socket.destroy();
          return;
        }
        const allowed = isAllowedClient(req.socket.remoteAddress ?? undefined, this.deps.settings.get().network.allowedCidrs);
        if (!allowed) {
          socket.destroy();
          return;
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          const admin = isLoopback(req.socket.remoteAddress);
          (ws as WebSocket & { isAdmin?: boolean }).isAdmin = admin;
          wss.emit('connection', ws, req);
        });
      } catch {
        socket.destroy();
      }
    });
    type LiveSocket = WebSocket & { isAlive?: boolean; isAdmin?: boolean };
    wss.on('connection', (ws) => {
      const live = ws as LiveSocket;
      if (wss.clients.size > 100) {
        live.close(1013, 'Too many connections');
        return;
      }
      live.isAlive = true;
      ws.on('pong', () => {
        live.isAlive = true;
      });
      ws.on('error', () => undefined);
      ws.send(
        JSON.stringify({
          type: 'brand:updated',
          brand: makeBrand(this.deps.settings.get().brand.name),
        } satisfies AppEvent),
      );
      ws.send(JSON.stringify({ type: 'paused', paused: this.deps.settings.get().network.paused }));
    });
    this.wsHeartbeat = setInterval(() => {
      for (const client of wss.clients) {
        const live = client as LiveSocket;
        if (live.isAlive === false) {
          live.terminate();
          continue;
        }
        live.isAlive = false;
        try {
          live.ping();
        } catch {
          live.terminate();
        }
      }
    }, 30_000);
    this.wsHeartbeat.unref?.();
    wss.on('close', () => {
      if (this.wss !== wss) return;
      if (this.wsHeartbeat) clearInterval(this.wsHeartbeat);
      this.wsHeartbeat = null;
    });
  }

  broadcast(event: AppEvent) {
    if (!this.wss) return;
    const raw = JSON.stringify(event);
    for (const client of this.wss.clients) {
      const ws = client as WebSocket & { isAdmin?: boolean; readyState?: number };
      if (ws.readyState !== 1) continue;
      if (!ws.isAdmin && event.type !== 'brand:updated') continue;
      try {
        ws.send(raw);
      } catch {
        /* ignore */
      }
    }
  }

  async stop() {
    this.sessions.clear();
    if (this.sessionTimer) {
      clearInterval(this.sessionTimer);
      this.sessionTimer = null;
    }
    if (this.wsHeartbeat) {
      clearInterval(this.wsHeartbeat);
      this.wsHeartbeat = null;
    }
    if (this.wss) {
      for (const client of this.wss.clients) client.terminate();
      this.wss.close();
      this.wss = null;
    }
    if (this.app) {
      await this.app.close().catch(() => undefined);
      this.app = null;
    }
    this.running = false;
  }
}

function forbiddenHtml(message = 'Trang này chỉ truy cập được từ Wi-Fi của tiệm.'): string {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Không có quyền truy cập</title><style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F6F3EC;color:#0B0B0C;font-family:'Segoe UI',system-ui,sans-serif}
  .box{max-width:420px;padding:36px;background:#fff;border-radius:24px;box-shadow:0 20px 60px rgba(0,0,0,.08);text-align:center}
  h1{font-size:22px;margin:0 0 10px}p{color:#6b6459;line-height:1.6;margin:0}
  .dot{display:inline-flex;width:56px;height:56px;border-radius:50%;background:#F5C242;align-items:center;justify-content:center;font-size:26px;margin-bottom:18px}
  </style></head><body><div class="box"><div class="dot">!</div><h1>Không thể truy cập</h1><p>${message}</p></div></body></html>`;
}

export type { FastifyRequest, FastifyReply };
