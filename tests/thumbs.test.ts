import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ThumbService } from '../electron/main/thumbnails';
import type { Logger } from '../electron/main/logger';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
});

const logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
} as unknown as Logger;

describe('thumbnail cache hygiene', () => {
  test('removes failed temp files and prunes orphaned temps', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-thumbs-'));
    dirs.push(dir);
    const cache = path.join(dir, 'cache');
    const service = new ThumbService(cache, logger);
    const bad = path.join(dir, 'bad.png');
    fs.writeFileSync(bad, 'not an image');

    expect(await service.ensure(1, bad, 'v1', 'thumb')).toBeNull();
    expect(fs.readdirSync(cache).filter((name) => name.endsWith('.tmp'))).toEqual([]);

    const orphan = path.join(cache, 'thumb-2-v1.webp.orphan.tmp');
    fs.writeFileSync(orphan, 'partial');
    const twoDaysAgo = new Date(Date.now() - 2 * 86400000);
    fs.utimesSync(orphan, twoDaysAgo, twoDaysAgo);
    await service.prune(60);
    expect(fs.existsSync(orphan)).toBe(false);
  });
});
