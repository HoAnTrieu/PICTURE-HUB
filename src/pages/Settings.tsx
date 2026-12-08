import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Bell,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  ExternalLink,
  FileText,
  FolderOpen,
  HardDrive,
  Info,
  KeyRound,
  Loader2,
  Monitor,
  Palette,
  Play,
  Power,
  QrCode,
  RefreshCw,
  Save,
  ScrollText,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
  Wifi,
} from 'lucide-react';
import type { AppSettings, BackupEntry, DiagnosticInfo, HttpsStatus } from '../../electron/shared/types';
import { useApp, playNotificationSound } from '../lib/state';
import { validateBrandName, BRAND_MAX_LENGTH } from '../../electron/shared/brand';
import { Wordmark } from '../components/Wordmark';
import { ConfirmDialog, Segmented, Spinner, Switch } from '../components/ui';
import { fmtBytes, fmtDateTime, fmtNumber, timeAgo } from '../lib/format';

type SectionKey =
  | 'brand'
  | 'appearance'
  | 'storage'
  | 'upload'
  | 'notifications'
  | 'network'
  | 'https'
  | 'sync'
  | 'backup'
  | 'retention'
  | 'startup'
  | 'logs'
  | 'about';

const SECTIONS: { key: SectionKey; label: string; icon: React.ReactNode }[] = [
  { key: 'brand', label: 'Thương hiệu', icon: <Palette /> },
  { key: 'appearance', label: 'Giao diện', icon: <Monitor /> },
  { key: 'storage', label: 'Lưu trữ ảnh', icon: <HardDrive /> },
  { key: 'upload', label: 'Giới hạn gửi ảnh', icon: <Upload /> },
  { key: 'notifications', label: 'Thông báo & âm thanh', icon: <Bell /> },
  { key: 'network', label: 'Mạng & Customer Web', icon: <Wifi /> },
  { key: 'https', label: 'HTTPS / TLS', icon: <Shield /> },
  { key: 'sync', label: 'Đồng bộ thư viện', icon: <RefreshCw /> },
  { key: 'backup', label: 'Sao lưu & khôi phục', icon: <Archive /> },
  { key: 'retention', label: 'Lưu giữ dữ liệu', icon: <Trash2 /> },
  { key: 'startup', label: 'Khởi động & Tray', icon: <Power /> },
  { key: 'logs', label: 'Nhật ký & chẩn đoán', icon: <ScrollText /> },
  { key: 'about', label: 'Giới thiệu', icon: <Info /> },
];

