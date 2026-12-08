import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Copy,
  Image as ImageIcon,
  Images,
  Info,
  Lock,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  UploadCloud,
  UserRound,
  WifiOff,
  X,
} from 'lucide-react';
import type { PublicConfig, UploadState } from '../../electron/shared/types';
import { formatPhone, normalizePhone } from '../../electron/shared/phone';
import { ACCEPT_ATTRIBUTE, ACCEPTED_LABEL, fileExtension, isAcceptedImageName, isAcceptedMime } from '../../electron/shared/imageTypes';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1).replace('.', ',')} ${units[i]}`;
}

type Stage = 'loading' | 'phone' | 'profile' | 'welcome' | 'pick' | 'uploading' | 'success' | 'paused';
type ItemStatus = 'ready' | 'uploading' | 'done' | 'error' | 'rejected';

interface Item {
  fileId: string;
  file: File;
  preview: string | null;
  status: ItemStatus;
  uploaded: number;
  error?: string;
}

interface RejectedFile {
  name: string;
  reason: string;
}

interface Session {
  token: string;
  name: string;
  maskedPhone: string;
  phone: string;
}

class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const headers: Record<string, string> = {};
  let body = init?.body;
  if (init?.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(init.json);
  }
  const res = await fetch(path, { ...init, body, headers: { ...headers, ...(init?.headers as Record<string, string>) } });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new ApiError(data?.error || 'Có lỗi xảy ra, vui lòng thử lại.', res.status, data?.code);
  }
  return data as T;
}

function Wordmark({ name, size = 26 }: { name: string; size?: number }) {
  const len = Array.from(name).length;
  const scale = len > 9 ? Math.max(0.55, 1 - (len - 9) * 0.04) : 1;
  const hasOwnHub = name.toLowerCase().endsWith('hub');
  const base = hasOwnHub ? name.slice(0, -3) : name;
  const suffix = hasOwnHub ? name.slice(-3) : 'HUB';
  return (
    <span className="cw-wordmark" style={{ fontSize: size * scale }}>
      <span className="cw-wm-name">{base}</span>
      <b>{suffix}</b>
    </span>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? 'K') + (parts[parts.length - 1]?.[0] ?? '')).toUpperCase();
}

export function App() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>('loading');
  const [phoneInput, setPhoneInput] = useState('');
  const [phone, setPhone] = useState('');
  const [profile, setProfile] = useState({ name: '', email: '' });
  const [session, setSession] = useState<Session | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [rejected, setRejected] = useState<RejectedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadId, setUploadId] = useState<string | null>(null);
  const [uploadCode, setUploadCode] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ code: string; count: number } | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [copied, setCopied] = useState(false);
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const uploadIdRef = useRef<string | null>(null);
  // Preview object URLs are capabilities tied to mounted tiles. Tracking them
  // explicitly prevents orphaned blob URLs when users remove photos quickly or
  // leave the success screen open for a long time.
  const itemsRef = useRef<Item[]>([]);
  const liveIdsRef = useRef<Set<string>>(new Set());
  const previewUrlsRef = useRef<Set<string>>(new Set());
  const previewByFileIdRef = useRef<Map<string, string>>(new Map());
  const previewGeneration = useRef(0);
  const uploadBusyRef = useRef(false);

  const loadConfig = async () => {
    try {
      setConfigError(null);
      const cfg = await request<PublicConfig>('/api/public-config');
      setConfig(cfg);
      if (cfg.paused) setStage('paused');
      else setStage((s) => (s === 'loading' || s === 'paused' ? 'phone' : s));
    } catch (err) {
      setConfigError((err as Error).message);
      setStage('loading');
    }
  };

  useEffect(() => {
    const last = localStorage.getItem('hh.lastPhone');
    if (last) setPhoneInput(formatPhone(last));
    void loadConfig();
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(
    () => () => {
      previewGeneration.current++;
      for (const url of previewUrlsRef.current) URL.revokeObjectURL(url);
      previewUrlsRef.current.clear();
      previewByFileIdRef.current.clear();
      liveIdsRef.current.clear();
    },
    [],
  );

  useEffect(() => {
    document.title = config ? `Gửi ảnh cho ${config.brand.full}` : 'Gửi ảnh cho tiệm';
  }, [config]);

  useEffect(() => {
    if (!config || stage === 'uploading' || stage === 'success') return;
    let busy = false;
    let alive = true;
    const t = window.setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        const cfg = await request<PublicConfig>('/api/public-config');
        if (!alive) return;
        setConfig(cfg);
        if (cfg.paused && stage !== 'paused') setStage('paused');
        if (!cfg.paused && stage === 'paused') setStage('phone');
      } catch {
        /* ignore */
      } finally {
        busy = false;
      }
    }, 45_000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [config, stage]);

  const submitPhone = async () => {
    setError(null);
    const check = normalizePhone(phoneInput);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setBusy(true);
    try {
      const res = await request<{ existing: boolean; name: string | null; token: string | null; maskedPhone: string }>('/api/identify', {
        method: 'POST',
        json: { phone: check.phone },
      });
      setPhone(check.phone);
      if (res.existing && res.token) {
        setSession({ token: res.token, name: res.name ?? 'bạn', maskedPhone: res.maskedPhone, phone: check.phone });
        setStage('welcome');
      } else {
        setStage('profile');
      }
    } catch (err) {
      const e = err as ApiError;
      if (e.status === 503) setStage('paused');
      else setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const submitProfile = async () => {
    setError(null);
    if (profile.name.trim().length < 2) {
      setError('Vui lòng nhập tên của bạn để tiệm biết ai gửi ảnh.');
      return;
    }
    setBusy(true);
    try {
      const res = await request<{ existing: boolean; name: string; token: string; maskedPhone: string }>('/api/register', {
        method: 'POST',
        json: { phone, name: profile.name.trim(), email: profile.email.trim() || undefined },
      });
      setSession({ token: res.token, name: res.name, maskedPhone: res.maskedPhone, phone });
      setStage('welcome');
    } catch (err) {
      const e = err as ApiError;
      if (e.status === 503) setStage('paused');
      else setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const totalBytes = useMemo(() => items.reduce((s, i) => s + i.file.size, 0), [items]);
  const sentBytes = useMemo(() => items.reduce((s, i) => s + i.uploaded, 0), [items]);
  const percent = totalBytes ? Math.min(100, Math.round((sentBytes / totalBytes) * 100)) : 0;
  const doneCount = items.filter((i) => i.status === 'done').length;
  const maxBytes = (config?.maxFileMb ?? 200) * 1024 * 1024;

  const clearItems = () => {
    previewGeneration.current++;
    for (const url of previewUrlsRef.current) URL.revokeObjectURL(url);
    previewUrlsRef.current.clear();
    previewByFileIdRef.current.clear();
    itemsRef.current = [];
    liveIdsRef.current.clear();
    setItems([]);
  };

  const addFiles = async (list: FileList | null) => {
    if (!list || !config) return;
    setError(null);
    const incoming = Array.from(list);
    const accepted: Item[] = [];
    const refused: RejectedFile[] = [];
    const existing = new Set(items.map((i) => `${i.file.name}:${i.file.size}:${i.file.lastModified}`));
    let remaining = Math.max(0, config.maxFiles - items.length);
    for (const file of incoming) {
      const ext = fileExtension(file.name);
      const byName = isAcceptedImageName(file.name);
      const byMime = !ext && isAcceptedMime(file.type);
      if (!byName && !byMime) {
        const label = ext ? `File .${ext}` : 'File này';
        refused.push({ name: file.name, reason: `${label} không được hỗ trợ. Chỉ nhận ${ACCEPTED_LABEL}.` });
        continue;
      }
      if (file.size <= 0) {
        refused.push({ name: file.name, reason: 'File rỗng (0 byte). Hãy chọn ảnh khác.' });
        continue;
      }
      if (file.size > maxBytes) {
        refused.push({ name: file.name, reason: `Vượt quá ${config.maxFileMb} MB. Hãy chọn ảnh nhỏ hơn.` });
        continue;
      }
      const key = `${file.name}:${file.size}:${file.lastModified}`;
      if (existing.has(key)) {
        refused.push({ name: file.name, reason: 'Ảnh này đã có trong danh sách.' });
        continue;
      }
      if (remaining <= 0) {
        refused.push({ name: file.name, reason: `Chỉ gửi tối đa ${config.maxFiles} ảnh mỗi lượt.` });
        continue;
      }
      remaining--;
      existing.add(key);
      accepted.push({ fileId: crypto.randomUUID(), file, preview: null, status: 'ready', uploaded: 0 });
    }
    setRejected((prev) => [...prev, ...refused].slice(0, 30));
    if (!accepted.length) {
      if (refused.length) setError(`${refused.length} file không được nhận. Xem lý do bên dưới.`);
      return;
    }
    for (const item of accepted) liveIdsRef.current.add(item.fileId);
    setItems((prev) => [...prev, ...accepted]);

    const generation = previewGeneration.current;
    for (const item of accepted) {
      const preview = await buildPreview(item.file, session?.token);
      if (!preview) continue;
      if (generation !== previewGeneration.current || !liveIdsRef.current.has(item.fileId)) {
        URL.revokeObjectURL(preview);
        continue;
      }
      previewUrlsRef.current.add(preview);
      previewByFileIdRef.current.set(item.fileId, preview);
      setItems((prev) => prev.map((x) => (x.fileId === item.fileId ? { ...x, preview } : x)));
    }
  };

  const removeItem = (id: string) => {
    const preview = previewByFileIdRef.current.get(id) ?? itemsRef.current.find((i) => i.fileId === id)?.preview;
    if (preview) {
      URL.revokeObjectURL(preview);
      previewUrlsRef.current.delete(preview);
      previewByFileIdRef.current.delete(id);
    }
    liveIdsRef.current.delete(id);
    setItems((prev) => prev.filter((i) => i.fileId !== id));
  };

  const removeRejected = (index: number) => {
    setRejected((prev) => prev.filter((_, i) => i !== index));
  };

  const removeFailedItems = () => {
    for (const item of itemsRef.current.filter((x) => x.status === 'rejected' || x.status === 'error')) {
      removeItem(item.fileId);
    }
    setUploadError(null);
    setError(null);
  };

  const startUpload = async (resume = false) => {
    if (!session || !config || items.length === 0 || uploadBusyRef.current) return;
    uploadBusyRef.current = true;
    setStage('uploading');
    setUploadError(null);
    setError(null);
    try {
      let state: UploadState;
      let id = uploadIdRef.current;
      if (!resume || !id) {
        id = crypto.randomUUID();
        uploadIdRef.current = id;
        setUploadId(id);
        state = await request<UploadState>('/api/uploads', {
          method: 'POST',
          headers: { 'x-session-token': session.token },
          json: {
            uploadId: id,
            files: items.map((i) => ({ fileId: i.fileId, name: i.file.name, size: i.file.size, type: i.file.type })),
          },
        });
      } else {
        state = await request<UploadState>(`/api/uploads/${id}`);
      }
      if (state.receiptCode) setUploadCode(state.receiptCode);
      const received = new Map(state.files.map((f) => [f.fileId, f.received]));
      const complete = new Set(state.files.filter((f) => f.status === 'complete').map((f) => f.fileId));
      setItems((prev) =>
        prev.map((i) => {
          const r = received.get(i.fileId) ?? i.uploaded;
          return {
            ...i,
            uploaded: complete.has(i.fileId) ? i.file.size : r,
            status: complete.has(i.fileId) ? 'done' : i.status === 'done' ? 'done' : 'ready',
          };
        }),
      );

      const queue = items.filter((i) => i.status !== 'done' && i.status !== 'rejected' && !complete.has(i.fileId));
      let cursor = 0;
      const errors: string[] = [];
      let refusedCount = 0;
      let successCount = 0;
      const chunkSize = Math.max(1, config.chunkMb) * 1024 * 1024;
      const worker = async () => {
        while (true) {
          const index = cursor++;
          if (index >= queue.length) return;
          const item = queue[index];
          try {
            let offset = received.get(item.fileId) ?? 0;
            setItems((prev) => prev.map((x) => (x.fileId === item.fileId ? { ...x, status: 'uploading', uploaded: offset, error: undefined } : x)));
            while (offset < item.file.size) {
              const chunk = item.file.slice(offset, Math.min(item.file.size, offset + chunkSize));
              const res = await request<{ received: number }>(`/api/uploads/${id}/files/${item.fileId}?offset=${offset}`, {
                method: 'PUT',
                headers: { 'content-type': 'application/octet-stream' },
                body: chunk,
              });
              offset = res.received;
              setItems((prev) => prev.map((x) => (x.fileId === item.fileId ? { ...x, uploaded: offset } : x)));
            }
            await request(`/api/uploads/${id}/files/${item.fileId}/complete`, { method: 'POST' });
            successCount++;
            setItems((prev) =>
              prev.map((x) => (x.fileId === item.fileId ? { ...x, status: 'done', uploaded: item.file.size } : x)),
            );
          } catch (err) {
            const e = err as ApiError;
            const rejectedType = e.status === 415 || e.status === 413 || e.code === 'unsupported_type';
            if (rejectedType) refusedCount++;
            errors.push(`${item.file.name}: ${e.message}`);
            setItems((prev) =>
              prev.map((x) => (x.fileId === item.fileId ? { ...x, status: rejectedType ? 'rejected' : 'error', error: e.message } : x)),
            );
            if (rejectedType) {
              setRejected((prev) => [...prev.filter((r) => r.name !== item.file.name), { name: item.file.name, reason: e.message }]);
            }
            if (e.status === 503) {
              setUploadError('Tiệm đang tạm dừng nhận ảnh. Vui lòng thử lại sau ít phút.');
              return;
            }
          }
        }
      };
      await Promise.all([worker(), worker()]);

      if (errors.length && !(refusedCount === errors.length && successCount > 0)) {
        setUploadError(
          refusedCount
            ? `${refusedCount} file bị từ chối. Bỏ file lỗi rồi bấm “Thử lại” — ảnh hợp lệ đã gửi sẽ được giữ nguyên.`
            : `${errors.length} ảnh chưa gửi xong. Bấm “Thử lại” để tiếp tục — ảnh đã gửi sẽ không bị gửi trùng.`,
        );
        return;
      }
      if (refusedCount) {
        setUploadError(`${refusedCount} file bị từ chối. ${successCount} ảnh hợp lệ đã được gửi.`);
      }
      const result = await request<{ receiptCode: string; photoCount: number }>(`/api/uploads/${id}/complete`, { method: 'POST' });
      setReceipt({ code: result.receiptCode, count: result.photoCount });
      localStorage.setItem('hh.lastPhone', session.phone);
      setStage('success');
      // The success screen only needs the receipt; release File objects and
      // decoded preview blobs immediately instead of keeping them in memory.
      clearItems();
    } catch (err) {
      const e = err as ApiError;
      if (e.status === 401) {
        clearItems();
        setSession(null);
        setStage('phone');
        setError('Phiên làm việc đã hết. Vui lòng nhập lại số điện thoại và chọn lại ảnh.');
        setUploadError(null);
      } else if (e.status === 503) {
        setUploadError('Tiệm đang tạm dừng nhận ảnh. Vui lòng thử lại sau.');
      } else {
        setUploadError(e.message);
      }
    } finally {
      uploadBusyRef.current = false;
    }
  };

  const resetForMore = () => {
    clearItems();
    setRejected([]);
    setReceipt(null);
    setUploadError(null);
    setUploadId(null);
    uploadIdRef.current = null;
    setStage('welcome');
    void loadConfig();
  };

  const finish = () => {
    clearItems();
    setRejected([]);
    setReceipt(null);
    setSession(null);
    setPhoneInput('');
    setPhone('');
    setProfile({ name: '', email: '' });
    setStage('phone');
    void loadConfig();
  };

  const step = stage === 'phone' || stage === 'profile' || stage === 'paused' || stage === 'loading' ? 0 : stage === 'welcome' ? 1 : stage === 'pick' ? 1 : stage === 'uploading' ? 2 : 3;

  return (
    <div className="cw">
      {!online && <div className="cw-offline">Mất kết nối mạng — kiểm tra Wi-Fi của bạn</div>}
      <header className="cw-header">
        {config ? <Wordmark name={config.brand.name} size={25} /> : <div style={{ width: 90 }} />}
        <span className="cw-secure">
          <ShieldCheck /> {config?.httpsSecure ? 'Kết nối an toàn' : 'Mạng nội bộ'}
        </span>
      </header>

      <main className="cw-main">
        {config && stage !== 'success' && (
          <div className="cw-steps">
            <span className={step >= 0 ? (step > 0 ? 'done' : 'on') : ''}>
              <i>{step > 0 ? <Check size={8} /> : 1}</i> SĐT
            </span>
            <span className="line" />
            <span className={step >= 1 ? (step > 1 ? 'done' : 'on') : ''}>
              <i>{step > 1 ? <Check size={8} /> : 2}</i> Ảnh
            </span>
            <span className="line" />
            <span className={step >= 2 ? 'on' : ''}>
              <i>{step > 2 ? <Check size={8} /> : 3}</i> Hoàn tất
            </span>
          </div>
        )}

        {stage === 'loading' && !configError && (
          <div className="cw-center">
            <div className="cw-spinner" />
            Đang kết nối đến tiệm…
          </div>
        )}

        {configError && (
          <div className="cw-card" style={{ textAlign: 'center', marginTop: 40 }}>
            <div className="cw-paused" style={{ padding: 10 }}>
              <div className="icon">
                <WifiOff />
              </div>
              <h1 className="cw-title" style={{ fontSize: 26 }}>
                Không kết nối được
              </h1>
              <p className="cw-sub">Hãy kiểm tra Wi-Fi của tiệm rồi thử lại.</p>
              <button className="cw-btn gold" style={{ marginTop: 18 }} onClick={() => void loadConfig()}>
                Thử lại
              </button>
            </div>
          </div>
        )}

        {config && stage === 'paused' && (
          <div className="cw-paused">
            <div className="icon">
              <Clock3 />
            </div>
            <div className="cw-kicker" style={{ justifyContent: 'center' }}>
              Tạm nghỉ một chút
            </div>
            <h1 className="cw-title" style={{ fontSize: 34 }}>
              Tiệm đang tạm dừng nhận ảnh
            </h1>
            <p className="cw-sub">Vui lòng quay lại sau ít phút, hoặc nhờ nhân viên của tiệm hỗ trợ.</p>
            <button className="cw-btn" style={{ marginTop: 22 }} onClick={() => void loadConfig()}>
              Thử lại
            </button>
          </div>
        )}

        {config && stage === 'phone' && (
          <div className="cw-hero">
            <div className="cw-kicker">Gửi ảnh nhanh</div>
            <h1 className="cw-title">
              Ảnh của bạn,
              <br />
              <span>gửi trong 1 phút.</span>
            </h1>
            <p className="cw-sub">
              Nhập số điện thoại để tiệm nhận ra bạn. Không cần tạo tài khoản, không cần cài ứng dụng.
            </p>

            <div className="cw-card">
              <label className="cw-label" htmlFor="phone">
                Số điện thoại của bạn
              </label>
              <input
                id="phone"
                className="cw-input"
                inputMode="tel"
                autoComplete="tel"
                placeholder="0901 234 567"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void submitPhone()}
              />
              {error && (
                <div className="cw-error">
                  <AlertTriangle /> {error}
                </div>
              )}
              <div className="cw-actions">
                <button className="cw-btn" onClick={() => void submitPhone()} disabled={busy || !phoneInput.trim()}>
                  {busy ? <span className="cw-spinner" style={{ width: 20, height: 20, borderTopColor: '#fff' }} /> : <Phone size={18} />}
                  Tiếp tục
                </button>
              </div>
              <div className="cw-trust">
                <Lock />
                <span>
                  Số điện thoại chỉ dùng để tiệm nhận diện hồ sơ và liên hệ về đơn ảnh. Không dùng để đăng nhập, không hiển thị cho khách khác.
                </span>
              </div>
            </div>
            <div className="cw-footer" style={{ padding: '20px 0 0' }}>
              Ảnh được lưu trên máy của tiệm · Không tải lên Internet
            </div>
          </div>
        )}

        {config && stage === 'profile' && (
          <div className="cw-hero">
            <div className="cw-kicker">Lần đầu gặp</div>
            <h1 className="cw-title">
              Rất vui được
              <br />
              <span>gặp bạn.</span>
            </h1>
            <p className="cw-sub">
              Tiệm chưa có hồ sơ cho số <b>{formatPhone(phone)}</b>. Cho tiệm biết tên của bạn nhé.
            </p>
            <div className="cw-card">
              <label className="cw-label" htmlFor="name">
                Tên của bạn <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <input
                id="name"
                className="cw-input text"
                autoComplete="name"
                placeholder="Ví dụ: Nguyễn Văn An"
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                autoFocus
              />
              <label className="cw-label" htmlFor="email" style={{ marginTop: 16 }}>
                Email <span style={{ color: 'var(--muted-2)', fontWeight: 400 }}>(không bắt buộc)</span>
              </label>
              <input
                id="email"
                className="cw-input text"
                inputMode="email"
                autoComplete="email"
                placeholder="ban@email.com"
                value={profile.email}
                onChange={(e) => setProfile({ ...profile, email: e.target.value })}
              />
              {error && (
                <div className="cw-error">
                  <AlertTriangle /> {error}
                </div>
              )}
              <div className="cw-actions">
                <button className="cw-btn" onClick={() => void submitProfile()} disabled={busy}>
                  {busy ? <span className="cw-spinner" style={{ width: 20, height: 20, borderTopColor: '#fff' }} /> : <ArrowRight size={18} />}
                  Bắt đầu gửi ảnh
                </button>
                <button className="cw-btn text" onClick={() => { setStage('phone'); setError(null); }}>
                  Quay lại nhập số điện thoại
                </button>
              </div>
            </div>
          </div>
        )}

        {config && stage === 'welcome' && session && (
          <div className="cw-hero cw-welcome">
            <div className="cw-avatar">{initials(session.name === 'Khách' ? 'Khách' : session.name)}</div>
            <div className="cw-kicker" style={{ justifyContent: 'center' }}>
              {session.name === 'Khách' ? 'Chào bạn' : 'Chào mừng trở lại'}
            </div>
            <h1 className="cw-title">
              {session.name === 'Khách' ? 'Chào bạn!' : `Chào ${session.name}!`}
            </h1>
            <p className="cw-sub">Tiệm đã sẵn sàng nhận ảnh của bạn. Chỉ mất một chút để chọn ảnh và gửi.</p>
            <div className="cw-phone-chip">
              <Phone /> {formatPhone(phone) || session.maskedPhone}
            </div>
            <div className="cw-card" style={{ textAlign: 'left' }}>
              <div className="cw-info-row">
                <Images /> <span>Số ảnh tối đa</span> <b>{config.maxFiles} ảnh / lượt</b>
              </div>
              <div className="cw-info-row">
                <ImageIcon /> <span>Dung lượng mỗi ảnh</span> <b>tối đa {config.maxFileMb} MB</b>
              </div>
              <div className="cw-info-row">
                <ShieldCheck /> <span>Chất lượng ảnh</span> <b>giữ nguyên bản gốc</b>
              </div>
              <div className="cw-actions">
                <button className="cw-btn gold" onClick={() => setStage('pick')}>
                  <Plus size={18} /> Chọn ảnh để gửi
                </button>
              </div>
            </div>
            <button
              className="cw-change"
              onClick={() => {
                setSession(null);
                setStage('phone');
              }}
            >
              Không phải bạn? Đổi số điện thoại
            </button>
          </div>
        )}

        {config && stage === 'pick' && session && (
          <div className="cw-hero">
            <div className="cw-kicker">Bước 2 · Chọn ảnh</div>
            <h1 className="cw-title" style={{ fontSize: 'clamp(28px, 8vw, 38px)' }}>
              Chọn ảnh bạn muốn gửi
            </h1>
            <p className="cw-sub">Có thể chọn nhiều ảnh cùng lúc. Ảnh chọn nhầm có thể bỏ ra trước khi gửi.</p>

            <div className="cw-card" style={{ padding: 16 }}>
              {items.length === 0 ? (
                <div className="cw-drop">
                  <div className="icon">
                    <UploadCloud />
                  </div>
                  <b>Thêm ảnh từ điện thoại</b>
                  <span>JPG, PNG, HEIC (iPhone)… ảnh gốc được giữ nguyên chất lượng.</span>
                  <button className="cw-btn" onClick={() => galleryRef.current?.click()}>
                    <Images size={18} /> Chọn ảnh
                  </button>
                  <button className="cw-btn ghost sm" style={{ marginTop: 8 }} onClick={() => cameraRef.current?.click()}>
                    <Camera size={17} /> Chụp ảnh mới
                  </button>
                  <small>
                    Tối đa {config.maxFiles} ảnh · {config.maxFileMb} MB mỗi ảnh
                  </small>
                </div>
              ) : (
                <>
                  <div className="cw-grid">
                    {items.map((item) => (
                      <div className="cw-item" key={item.fileId}>
                        {item.preview ? (
                          <img src={item.preview} alt={item.file.name} />
                        ) : (
                          <div className="ph">
                            <ImageIcon />
                            <span>{item.file.name}</span>
                          </div>
                        )}
                        {/\.(heic|heif)$/i.test(item.file.name) && (
                          <span className={`cw-badge ${item.status === 'error' ? 'error' : item.status === 'done' ? 'done' : ''}`}>
                            HEIC
                          </span>
                        )}
                        <button className="cw-remove" onClick={() => removeItem(item.fileId)} aria-label="Bỏ ảnh">
                          <X />
                        </button>
                      </div>
                    ))}
                    {items.length < config.maxFiles && (
                      <button
                        className="cw-item"
                        style={{ display: 'grid', placeItems: 'center', background: '#fffdf8', borderStyle: 'dashed' }}
                        onClick={() => galleryRef.current?.click()}
                      >
                        <Plus size={22} style={{ color: 'var(--muted)' }} />
                      </button>
                    )}
                  </div>
                  <div className="cw-summary">
                    <span>
                      Đã chọn <b>{items.length}</b> ảnh · <b>{formatBytes(totalBytes)}</b>
                    </span>
                    <button className="cw-btn text" style={{ width: 'auto', height: 32 }} onClick={() => cameraRef.current?.click()}>
                      <Camera size={14} /> Chụp thêm
                    </button>
                  </div>
                </>
              )}
              {error && (
                <div className="cw-error">
                  <AlertTriangle /> {error}
                </div>
              )}
              {rejected.length > 0 && (
                <div className="cw-reject">
                  <div className="cw-reject-head">
                    <b>{rejected.length} file không được nhận</b>
                    <button className="cw-btn text" onClick={() => setRejected([])}>Bỏ danh sách lỗi</button>
                  </div>
                  {rejected.slice(0, 6).map((item, index) => (
                    <div className="cw-reject-row" key={`${item.name}-${index}`}>
                      <span className="cw-reject-name">{item.name}</span>
                      <span>{item.reason}</span>
                      <button className="cw-remove small" onClick={() => removeRejected(index)} aria-label="Bỏ lỗi">
                        <X />
                      </button>
                    </div>
                  ))}
                  {rejected.length > 6 && <small>… và {rejected.length - 6} file khác</small>}
                  <small>Chỉ nhận {ACCEPTED_LABEL}. Ảnh hợp lệ trong cùng lượt vẫn được giữ.</small>
                </div>
              )}
            </div>

            <div className="cw-note">
              <Info />
              <span>Ảnh chỉ được gửi khi bạn bấm nút bên dưới. Tiệm không xem được ảnh nào trước đó.</span>
            </div>

            <div className="cw-sticky">
              <button className="cw-btn" disabled={!items.length} onClick={() => void startUpload(false)}>
                <UploadCloud size={18} /> Gửi {items.length > 0 ? `${items.length} ảnh` : 'ảnh'}
              </button>
            </div>
          </div>
        )}

        {config && stage === 'uploading' && (
          <div className="cw-hero">
            <div className="cw-kicker">Bước 3 · Đang gửi</div>
            <h1 className="cw-title" style={{ fontSize: 'clamp(28px, 8vw, 38px)' }}>
              {uploadError ? 'Gần xong rồi!' : 'Đang gửi ảnh…'}
            </h1>
            <p className="cw-sub">Giữ trang này mở cho đến khi hoàn tất. Không cần bấm gì thêm.</p>

            <div className="cw-progress-ring">
              <svg viewBox="0 0 156 156">
                <circle cx="78" cy="78" r="68" fill="none" stroke="#e9e2d3" strokeWidth="9" />
                <circle
                  cx="78"
                  cy="78"
                  r="68"
                  fill="none"
                  stroke="var(--gold-deep)"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 68}
                  strokeDashoffset={2 * Math.PI * 68 * (1 - percent / 100)}
                  style={{ transition: 'stroke-dashoffset 250ms ease' }}
                />
              </svg>
              <div>
                <div className="pct">
                  {percent}
                  <small>%</small>
                </div>
                <div className="label">
                  {doneCount}/{items.length} ảnh
                </div>
              </div>
            </div>

            <div className="cw-card" style={{ marginTop: 0 }}>
              <div className="cw-info-row">
                <Images /> <span>Đã gửi</span>
                <b>
                  {formatBytes(sentBytes)} / {formatBytes(totalBytes)}
                </b>
              </div>
              <div className="cw-info-row">
                <Info /> <span>Mã lượt gửi</span>
                <b>{uploadCode ?? 'Đang tạo…'}</b>
              </div>
            </div>

            <div className="cw-upload-list" style={{ marginTop: 14 }}>
              {items.map((item) => {
                const p = item.file.size ? (item.uploaded / item.file.size) * 100 : 0;
                return (
                  <div className={`cw-urow ${item.status === 'done' ? 'done' : ''}`} key={item.fileId}>
                    <span className="name">
                      {item.file.name}
                      {item.error && <small className="cw-uerr">{item.error}</small>}
                    </span>
                    <span className="bar">
                      <i style={{ width: `${item.status === 'done' ? 100 : p}%` }} />
                    </span>
                    <span className={`state ${item.status}`}>
                      {item.status === 'done' ? 'Xong' : item.status === 'error' ? 'Lỗi' : item.status === 'uploading' ? `${Math.round(p)}%` : 'Chờ'}
                    </span>
                  </div>
                );
              })}
            </div>

            {uploadError && (
              <div className="cw-card" style={{ borderColor: '#f2cfc7', background: '#fffaf8' }}>
                <div className="cw-error" style={{ marginTop: 0 }}>
                  <AlertTriangle /> {uploadError}
                </div>
                <div className="cw-actions">
                  <button className="cw-btn" onClick={() => void startUpload(true)}>
                    <UploadCloud size={18} /> Thử lại
                  </button>
                  <button className="cw-btn ghost" onClick={() => setStage('pick')}>
                    Quay lại chọn ảnh
                  </button>
                  {items.some((i) => i.status === 'rejected' || i.status === 'error') && (
                    <button className="cw-btn text" onClick={removeFailedItems}>
                      Bỏ {items.filter((i) => i.status === 'rejected' || i.status === 'error').length} file lỗi
                    </button>
                  )}
                </div>
                <div className="cw-hint" style={{ textAlign: 'center' }}>
                  Ảnh đã gửi xong sẽ được giữ nguyên, không gửi lại từ đầu.
                </div>
              </div>
            )}
          </div>
        )}

        {config && stage === 'success' && receipt && (
          <div className="cw-success">
            <div className="cw-check">
              <CheckCircle2 />
            </div>
            <div className="cw-kicker" style={{ justifyContent: 'center' }}>
              Hoàn tất
            </div>
            <h1 className="cw-title" style={{ fontSize: 'clamp(30px, 8vw, 40px)' }}>
              Đã gửi thành công!
            </h1>
            <p className="cw-sub">Tiệm đã nhận được {receipt.count} ảnh của bạn và sẽ liên hệ khi ảnh sẵn sàng.</p>

            <div className="cw-receipt">
              <small>Mã lượt gửi của bạn</small>
              <b>{receipt.code}</b>
              <span>Đọc mã này cho nhân viên nếu cần kiểm tra</span>
            </div>

            <div className="cw-card" style={{ marginTop: 0, textAlign: 'left' }}>
              <div className="cw-info-row">
                <Images /> <span>Số ảnh đã gửi</span> <b>{receipt.count} ảnh</b>
              </div>
              <div className="cw-info-row">
                <Phone /> <span>Số điện thoại</span> <b>{formatPhone(phone)}</b>
              </div>
              <div className="cw-info-row">
                <Clock3 /> <span>Thời gian</span> <b>{new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</b>
              </div>
            </div>

            {rejected.length > 0 && (
              <div className="cw-reject" style={{ textAlign: 'left' }}>
                <div className="cw-reject-head"><b>{rejected.length} file đã bị từ chối</b></div>
                {rejected.slice(0, 5).map((item, index) => (
                  <div className="cw-reject-row" key={`${item.name}-${index}`}>
                    <span className="cw-reject-name">{item.name}</span>
                    <span>{item.reason}</span>
                  </div>
                ))}
                <small>{receipt.count} ảnh hợp lệ đã được gửi và lưu.</small>
              </div>
            )}

            <div className="cw-actions">
              <button
                className="cw-btn"
                onClick={() => {
                  void navigator.clipboard.writeText(receipt.code).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  });
                }}
              >
                {copied ? <Check size={18} /> : <Copy size={18} />} {copied ? 'Đã sao chép mã' : 'Sao chép mã lượt gửi'}
              </button>
              <button className="cw-btn ghost" onClick={resetForMore}>
                <Plus size={18} /> Gửi thêm ảnh
              </button>
              <button className="cw-btn text" onClick={finish}>
                Hoàn tất và đóng
              </button>
            </div>

            <div className="cw-footnote" style={{ marginTop: 20, fontSize: 11, color: 'var(--muted)' }}>
              Cảm ơn bạn đã tin tưởng {config.brand.full}.
            </div>
          </div>
        )}
      </main>

      {config && stage !== 'success' && (
        <footer className="cw-footer">
          {config.brand.full} · Nhận ảnh trong mạng nội bộ
          <br />
          Ảnh của bạn được giữ riêng tư trên máy của tiệm.
        </footer>
      )}

      <input
        ref={galleryRef}
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        multiple
        hidden
        onChange={(e) => {
          void addFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        capture="environment"
        hidden
        onChange={(e) => {
          void addFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}

async function buildPreview(file: File, token?: string): Promise<string | null> {
  const isHeic = /\.(heic|heif)$/i.test(file.name) || /heic|heif/i.test(file.type);
  try {
    if (isHeic) {
      // HEIC is decoded by the local server (libheif WASM) so every browser can
      // preview it without shipping a large decoder to the phone.
      if (file.size > 48 * 1024 * 1024) return null;
      const res = await fetch('/api/preview/heic', {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream', 'x-session-token': token ?? '' },
        body: file,
      });
      if (!res.ok) return null;
      return URL.createObjectURL(await res.blob());
    }
    // Downscale immediately instead of keeping the original decoded bitmap in
    // the browser image cache. A phone can select dozens of 48MP photos.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    try {
      const max = 720;
      const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) return URL.createObjectURL(file);
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((value) => resolve(value), 'image/webp', 0.82),
      );
      return blob ? URL.createObjectURL(blob) : URL.createObjectURL(file);
    } finally {
      bitmap.close();
    }
  } catch {
    return URL.createObjectURL(file);
  }
}
