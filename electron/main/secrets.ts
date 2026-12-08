import type { Db } from './db';

const SECRETS_KEY = 'app.secrets.v1';

export interface SecretCodec {
  available(): boolean;
  encrypt(value: string): string;
  decrypt(value: string): string;
}

interface StoredSecrets {
  duckdnsToken?: string;
}

/**
 * Secrets are never part of AppSettings and therefore never cross IPC or the
 * Customer Web. The codec is Electron safeStorage (DPAPI on Windows); tests
 * inject an in-memory codec.
 */
export class SecretStore {
  constructor(
    private readonly db: Db,
    private readonly codec: SecretCodec,
  ) {}

  private read(): StoredSecrets {
    const raw = this.db.getSetting(SECRETS_KEY);
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw) as StoredSecrets;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private write(value: StoredSecrets) {
    this.db.setSetting(SECRETS_KEY, value);
  }

  isAvailable(): boolean {
    try {
      return this.codec.available();
    } catch {
      return false;
    }
  }

  hasDuckdnsToken(): boolean {
    return !!this.getDuckdnsToken();
  }

  getDuckdnsToken(): string | null {
    const encrypted = this.read().duckdnsToken;
    if (!encrypted) return null;
    try {
      const value = this.codec.decrypt(encrypted).trim();
      return value || null;
    } catch {
      return null;
    }
  }

  setDuckdnsToken(token: string | null) {
    const next = this.read();
    const value = String(token ?? '').trim();
    if (!value) {
      delete next.duckdnsToken;
      this.write(next);
      return;
    }
    if (!this.isAvailable()) {
      throw new Error('Windows chưa sẵn sàng mã hóa token. Hãy đăng nhập bằng tài khoản Windows hiện tại rồi thử lại.');
    }
    next.duckdnsToken = this.codec.encrypt(value);
    this.write(next);
  }
}
