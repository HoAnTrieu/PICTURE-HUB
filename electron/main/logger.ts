import fs from 'node:fs';
import path from 'node:path';

type Level = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  at: string;
  level: Level;
  scope: string;
  message: string;
}

const RING = 600;

export class Logger {
  readonly dir: string;
  private ring: LogEntry[] = [];
  private stream: fs.WriteStream | null = null;
  private day = '';
  errorCount = 0;

  constructor(dir: string) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this.rotate();
  }

  private rotate() {
    const today = new Date().toISOString().slice(0, 10);
    if (today === this.day && this.stream) return;
    this.stream?.end();
    this.day = today;
    this.stream = fs.createWriteStream(path.join(this.dir, `app-${today}.log`), { flags: 'a' });
    // A full/removed disk must never crash the whole application through the
    // logger stream's 'error' event.
    this.stream.on('error', () => undefined);
  }

  private write(level: Level, scope: string, message: unknown) {
    const text = typeof message === 'string' ? message : safeString(message);
    const entry: LogEntry = { at: new Date().toISOString(), level, scope, message: text };
    this.ring.push(entry);
    if (this.ring.length > RING) this.ring.shift();
    if (level === 'error') this.errorCount++;
    this.rotate();
    this.stream?.write(`${JSON.stringify(entry)}\n`);
    if (level === 'error') console.error(`[${scope}]`, text);
  }

  debug(scope: string, msg: unknown) {
    this.write('debug', scope, msg);
  }
  info(scope: string, msg: unknown) {
    this.write('info', scope, msg);
  }
  warn(scope: string, msg: unknown) {
    this.write('warn', scope, msg);
  }
  error(scope: string, msg: unknown) {
    this.write('error', scope, msg);
  }
  recent(limit = 300): LogEntry[] {
    return this.ring.slice(-limit).reverse();
  }
  close() {
    this.stream?.end();
    this.stream = null;
  }
}

function safeString(value: unknown): string {
  try {
    if (value instanceof Error) return `${value.name}: ${value.message}\n${value.stack ?? ''}`;
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
