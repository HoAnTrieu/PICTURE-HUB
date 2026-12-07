import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { net, protocol } from 'electron';
import type { Repo } from './repo';
import type { SettingsStore } from './settings';
import type { ThumbService } from './thumbnails';
import { safeJoin } from '../shared/paths';

const PLACEHOLDER = (label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><rect width="640" height="640" fill="#F1EDE3"/><g fill="none" stroke="#B9B1A0" stroke-width="10" stroke-linecap="round"><rect x="190" y="220" width="260" height="200" rx="22"/><circle cx="270" cy="290" r="24"/><path d="M220 400l85-80 60 55 45-35 50 60"/></g><text x="320" y="490" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="24" fill="#8B8271">${label}</text></svg>`;

export class MediaService {
  constructor(
    private readonly repo: Repo,
    private readonly settings: SettingsStore,
    private readonly thumbs: ThumbService,
    private readonly soundsDir: string,
  ) {}

  register() {
    protocol.handle('hhmedia', async (request) => {
      try {
        const url = new URL(request.url);
        const kind = url.hostname;
        const idRaw = decodeURIComponent(url.pathname.replace(/^\//, ''));
        if (kind === 'sound') {
          const name = path.basename(idRaw);
          if (!/^[a-z0-9._-]{1,120}$/i.test(name)) return svgResponse('Âm thanh');
          const file = path.join(this.soundsDir, name);
          if (!fs.existsSync(file)) return svgResponse('Không có âm thanh');
          return net.fetch(pathToFileURL(file).href);
        }
        const id = Number(idRaw);
        if (!Number.isInteger(id) || id <= 0) return svgResponse('Ảnh');
        const photo = this.repo.getPhoto(id);
        if (!photo) return svgResponse('Không tìm thấy ảnh');
        const rel = photo.status === 'trashed' && photo.trashPath ? photo.trashPath : photo.relPath;
        const abs = safeJoin(this.settings.get().storage.root, rel);
        const version = `${photo.id}-${photo.size}-${Date.parse(photo.updatedAt) || 0}`;

        if (kind === 'thumb' || kind === 'preview') {
          const thumb = await this.thumbs.ensure(photo.id, abs, version, kind);
          if (!thumb) return svgResponse('Không xem được ảnh');
          return net.fetch(pathToFileURL(thumb).href, { headers: { 'cache-control': 'public, max-age=86400' } } as never);
        }
        if (kind === 'photo') {
          if (photo.ext === 'heic' || photo.ext === 'heif' || photo.ext === 'tiff' || photo.ext === 'tif') {
            const preview = await this.thumbs.ensure(photo.id, abs, version, 'preview');
            if (!preview) return svgResponse('Không xem được ảnh');
            return net.fetch(pathToFileURL(preview).href);
          }
          try {
            await fsp.access(abs);
          } catch {
            return svgResponse(photo.status === 'missing' ? 'File đã bị di chuyển' : 'Không tìm thấy file');
          }
          return net.fetch(pathToFileURL(abs).href);
        }
        return svgResponse('Ảnh');
      } catch {
        return svgResponse('Lỗi ảnh');
      }
    });
  }
}

function svgResponse(label: string): Response {
  return new Response(PLACEHOLDER(label), {
    status: 200,
    headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store' },
  });
}