export function SettingsPage() {
  const { settings, applySettings, toast, stats, brand, reloadBootstrap, boot, navigate } = useApp();
  const [section, setSection] = useState<SectionKey>('brand');
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [brandName, setBrandName] = useState(settings.brand.name);
  const [saving, setSaving] = useState<string | null>(null);
  const [httpsStatus, setHttpsStatus] = useState<HttpsStatus | null>(null);
  const [httpsBusy, setHttpsBusy] = useState(false);
  const [duckToken, setDuckToken] = useState('');
  const [tokenBusy, setTokenBusy] = useState(false);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [restoreTarget, setRestoreTarget] = useState<BackupEntry | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticInfo | null>(null);
  const [logs, setLogs] = useState<{ at: string; level: string; scope: string; message: string }[]>([]);
  const [networkUrls, setNetworkUrls] = useState<string[]>(stats.network.accessUrls);
  const pollRef = useRef<number | null>(null);

  const settingsRef = useRef(settings);
  useEffect(() => {
    const previous = settingsRef.current;
    setDraft((current) => {
      let changed = false;
      const next = { ...current };
      (Object.keys(settings) as (keyof AppSettings)[]).forEach((key) => {
        // Keep unsaved edits in a section, but accept background updates
        // (sync lastRunAt, certificate timestamps, etc.) in untouched ones.
        if (JSON.stringify(current[key]) === JSON.stringify(previous[key])) {
          if (JSON.stringify(next[key]) !== JSON.stringify(settings[key])) {
            (next as Record<string, unknown>)[key] = settings[key];
            changed = true;
          }
        }
      });
      return changed ? next : current;
    });
    setBrandName((name) => (name === previous.brand.name ? settings.brand.name : name));
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    void window.hh.https.status().then(setHttpsStatus).catch(() => undefined);
    void window.hh.network.info().then((n) => setNetworkUrls(n.accessUrls)).catch(() => undefined);
  }, []);

  const refreshHttps = async () => {
    try {
      const s = await window.hh.https.status();
      setHttpsStatus(s);
      return s;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    if (!httpsStatus?.issuing && !httpsStatus?.pendingManual) {
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = null;
      return;
    }
    pollRef.current = window.setInterval(() => void refreshHttps(), 2500);
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = null;
    };
  }, [httpsStatus?.issuing, httpsStatus?.pendingManual]);

  useEffect(() => {
    if (section === 'backup') {
      void window.hh.backup.list().then(setBackups).catch((err) => toast('error', (err as Error).message));
    }
    if (section === 'logs') {
      void window.hh.app.logs(200).then(setLogs).catch((err) => toast('error', (err as Error).message));
      void window.hh.app.diagnostics().then(setDiagnostics).catch((err) => toast('error', (err as Error).message));
    }
  }, [section, toast]);

  useEffect(() => {
    setNetworkUrls(stats.network.accessUrls);
  }, [stats.network.accessUrls.join('|')]);

  const dirty = (key: keyof AppSettings) => JSON.stringify(draft[key]) !== JSON.stringify(settings[key]);
  const patch = <K extends keyof AppSettings>(key: K, value: Partial<AppSettings[K]>) =>
    setDraft((d) => ({ ...d, [key]: { ...(d[key] as object), ...value } }));

  const saveSection = async (key: keyof AppSettings, silent = false) => {
    setSaving(key);
    try {
      const next = await window.hh.settings.update({ [key]: draft[key] } as never);
      applySettings(next);
      setDraft((current) => ({ ...current, [key]: next[key] }));
      if (!silent) toast('success', 'Đã lưu cài đặt.');
      return true;
    } catch (err) {
      toast('error', (err as Error).message);
      return false;
    } finally {
      setSaving(null);
    }
  };

  const saveBrand = async () => {
    const check = validateBrandName(brandName);
    if (!check.ok) {
      toast('error', check.error ?? 'Tên thương hiệu không hợp lệ.');
      return;
    }
    setSaving('brand');
    try {
      const res = await window.hh.settings.updateBrand(check.value);
      applySettings(res.settings);
      setBrandName(res.settings.brand.name);
      toast('success', `Đã đổi thương hiệu thành “${res.brand.full}”.`);
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setSaving(null);
    }
  };

  const restoreBrand = async () => {
    setSaving('brand');
    try {
      const res = await window.hh.settings.restoreBrand();
      applySettings(res.settings);
      setBrandName(res.settings.brand.name);
      toast('success', 'Đã khôi phục thương hiệu mặc định.');
    } finally {
      setSaving(null);
    }
  };

  const issueCertificate = async (manual: boolean) => {
    setHttpsBusy(true);
    try {
      if (dirty('https')) {
        const ok = await saveSection('https', true);
        if (!ok) return;
        await new Promise((r) => setTimeout(r, 250));
      }
      if (manual) {
        const s = await window.hh.https.issue(true);
        setHttpsStatus(s);
        toast('info', 'Đã tạo yêu cầu. Hãy thêm bản ghi TXT bên dưới rồi bấm Xác minh.');
      } else {
        const s = await window.hh.https.issue(false);
        setHttpsStatus(s);
        toast('success', 'Đã cấp chứng chỉ HTTPS hợp lệ.');
        await reloadBootstrap();
      }
    } catch (err) {
      toast('error', (err as Error).message, 'Không cấp được chứng chỉ');
      void refreshHttps();
    } finally {
      setHttpsBusy(false);
    }
  };

  const saveDuckToken = async (clear = false) => {
    setTokenBusy(true);
    try {
      const s = await window.hh.https.setDuckdnsToken(clear ? null : duckToken.trim());
      setHttpsStatus(s);
      setDuckToken('');
      toast('success', clear ? 'Đã xoá token DuckDNS.' : 'Đã lưu token DuckDNS (mã hóa bằng Windows).');
    } catch (err) {
      toast('error', (err as Error).message, 'Không lưu được token');
    } finally {
      setTokenBusy(false);
    }
  };

  const label = SECTIONS.find((s) => s.key === section)?.label ?? '';

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Cài đặt</h2>
          <p>{label} · Thay đổi được lưu trên máy này và không ảnh hưởng dữ liệu ảnh.</p>
        </div>
      </div>

      <div className="settings-layout">
        <nav className="settings-nav">
          {SECTIONS.map((s) => (
            <button key={s.key} className={section === s.key ? 'active' : ''} onClick={() => setSection(s.key)}>
              {s.icon}
              {s.label}
            </button>
          ))}
        </nav>

        <div className="settings-section">
          {section === 'brand' && (
            <>
              <div className="setting-block">
                <div className="setting-block-head">
                  <div>
                    <h3>Thương hiệu của tiệm</h3>
                    <p>
                      Phần tên có thể đổi. Chữ <b>HUB</b> màu vàng là cố định, giúp nhận diện thương hiệu.
                    </p>
                  </div>
                  <button className="btn btn-sm" onClick={() => void restoreBrand()} disabled={saving === 'brand'}>
                    Khôi phục mặc định
                  </button>
                </div>
                <div className="setting-block-body">
                  <div className="form-grid">
                    <div className="field">
                      <label>
                        Tên thương hiệu
                        <span className="notice">
                          {Array.from(brandName).length}/{BRAND_MAX_LENGTH}
                        </span>
                      </label>
                      <input
                        className={`input ${!validateBrandName(brandName).ok ? 'invalid' : ''}`}
                        value={brandName}
                        maxLength={40}
                        placeholder={brand.defaultName}
                        onChange={(e) => setBrandName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && void saveBrand()}
                      />
                      <div className="row" style={{ gap: 8, marginTop: 2, minWidth: 0 }}>
                        <span className="notice" style={{ flex: '0 0 auto' }}>
                          Xem trước:
                        </span>
                        <Wordmark
                          name={validateBrandName(brandName).ok ? validateBrandName(brandName).value : brand.defaultName}
                          size={22}
                        />
                      </div>
                      {!validateBrandName(brandName).ok && <span className="error">{validateBrandName(brandName).error}</span>}
                      <span className="hint">
                        Hỗ trợ tiếng Việt có dấu. Không dùng tên thương hiệu làm đường dẫn hay mã định danh — đổi tên không ảnh hưởng ảnh, database hay địa chỉ truy cập.
                      </span>
                    </div>
                    <div className="field">
                      <label>Định dạng cho phép</label>
                      <div className="info-box" style={{ height: '100%' }}>
                        Chữ cái (kể cả tiếng Việt), số, khoảng trắng và các ký tự <span className="mono">. ' - &amp;</span>. Tên rỗng sẽ tự quay về “{brand.defaultName}”.
                      </div>
                    </div>
                  </div>
                </div>
                <div className="setting-block-foot">
                  <span className="notice" style={{ marginRight: 'auto' }}>
                    Tên mới áp dụng ngay trên desktop, Customer Web, splash và bảng QR.
                  </span>
                  <button className="btn btn-primary" onClick={() => void saveBrand()} disabled={saving === 'brand'}>
                    {saving === 'brand' ? <Spinner /> : <Save size={15} />} Lưu thương hiệu
                  </button>
                </div>
              </div>

              <div className="setting-block">
                <div className="setting-block-head">
                  <div>
                    <h3>Xem trước trực tiếp</h3>
                    <p>Đúng như khách và nhân viên sẽ thấy</p>
                  </div>
                </div>
                <div className="setting-block-body">
                  <div className="brand-preview">
                    <div className="preview-pane">
                      <div className="mock-desktop">
                        <span className="preview-label">Desktop</span>
                        <div className="md-top">
                          <Wordmark name={validateBrandName(brandName).ok ? validateBrandName(brandName).value : brand.defaultName} size={24} onDark />
                          <span className="pill" style={{ height: 18, background: 'rgba(255,255,255,.1)', color: '#fff' }}>
                            Đang nhận ảnh
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                          <div style={{ width: 46, height: 52, borderRadius: 8, background: 'rgba(255,255,255,.05)' }} />
                          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div className="md-pill gold" style={{ flex: '0 0 5px' }} />
                            <div className="md-pill" style={{ flex: '0 0 5px' }} />
                            <div className="md-pill" style={{ flex: '0 0 5px', width: '60%' }} />
                            <div style={{ flex: 1 }} />
                            <div style={{ display: 'flex', gap: 6 }}>
                              <div className="md-pill" style={{ flex: '0 0 40px', height: 18, background: 'rgba(245,194,66,.2)' }} />
                              <div className="md-pill" style={{ flex: '0 0 40px', height: 18 }} />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="preview-pane">
                      <div className="mock-phone">
                        <span className="preview-label" style={{ color: 'rgba(0,0,0,.45)', background: 'rgba(255,255,255,.6)' }}>
                          Customer Web
                        </span>
                        <div className="phone">
                          <Wordmark name={validateBrandName(brandName).ok ? validateBrandName(brandName).value : brand.defaultName} size={13} />
                          <div className="bar gold" style={{ width: '55%' }} />
                          <div className="bar" />
                          <div className="bar" style={{ width: '80%' }} />
                          <div className="qp" />
                          <div className="bar" style={{ width: '60%', marginTop: 'auto' }} />
                        </div>
                      </div>
                    </div>
                    <div className="preview-pane">
                      <span className="preview-label" style={{ color: 'rgba(0,0,0,.4)', background: 'rgba(255,255,255,.6)' }}>
                        Bảng QR
                      </span>
                      <div className="mock-poster">
                        <div className="mp-head">
                          <Wordmark name={validateBrandName(brandName).ok ? validateBrandName(brandName).value : brand.defaultName} size={17} />
                          <span style={{ fontSize: 7, letterSpacing: 1, color: 'rgba(0,0,0,.4)' }}>PHOTO STUDIO</span>
                        </div>
                        <div className="mp-title">Gửi ảnh cho tiệm</div>
                        <div className="mp-cards">
                          <div className="mp-card"><div className="mp-qr" /></div>
                          <div className="mp-card gold"><div className="mp-qr" /></div>
                        </div>
                      </div>
                    </div>
                    <div className="preview-note">
                      Trên nền tối, phần tên tự chuyển sang trắng để đảm bảo tương phản. Tên dài sẽ tự thu nhỏ để không vỡ bố cục.
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {section === 'appearance' && (
            <div className="setting-block">
              <div className="setting-block-head">
                <div>
                  <h3>Giao diện</h3>
                  <p>Chế độ hiển thị của Admin Desktop và bảng QR</p>
                </div>
              </div>
              <div className="setting-block-body">
                <div className="setting-row">
                  <div className="sr-text">
                    <b>Chế độ màu</b>
                    <span>Chọn sáng, tối hoặc theo Windows.</span>
                  </div>
                  <Segmented
                    value={draft.appearance.theme}
                    onChange={(v) => {
                      patch('appearance', { theme: v });
                      void window.hh.settings.update({ appearance: { theme: v } }).then(applySettings);
                    }}
                    options={[
                      { value: 'light', label: 'Sáng' },
                      { value: 'dark', label: 'Tối' },
                      { value: 'system', label: 'Theo Windows' },
                    ]}
                  />
                </div>
                <div className="setting-row">
                  <div className="sr-text">
                    <b>Thu nhỏ giao diện</b>
                    <span>Phù hợp khi dùng màn hình nhỏ hoặc độ phân giải cao.</span>
                  </div>
                  <select
                    className="select"
                    style={{ width: 150 }}
                    defaultValue="1"
                    onChange={(e) => void window.hh.system.setZoom(Number(e.target.value))}
                  >
                    <option value="0.9">90%</option>
                    <option value="1">100%</option>
                    <option value="1.1">110%</option>
                    <option value="1.2">120%</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {section === 'storage' && (
            <>
              <div className="setting-block">
                <div className="setting-block-head">
                  <div>
                    <h3>Thư mục lưu ảnh</h3>
                    <p>Ảnh gốc được lưu thành file thường, mở được bằng Windows Explorer.</p>
                  </div>
                </div>
                <div className="setting-block-body">
                  <div className="field">
                    <label>Đường dẫn hiện tại</label>
                    <div className="row">
                      <input className="input mono" value={draft.storage.root} readOnly />
                      <button
                        className="btn"
                        onClick={async () => {
                          const path = await window.hh.settings.chooseStorage();
                          if (path) {
                            setDraft((d) => ({ ...d, storage: { root: path } }));
                            toast('success', 'Đã đổi thư mục lưu ảnh.');
                            await reloadBootstrap();
                          }
                        }}
                      >
                        <FolderOpen size={15} /> Chọn…
                      </button>
                      <button className="btn" onClick={() => void window.hh.system.openPath(draft.storage.root)} title="Mở bằng Explorer">
                        <ExternalLink size={15} />
                      </button>
                    </div>
                    <span className="hint">
                      Đổi thư mục không tự di chuyển ảnh cũ. Hãy sao chép thư mục cũ sang vị trí mới nếu muốn gộp toàn bộ thư viện.
                    </span>
                  </div>
                  <div className="kv-list">
                    <div className="row">
                      <span>Dung lượng ổ</span>
                      <b>{fmtBytes(stats.storage.totalBytes)}</b>
                    </div>
                    <div className="row">
                      <span>Còn trống</span>
                      <b>{fmtBytes(stats.storage.freeBytes)}</b>
                    </div>
                    <div className="row">
                      <span>Ảnh đang lưu</span>
                      <b>
                        {fmtNumber(stats.storage.photoCount)} ảnh · {fmtBytes(stats.storage.photoBytes)}
                      </b>
                    </div>
                  </div>
                  {stats.storage.lowSpace && (
                    <div className="warn-box danger">
                      <AlertTriangle size={15} />
                      <span>Dung lượng còn dưới 5 GB hoặc dưới 8% ổ đĩa. Hãy chọn ổ đĩa khác hoặc dọn bớt ảnh cũ.</span>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {section === 'upload' && (
            <div className="setting-block">
              <div className="setting-block-head">
                <div>
                  <h3>Giới hạn gửi ảnh</h3>
                  <p>Áp dụng cho Customer Web, không ảnh hưởng ảnh đã lưu.</p>
                </div>
              </div>
              <div className="setting-block-body">
                <div className="form-grid">
                  <div className="field">
                    <label>Dung lượng tối đa mỗi ảnh (MB)</label>
                    <input
                      className="input"
                      type="number"
                      min={5}
                      max={2048}
                      value={draft.upload.maxFileMb}
                      onChange={(e) => patch('upload', { maxFileMb: Number(e.target.value) })}
                    />
                    <span className="hint">Ảnh gốc được giữ nguyên, không nén lại.</span>
                  </div>
                  <div className="field">
                    <label>Số ảnh tối đa mỗi lượt</label>
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={200}
                      value={draft.upload.maxFiles}
                      onChange={(e) => patch('upload', { maxFiles: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label>Kích thước mỗi gói tải (MB)</label>
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={16}
                      value={draft.upload.chunkMb}
                      onChange={(e) => patch('upload', { chunkMb: Number(e.target.value) })}
                    />
                    <span className="hint">Gói nhỏ giúp mạng yếu ổn định hơn; gói lớn nhanh hơn trên Wi-Fi tốt.</span>
                  </div>
                </div>
              </div>
              <div className="setting-block-foot">
                <button className="btn btn-primary" onClick={() => void saveSection('upload')} disabled={!dirty('upload') || saving === 'upload'}>
                  {saving === 'upload' ? <Spinner /> : <Save size={15} />} Lưu
                </button>
              </div>
            </div>
          )}

          {section === 'notifications' && (
            <div className="setting-block">
              <div className="setting-block-head">
                <div>
                  <h3>Thông báo & âm thanh</h3>
                  <p>Khi khách gửi ảnh thành công</p>
                </div>
              </div>
              <div className="setting-block-body">
                <div className="setting-row">
                  <div className="sr-text">
                    <b>Bật thông báo</b>
                    <span>Hiển thị popup ảnh mới và phát âm thanh.</span>
                  </div>
                  <Switch checked={draft.notifications.enabled} onChange={(v) => patch('notifications', { enabled: v })} />
                </div>
                <div className="setting-row">
                  <div className="sr-text">
                    <b>Popup trên màn hình</b>
                    <span>Thẻ thông báo ở góc phải, không làm gián đoạn công việc.</span>
                  </div>
                  <Switch checked={draft.notifications.desktopPopup} onChange={(v) => patch('notifications', { desktopPopup: v })} />
                </div>
                <div className="form-grid">
                  <div className="field">
                    <label>Âm thanh</label>
                    <select className="select" value={draft.notifications.sound} onChange={(e) => patch('notifications', { sound: e.target.value as never })}>
                      <option value="chime">Chuông mặc định</option>
                      <option value="custom">Âm thanh của tiệm</option>
                      <option value="none">Không phát</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Thời gian hiện popup (giây)</label>
                    <input
                      className="input"
                      type="number"
                      min={3}
                      max={30}
                      value={draft.notifications.popupSeconds}
                      onChange={(e) => patch('notifications', { popupSeconds: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field full">
                    <label>File âm thanh riêng</label>
                    <div className="row">
                      <input
                        className="input"
                        readOnly
                        value={draft.notifications.customSound ? draft.notifications.customSound.replace(/^sound:/, '') : 'Chưa chọn file'}
                      />
                      <button
                        className="btn"
                        onClick={async () => {
                          const name = await window.hh.settings.chooseSound();
                          if (name) {
                            setDraft((d) => ({
                              ...d,
                              notifications: { ...d.notifications, sound: 'custom', customSound: `sound:${name}` },
                            }));
                            toast('success', 'Đã chọn âm thanh thông báo.');
                          }
                        }}
                      >
                        <Volume2 size={15} /> Chọn file
                      </button>
                      <button
                        className="btn"
                        onClick={() => playNotificationSound({ ...settings, notifications: draft.notifications })}
                        title="Nghe thử"
                      >
                        <Play size={15} />
                      </button>
                    </div>
                    <span className="hint">Hỗ trợ MP3, WAV, OGG, M4A (tối đa 20 MB).</span>
                  </div>
                </div>
              </div>
              <div className="setting-block-foot">
                <button className="btn btn-primary" onClick={() => void saveSection('notifications')} disabled={!dirty('notifications') || saving === 'notifications'}>
                  {saving === 'notifications' ? <Spinner /> : <Save size={15} />} Lưu
                </button>
              </div>
            </div>
          )}

          {section === 'network' && (
            <>
              <div className="setting-block">
                <div className="setting-block-head">
                  <div>
                    <h3>Customer Web</h3>
                    <p>Trang khách dùng để gửi ảnh trong mạng nội bộ</p>
                  </div>
                  <span className={`pill ${stats.network.serverRunning ? 'success' : 'danger'}`}>
                    <span className={`status-dot ${stats.network.serverRunning ? '' : 'off'}`} style={{ width: 5, height: 5 }} />
                    {stats.network.serverRunning ? 'Đang chạy' : 'Ngoại tuyến'}
                  </span>
                </div>
                <div className="setting-block-body">
                  <div className="setting-row">
                    <div className="sr-text">
                      <b>Tạm dừng nhận ảnh</b>
                      <span>Khách vẫn mở được trang nhưng không thể bắt đầu gửi ảnh mới.</span>
                    </div>
                    <Switch
                      checked={draft.network.paused}
                      onChange={async (v) => {
                        patch('network', { paused: v });
                        const n = await window.hh.network.pause(v);
                        setNetworkUrls(n.accessUrls);
                      }}
                    />
                  </div>
                  <div className="field">
                    <label>Địa chỉ truy cập</label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {(networkUrls.length ? networkUrls : stats.network.accessUrls).map((u) => (
                        <div key={u} className="row">
                          <input className="input mono" readOnly value={u} />
                          <button
                            className="btn"
                            onClick={() => {
                              void navigator.clipboard.writeText(u);
                              toast('success', 'Đã sao chép địa chỉ.');
                            }}
                          >
                            <Copy size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="form-grid">
                    <div className="field">
                      <label>Cổng HTTPS</label>
                      <input
                        className="input"
                        type="number"
                        min={1024}
                        max={65535}
                        value={draft.network.port}
                        onChange={(e) => patch('network', { port: Number(e.target.value) })}
                      />
                      <span className="hint">Mặc định 8443. Đổi cổng sẽ làm địa chỉ trong mã QR cũ không còn dùng được.</span>
                    </div>
                    <div className="field">
                      <label>
                        IP LAN hiện tại
                        {stats.network.hotspot && <span className="pill gold">Hotspot Windows</span>}
                      </label>
                      <input className="input mono" readOnly value={stats.network.lanIps.join(', ') || 'Chưa có mạng LAN'} />
                    </div>
                  </div>
                  <div className="field">
                    <label>Dải mạng được phép truy cập</label>
                    <textarea
                      className="textarea mono"
                      style={{ minHeight: 70 }}
                      placeholder="Để trống = chỉ cho phép mọi dải mạng riêng (192.168.x, 10.x, 172.16–31.x)"
                      value={draft.network.allowedCidrs.join('\n')}
                      onChange={(e) =>
                        patch('network', { allowedCidrs: e.target.value.split(/[\n,]/).map((s) => s.trim()).filter(Boolean) })
                      }
                    />
                    <span className="hint">
                      Ví dụ: 192.168.1.0/24. Chỉ nhận dải mạng riêng (10.x, 172.16–31.x, 192.168.x, 169.254.x). Để trống = toàn bộ mạng nội bộ; Internet luôn bị chặn.
                    </span>
                  </div>
                  <div className="info-box">
                    Chỉ máy tính chạy ứng dụng mới gọi được Admin API (localhost). Khách chỉ có quyền gửi ảnh, không xem được thư viện hay dữ liệu người khác.
                  </div>
                </div>
                <div className="setting-block-foot">
                  <button className="btn btn-primary" onClick={() => void saveSection('network')} disabled={!dirty('network') || saving === 'network'}>
                    {saving === 'network' ? <Spinner /> : <Save size={15} />} Lưu
                  </button>
                </div>
              </div>
            </>
          )}

          {section === 'https' && (
            <>
              <div className="setting-block">
                <div className="setting-block-head">
                  <div>
                    <h3>HTTPS / TLS</h3>
                    <p>Bắt buộc để Safari iPhone mở trang không cảnh báo</p>
                  </div>
                  <CertBadge status={httpsStatus} />
                </div>
                <div className="setting-block-body">
                  {!httpsStatus?.secure && (
                    <div className="warn-box danger">
                      <ShieldAlert size={16} />
                      <span>
                        {httpsStatus?.staging
                          ? 'Chứng chỉ hiện tại là Let\'s Encrypt STAGING — iPhone sẽ không tin cậy. Hãy tắt staging và cấp chứng chỉ thật.'
                          : 'Chứng chỉ hiện tại là tự ký (chỉ dùng khi phát triển). iPhone sẽ chặn hoặc cảnh báo. Hãy cấu hình tên miền thật và cấp chứng chỉ Let\'s Encrypt.'}
                      </span>
                    </div>
                  )}
                  <div className="form-grid">
                    <div className="field">
                      <label>Chế độ</label>
                      <select className="select" value={draft.https.mode} onChange={(e) => patch('https', { mode: e.target.value as never })}>
                        <option value="selfsigned">Tự ký (chỉ để thử)</option>
                        <option value="acme">Let's Encrypt (khuyên dùng)</option>
                      </select>
                    </div>
                    <div className="field">
                      <label>Tên miền</label>
                      <input
                        className="input"
                        placeholder="anh.example.com"
                        value={draft.https.domain}
                        onChange={(e) => patch('https', { domain: e.target.value.toLowerCase() })}
                      />
                      <span className="hint">Tên miền trỏ về IP LAN của máy này bằng bản ghi A.</span>
                    </div>
                    <div className="field">
                      <label>Email liên hệ (Let's Encrypt)</label>
                      <input className="input" type="email" placeholder="ban@tiem.vn" value={draft.https.email} onChange={(e) => patch('https', { email: e.target.value })} />
                    </div>
                    <div className="field">
                      <label>Nhà cung cấp DNS</label>
                      <select className="select" value={draft.https.provider} onChange={(e) => patch('https', { provider: e.target.value as never })}>
                        <option value="duckdns">DuckDNS (tự động)</option>
                        <option value="manual">Thêm bản ghi thủ công</option>
                      </select>
                    </div>
                    {draft.https.provider === 'duckdns' && (
                      <div className="field full">
                        <label>
                          <span className="row" style={{ gap: 6 }}>
                            <KeyRound size={13} /> DuckDNS token
                            {httpsStatus?.duckdnsConfigured && <span className="badge ok">Đã lưu</span>}
                          </span>
                          <a
                            href="https://www.duckdns.org"
                            onClick={(e) => {
                              e.preventDefault();
                              void window.hh.system.openDomainWizard();
                            }}
                            style={{ color: 'var(--info)', fontSize: 11 }}
                          >
                            Mở Trợ lý tên miền
                          </a>
                        </label>
                        <div className="row" style={{ gap: 8 }}>
                          <input
                            className="input mono"
                            type="password"
                            placeholder={httpsStatus?.duckdnsConfigured ? '••••••••  (đã lưu, nhập để thay)' : 'Dán token DuckDNS vào đây'}
                            value={duckToken}
                            onChange={(e) => setDuckToken(e.target.value)}
                          />
                          <button
                            className="btn"
                            disabled={tokenBusy || !duckToken.trim()}
                            onClick={() => void saveDuckToken(false)}
                          >
                            {tokenBusy ? <Spinner /> : <Save size={14} />} Lưu
                          </button>
                          {httpsStatus?.duckdnsConfigured && (
                            <button className="btn btn-ghost" disabled={tokenBusy} onClick={() => void saveDuckToken(true)}>
                              Xoá
                            </button>
                          )}
                        </div>
                        <span className="hint">
                          Token chỉ lưu trên máy này, được mã hóa bằng Windows (DPAPI), không hiện lại và không gửi ra ngoài.
                        </span>
                      </div>
                    )}
                    <div className="field">
                      <label>IP LAN máy chủ</label>
                      <input className="input mono" value={stats.network.lanIps[0] ?? ''} readOnly />
                    </div>
                    <div className="field">
                      <label>Tùy chọn</label>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div className="row" style={{ justifyContent: 'space-between' }}>
                          <span className="hint">Tự gia hạn trước khi hết hạn</span>
                          <Switch checked={draft.https.autoRenew} onChange={(v) => patch('https', { autoRenew: v })} />
                        </div>
                        <div className="row" style={{ justifyContent: 'space-between' }}>
                          <span className="hint">Dùng môi trường thử (staging)</span>
                          <Switch checked={draft.https.staging} onChange={(v) => patch('https', { staging: v })} />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="info-box">
                    <b>Hướng dẫn nhanh:</b> Tạo bản ghi DNS <span className="mono">A {draft.https.domain || 'ten-mien'} → {stats.network.lanIps[0] ?? 'IP LAN'}</span>, tắt DNS rebinding protection trên router nếu có, và đặt DHCP reservation để IP không đổi. Máy chủ dùng cổng {draft.network.port}.
                  </div>

                  {httpsStatus?.pendingManual && (
                    <div className="setting-block" style={{ borderColor: 'var(--gold)' }}>
                      <div className="setting-block-head">
                        <div>
                          <h3>Thêm bản ghi TXT để xác minh</h3>
                          <p>Mở trang quản lý DNS của tên miền và thêm bản ghi sau</p>
                        </div>
                      </div>
                      <div className="setting-block-body">
                        <div className="kv-list">
                          <div className="row">
                            <span>Tên (Name)</span>
                            <b className="mono">{httpsStatus.pendingManual.fqdn}</b>
                          </div>
                          <div className="row">
                            <span>Loại</span>
                            <b>TXT</b>
                          </div>
                          <div className="row">
                            <span>Giá trị</span>
                            <b className="mono" style={{ wordBreak: 'break-all', maxWidth: 360 }}>{httpsStatus.pendingManual.value}</b>
                          </div>
                        </div>
                        <div className="row" style={{ marginTop: 12 }}>
                          <button
                            className="btn"
                            onClick={() => {
                              void navigator.clipboard.writeText(httpsStatus.pendingManual!.value);
                              toast('success', 'Đã sao chép giá trị TXT.');
                            }}
                          >
                            <Copy size={14} /> Sao chép giá trị
                          </button>
                          <button className="btn btn-gold" onClick={() => void window.hh.https.verifyManual()}>
                            <CheckCircle2 size={14} /> Tôi đã thêm — Xác minh
                          </button>
                          <button className="btn btn-ghost" onClick={() => void window.hh.https.cancelManual()}>
                            Huỷ
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {httpsStatus?.error && (
                    <div className="warn-box danger">
                      <AlertTriangle size={15} />
                      <span>{httpsStatus.error}</span>
                    </div>
                  )}
                </div>
                <div className="setting-block-foot">
                  <button className="btn" onClick={() => void saveSection('https')} disabled={!dirty('https') || saving === 'https'}>
                    <Save size={15} /> Lưu cấu hình
                  </button>
                  <button
                    className="btn btn-primary"
                    disabled={
                      httpsBusy ||
                      !draft.https.domain ||
                      draft.https.mode !== 'acme' ||
                      (draft.https.provider === 'duckdns' && !httpsStatus?.duckdnsConfigured)
                    }
                    onClick={() => void issueCertificate(draft.https.provider === 'manual')}
                  >
                    {httpsBusy ? (
                      <Loader2 size={15} className="spin" />
                    ) : draft.https.provider === 'manual' ? (
                      <KeyRound size={15} />
                    ) : (
                      <Cloud size={15} />
                    )}
                    {draft.https.provider === 'manual' ? 'Cấp bằng DNS thủ công' : 'Cấp / gia hạn tự động'}
                  </button>
                  {draft.https.provider === 'duckdns' && (
                    <button
                      className="btn"
                      disabled={httpsBusy || !draft.https.domain || draft.https.mode !== 'acme'}
                      onClick={() => void issueCertificate(true)}
                    >
                      <KeyRound size={15} /> Cấp bằng DNS thủ công
                    </button>
                  )}
                </div>
              </div>
              <div className="setting-block">
                <div className="setting-block-head">
                  <div>
                    <h3>Trạng thái chứng chỉ</h3>
                    <p>Kiểm tra hạn dùng và kết nối</p>
                  </div>
                </div>
                <div className="setting-block-body">
                  <div className="kv-list">
                    <div className="row"><span>Chế độ</span><b>{httpsStatus?.mode === 'acme' ? "Let's Encrypt" : 'Tự ký'}</b></div>
                    <div className="row"><span>Tên miền</span><b>{httpsStatus?.domain || '—'}</b></div>
                    <div className="row"><span>Hết hạn</span><b>{httpsStatus?.expiresAt ? fmtDateTime(httpsStatus.expiresAt) : '—'}</b></div>
                    <div className="row"><span>Còn lại</span><b>{httpsStatus?.daysLeft != null ? `${httpsStatus.daysLeft} ngày` : '—'}</b></div>
                    <div className="row"><span>Địa chỉ</span><b>{networkUrls[0] ?? '—'}</b></div>
                  </div>
                  {httpsStatus?.issuing && (
                    <div className="warn-box">
                      <Loader2 size={15} className="spin" />
                      <span>Đang yêu cầu chứng chỉ từ Let's Encrypt… Quá trình có thể mất 30–90 giây.</span>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {section === 'sync' && (
            <div className="setting-block">
              <div className="setting-block-head">
                <div>
                  <h3>Đồng bộ thư viện với Explorer</h3>
                  <p>Phát hiện ảnh thêm, xoá, đổi tên hoặc di chuyển bên ngoài ứng dụng</p>
                </div>
                <span className={`pill ${stats.sync.running ? 'gold' : 'success'}`}>{stats.sync.running ? 'Đang quét' : 'Sẵn sàng'}</span>
              </div>
              <div className="setting-block-body">
                <div className="setting-row">
                  <div className="sr-text">
                    <b>Tự động đồng bộ</b>
                    <span>Theo dõi thư mục lưu ảnh và cập nhật khi có thay đổi.</span>
                  </div>
                  <Switch checked={draft.sync.enabled} onChange={(v) => patch('sync', { enabled: v })} />
                </div>
                <div className="setting-row">
                  <div className="sr-text">
                    <b>Theo dõi trực tiếp (watcher)</b>
                    <span>Tắt để chỉ đồng bộ khi khởi động hoặc bấm tay.</span>
                  </div>
                  <Switch checked={draft.sync.watch} onChange={(v) => patch('sync', { watch: v })} />
                </div>
                <div className="kv-list">
                  <div className="row"><span>Lần đồng bộ gần nhất</span><b>{stats.sync.lastRunAt ? `${fmtDateTime(stats.sync.lastRunAt)} (${timeAgo(stats.sync.lastRunAt)})` : 'Chưa chạy'}</b></div>
                  <div className="row"><span>Kết quả gần nhất</span><b>+{fmtNumber(stats.sync.added)} mới · ~{fmtNumber(stats.sync.updated)} cập nhật · −{fmtNumber(stats.sync.missing)} mất file</b></div>
                  <div className="row"><span>Ảnh chưa rõ chủ</span><b>{fmtNumber(stats.sync.unmatched)}</b></div>
                </div>
                {stats.sync.error && (
                  <div className="warn-box danger">
                    <AlertTriangle size={15} />
                    <span>{stats.sync.error}</span>
                  </div>
                )}
                <div className="info-box">
                  Khi file bị xoá khỏi ổ đĩa, ứng dụng chỉ đánh dấu “thiếu file” — không bao giờ tự xoá hồ sơ khách hàng hay lịch sử lượt gửi.
                </div>
              </div>
              <div className="setting-block-foot">
                <button className="btn" onClick={() => void saveSection('sync')} disabled={!dirty('sync') || saving === 'sync'}>
                  <Save size={15} /> Lưu
                </button>
                <button
                  className="btn btn-primary"
                  onClick={async () => {
                    const state = await window.hh.sync.run();
                    toast(state.error ? 'error' : 'success', state.error ?? `Đồng bộ xong: +${state.added} ảnh, −${state.missing} mất file.`);
                  }}
                  disabled={stats.sync.running}
                >
                  <RefreshCw size={15} className={stats.sync.running ? 'spin' : ''} /> Đồng bộ ngay
                </button>
              </div>
            </div>
          )}

          {section === 'backup' && (
            <>
              <div className="setting-block">
                <div className="setting-block-head">
                  <div>
                    <h3>Sao lưu dữ liệu</h3>
                    <p>Database, cấu hình và (tuỳ chọn) toàn bộ ảnh gốc</p>
                  </div>
                </div>
                <div className="setting-block-body">
                  <div className="field">
                    <label>Thư mục sao lưu</label>
                    <div className="row">
                      <input className="input mono" readOnly value={draft.backup.folder} />
                      <button
                        className="btn"
                        onClick={async () => {
                          const path = await window.hh.settings.chooseBackupFolder();
                          if (path) setDraft((d) => ({ ...d, backup: { ...d.backup, folder: path } }));
                        }}
                      >
                        <FolderOpen size={15} /> Chọn…
                      </button>
                    </div>
                  </div>
                  <div className="setting-row">
                    <div className="sr-text">
                      <b>Sao lưu tự động hằng ngày</b>
                      <span>Chạy khi ứng dụng đang mở, vào giờ đã chọn.</span>
                    </div>
                    <Switch checked={draft.backup.enabled} onChange={(v) => patch('backup', { enabled: v })} />
                  </div>
                  <div className="form-grid">
                    <div className="field">
                      <label>Giờ sao lưu</label>
                      <input className="input" type="time" value={draft.backup.time} onChange={(e) => patch('backup', { time: e.target.value })} />
                    </div>
                    <div className="field">
                      <label>Số bản giữ lại</label>
                      <input className="input" type="number" min={1} max={60} value={draft.backup.keep} onChange={(e) => patch('backup', { keep: Number(e.target.value) })} />
                    </div>
                  </div>
                  <div className="setting-row">
                    <div className="sr-text">
                      <b>Kèm toàn bộ ảnh gốc</b>
                      <span>Bản sao lưu sẽ lớn hơn nhiều và mất thời gian hơn, nhưng có thể khôi phục đầy đủ sang máy khác.</span>
                    </div>
                    <Switch checked={draft.backup.includePhotos} onChange={(v) => patch('backup', { includePhotos: v })} />
                  </div>
                </div>
                <div className="setting-block-foot">
                  <button className="btn" onClick={() => void saveSection('backup')} disabled={!dirty('backup') || saving === 'backup'}>
                    <Save size={15} /> Lưu
                  </button>
                  <button
                    className="btn btn-primary"
                    onClick={async () => {
                      const res = await window.hh.backup.run();
                      toast(res.ok ? 'success' : 'error', res.message);
                      setBackups(await window.hh.backup.list());
                    }}
                  >
                    <Archive size={15} /> Sao lưu ngay
                  </button>
                </div>
              </div>

              <div className="setting-block">
                <div className="setting-block-head">
                  <div>
                    <h3>Bản sao lưu gần đây</h3>
                    <p>Khôi phục sẽ thay thế database hiện tại và khởi động lại ứng dụng</p>
                  </div>
                  <button className="btn btn-sm" onClick={() => void window.hh.backup.list().then(setBackups)}>
                    <RefreshCw size={14} /> Làm mới
                  </button>
                </div>
                <div className="setting-block-body" style={{ padding: 0 }}>
                  {backups.length === 0 ? (
                    <div className="notice" style={{ padding: 20 }}>Chưa có bản sao lưu nào.</div>
                  ) : (
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr><th>Tên file</th><th>Dung lượng</th><th>Thời gian</th><th /></tr>
                        </thead>
                        <tbody>
                          {backups.map((b) => (
                            <tr key={b.name}>
                              <td className="cell-main" style={{ fontSize: 12 }}><FileText size={14} /> {b.name}</td>
                              <td>{fmtBytes(b.size)}</td>
                              <td>{fmtDateTime(b.mtime)}</td>
                              <td style={{ textAlign: 'right' }}>
                                <button className="btn btn-sm" onClick={() => setRestoreTarget(b)}>Khôi phục</button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {section === 'retention' && (
            <div className="setting-block">
              <div className="setting-block-head">
                <div>
                  <h3>Chính sách lưu giữ</h3>
                  <p>Chỉ chuyển ảnh cũ vào thùng rác, không xoá vĩnh viễn</p>
                </div>
              </div>
              <div className="setting-block-body">
                <div className="setting-row">
                  <div className="sr-text">
                    <b>Tự động dọn ảnh cũ</b>
                    <span>Ảnh cũ hơn số ngày bên dưới sẽ được chuyển vào thùng rác để tiết kiệm dung lượng.</span>
                  </div>
                  <Switch checked={draft.retention.enabled} onChange={(v) => patch('retention', { enabled: v })} />
                </div>
                <div className="field" style={{ maxWidth: 220 }}>
                  <label>Số ngày giữ ảnh</label>
                  <input className="input" type="number" min={1} max={3650} value={draft.retention.days} onChange={(e) => patch('retention', { days: Number(e.target.value) })} />
                </div>
                <div className="warn-box">
                  <AlertTriangle size={15} />
                  <span>Hồ sơ khách hàng và lịch sử lượt gửi luôn được giữ nguyên, kể cả khi ảnh bị chuyển khỏi thư viện.</span>
                </div>
              </div>
              <div className="setting-block-foot">
                <button className="btn btn-primary" onClick={() => void saveSection('retention')} disabled={!dirty('retention') || saving === 'retention'}>
                  {saving === 'retention' ? <Spinner /> : <Save size={15} />} Lưu
                </button>
              </div>
            </div>
          )}

          {section === 'startup' && (
            <div className="setting-block">
              <div className="setting-block-head">
                <div>
                  <h3>Khởi động & System Tray</h3>
                  <p>Chạy nền để luôn sẵn sàng nhận ảnh</p>
                </div>
              </div>
              <div className="setting-block-body">
                <div className="setting-row">
                  <div className="sr-text">
                    <b>Khởi động cùng Windows</b>
                    <span>Ứng dụng tự chạy khi đăng nhập.</span>
                  </div>
                  <Switch checked={draft.startup.openAtLogin} onChange={(v) => patch('startup', { openAtLogin: v })} />
                </div>
                <div className="setting-row">
                  <div className="sr-text">
                    <b>Thu nhỏ xuống System Tray</b>
                    <span>Khi bấm thu nhỏ, ẩn xuống khay hệ thống và tiếp tục nhận ảnh.</span>
                  </div>
                  <Switch checked={draft.startup.minimizeToTray} onChange={(v) => patch('startup', { minimizeToTray: v })} />
                </div>
                <div className="setting-row">
                  <div className="sr-text">
                    <b>Đóng cửa sổ thì thu xuống Tray</b>
                    <span>Tắt tùy chọn này nếu muốn nút X thoát hẳn ứng dụng.</span>
                  </div>
                  <Switch checked={draft.startup.closeToTray} onChange={(v) => patch('startup', { closeToTray: v })} />
                </div>
              </div>
              <div className="setting-block-foot">
                <button className="btn btn-primary" onClick={() => void saveSection('startup')} disabled={!dirty('startup') || saving === 'startup'}>
                  {saving === 'startup' ? <Spinner /> : <Save size={15} />} Lưu
                </button>
              </div>
            </div>
          )}

          {section === 'logs' && (
            <>
              <div className="setting-block">
                <div className="setting-block-head">
                  <div>
                    <h3>Chẩn đoán hệ thống</h3>
                    <p>Thông tin cần khi cần hỗ trợ kỹ thuật</p>
                  </div>
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      void navigator.clipboard.writeText(JSON.stringify(diagnostics, null, 2));
                      toast('success', 'Đã sao chép thông tin chẩn đoán.');
                    }}
                  >
                    <Copy size={14} /> Sao chép
                  </button>
                </div>
                <div className="setting-block-body">
                  {diagnostics ? (
                    <div className="kv-list">
                      <div className="row"><span>Phiên bản</span><b>{diagnostics.version}</b></div>
                      <div className="row"><span>Electron / Node</span><b>{diagnostics.electron} / {diagnostics.node}</b></div>
                      <div className="row"><span>Nền tảng</span><b>{diagnostics.platform}</b></div>
                      <div className="row"><span>Database</span><b>{fmtBytes(diagnostics.dbSize)}</b></div>
                      <div className="row"><span>Thư viện</span><b>{fmtNumber(diagnostics.photoCount)} ảnh</b></div>
                      <div className="row"><span>HTTPS</span><b>{diagnostics.httpsMode === 'acme' ? "Let's Encrypt" : 'Tự ký'} {diagnostics.domain ? `· ${diagnostics.domain}` : ''}</b></div>
                      <div className="row"><span>IP LAN</span><b>{diagnostics.lanIps.join(', ') || '—'}</b></div>
                      <div className="row"><span>Lỗi đã ghi nhận</span><b>{diagnostics.errors}</b></div>
                      <div className="row"><span>Thư mục dữ liệu</span><b className="mono" style={{ fontSize: 10.5, wordBreak: 'break-all' }}>{diagnostics.userData}</b></div>
                    </div>
                  ) : (
                    <Spinner />
                  )}
                  <div className="row">
                    <button className="btn" onClick={() => void window.hh.system.openDataFolder()}>
                      <FolderOpen size={15} /> Mở thư mục dữ liệu
                    </button>
                    <button
                      className="btn"
                      onClick={async () => {
                        setLogs(await window.hh.app.logs(200));
                        setDiagnostics(await window.hh.app.diagnostics());
                        toast('success', 'Đã làm mới nhật ký.');
                      }}
                    >
                      <RefreshCw size={15} /> Làm mới
                    </button>
                  </div>
                </div>
              </div>

              <div className="setting-block">
                <div className="setting-block-head">
                  <div>
                    <h3>Nhật ký hoạt động</h3>
                    <p>200 dòng gần nhất</p>
                  </div>
                </div>
                <div className="setting-block-body" style={{ padding: 0 }}>
                  <div style={{ maxHeight: 420, overflow: 'auto' }}>
                    {logs.length === 0 && <div className="notice" style={{ padding: 18 }}>Chưa có nhật ký.</div>}
                    {logs.map((l, i) => (
                      <div key={i} style={{ display: 'grid', gridTemplateColumns: '150px 70px 110px 1fr', gap: 10, padding: '9px 18px', borderBottom: '1px solid var(--line)', fontSize: 11 }}>
                        <span className="mono" style={{ color: 'var(--muted)' }}>{fmtDateTime(l.at)}</span>
                        <span className={`pill ${l.level === 'error' ? 'danger' : l.level === 'warn' ? 'gold' : ''}`} style={{ height: 20, fontSize: 9.5, justifyContent: 'center' }}>{l.level}</span>
                        <span className="mono" style={{ color: 'var(--muted)' }}>{l.scope}</span>
                        <span style={{ wordBreak: 'break-word' }}>{l.message}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {section === 'about' && (
            <div className="setting-block">
              <div className="setting-block-head">
                <div>
                  <h3>Giới thiệu</h3>
                  <p>Hệ thống tiếp nhận ảnh và quản lý khách hàng cho studio</p>
                </div>
              </div>
              <div className="setting-block-body">
                <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                  <div style={{ width: 96, height: 96, borderRadius: 26, background: 'var(--ink)', display: 'grid', placeItems: 'center' }}>
                    <Wordmark name={brand.name} size={22} onDark />
                  </div>
                  <div>
                    <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-.8px' }}>{brand.full}</div>
                    <div className="notice">Phiên bản {boot.version} · Local-first · Chạy trên máy của tiệm</div>
                    <div className="row" style={{ marginTop: 10 }}>
                      <span className="pill"><Database size={12} /> SQLite</span>
                      <span className="pill"><Shield size={12} /> HTTPS nội bộ</span>
                      <span className="pill"><Wifi size={12} /> LAN only</span>
                    </div>
                  </div>
                </div>
                <div className="divider" />
                <div className="kv-list">
                  <div className="row"><span>Dữ liệu lưu tại</span><b className="mono" style={{ fontSize: 10.5, wordBreak: 'break-all' }}>{stats.storage.root}</b></div>
                  <div className="row"><span>QR & bảng in</span><b>Cùng nhận diện thương hiệu đang cấu hình</b></div>
                  <div className="row"><span>Giấy phép thư viện</span><b>Electron, React, Fastify, sharp… (mã nguồn mở)</b></div>
                </div>
                <div className="info-box">
                  Tên thương hiệu chỉ là dữ liệu hiển thị. Đổi tên không làm thay đổi database, ảnh, thư mục lưu hay địa chỉ truy cập.
                </div>
                <div className="row">
                  <button className="btn" onClick={() => void window.hh.system.openDataFolder()}>
                    <FolderOpen size={15} /> Mở thư mục dữ liệu
                  </button>
                  <button className="btn" onClick={() => navigate('qr')}>
                    <QrCode size={15} /> Mở QR &amp; bảng in
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={!!restoreTarget}
        title="Khôi phục từ bản sao lưu?"
        message={`Database và cấu hình sẽ được thay bằng bản “${restoreTarget?.name}”. Ứng dụng sẽ tự khởi động lại. Nên sao lưu dữ liệu hiện tại trước khi khôi phục.`}
        confirmLabel="Khôi phục & khởi động lại"
        danger
        onConfirm={async () => {
          if (!restoreTarget) return;
          const res = await window.hh.backup.restore(restoreTarget.path);
          toast(res.ok ? 'success' : 'error', res.message);
          setRestoreTarget(null);
        }}
        onClose={() => setRestoreTarget(null)}
      />
    </div>
  );
}

function CertBadge({ status }: { status: HttpsStatus | null }) {
  if (!status) return null;
  if (status.issuing) {
    return (
      <span className="pill gold">
        <Loader2 size={12} className="spin" /> Đang cấp chứng chỉ
      </span>
    );
  }
  if (status.secure) {
    return (
      <span className="pill success">
        <ShieldCheck size={13} /> Hợp lệ · {status.daysLeft} ngày
      </span>
    );
  }
  return (
    <span className="pill danger">
      <ShieldAlert size={13} /> Chưa hợp lệ
    </span>
  );
}


