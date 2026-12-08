import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  ExternalLink,
  Globe2,
  KeyRound,
  Loader2,
  LockKeyhole,
  MonitorSmartphone,
  Moon,
  Network,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  TriangleAlert,
  Wifi,
} from 'lucide-react';
import type { HttpsStatus } from '../../electron/shared/types';
import { DEFAULT_BRAND_NAME } from '../../electron/shared/types';
import type { DnsCheckView, WizardCheck, WizardInit, WizardProgressEvent } from '../../electron/shared/wizard';
import { Wordmark } from '../components/Wordmark';

const STEP_TITLES = ['Bắt đầu', 'Tài khoản', 'Tên miền phụ', 'Kiểm tra', 'IP LAN', 'DNS', 'Chứng chỉ', 'Hoàn tất'];

function appMark(init: WizardInit | null) {
  return init?.brand.name ?? DEFAULT_BRAND_NAME;
}

function friendlyError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
}

export function WizardApp() {
  const [init, setInit] = useState<WizardInit | null>(null);
  const [step, setStep] = useState(0);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [subdomain, setSubdomain] = useState('');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [ip, setIp] = useState('');
  const [check, setCheck] = useState<WizardCheck | null>(null);
  const [dns, setDns] = useState<DnsCheckView | null>(null);
  const [progress, setProgress] = useState<WizardProgressEvent | null>(null);
  const [https, setHttps] = useState<HttpsStatus | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (init) document.title = `${init.brand.full} — Trợ lý tên miền`;
  }, [init]);

  useEffect(() => {
    const api = window.hhWizard;
    if (!api) return;
    void api
      .init()
      .then((value) => {
        setInit(value);
        setTheme(value.theme);
        setIp(value.selectedIp);
        const sub = value.domain.endsWith('.duckdns.org') ? value.domain.slice(0, -'.duckdns.org'.length) : '';
        setSubdomain(sub);
        setHttps(value.https);
        if (value.https.secure) setStep(7);
      })
      .catch((err: Error) => setError(friendlyError(err)));
    return api.onProgress((event) => setProgress(event));
  }, []);

  const brand = useMemo(() => appMark(init), [init]);

  const run = async <T,>(fn: () => Promise<T>, next?: () => void): Promise<T | null> => {
    setBusy(true);
    setError(null);
    try {
      const result = await fn();
      next?.();
      return result;
    } catch (err) {
      setError(friendlyError(err));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const doCheck = () =>
    run(async () => {
      if (!window.hhWizard) throw new Error('Không kết nối được ứng dụng chính. Hãy mở lại từ ứng dụng chính.');
      if (!subdomain.trim()) throw new Error('Nhập tên miền phụ, ví dụ tiemcuaban.');
      const result = await window.hhWizard.check({ subdomain, token, ip });
      setCheck(result);
      setStep(4);
    });

  const doSave = () =>
    run(async () => {
      const result = await window.hhWizard.save({ subdomain, token, ip });
      setInit(result);
      setHttps(result.https);
      setStep(5);
    });

  const doDns = async () => {
    const result = await run(() => window.hhWizard.dnsCheck());
    if (result) setDns(result);
  };

  useEffect(() => {
    if (step === 5 && !dns && !busy) void doDns();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const doStart = () => {
    setStep(6);
    setBusy(true);
    setError(null);
    setProgress({ step: 'staging', message: 'Đang chuẩn bị…', percent: 5 });
    void window.hhWizard
      .start()
      .then(async (status) => {
        setHttps(status);
        const next = await window.hhWizard.init();
        setInit(next);
        setQr(await window.hhWizard.qr());
        setStep(7);
      })
      .catch((err: Error) => setError(friendlyError(err)))
      .finally(() => setBusy(false));
  };

  if (!window.hhWizard) {
    return (
      <div className="wz-shell">
        <div className="wz-card wz-empty">
          <TriangleAlert size={28} />
          <h1>Chưa kết nối được ứng dụng chính</h1>
          <p>Hãy mở ứng dụng chính, sau đó vào Cài đặt → HTTPS / TLS → “Mở Trợ lý tên miền”.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="wz-shell">
      <header className="wz-head">
        <div className="wz-brand">
          <Wordmark name={brand} size={24} />
          <span className="wz-sep" />
          <span className="wz-product">Trợ lý tên miền</span>
        </div>
        <div className="wz-head-actions">
          <span className="wz-local"><LockKeyhole size={13} /> Chỉ chạy trên máy này</span>
          <button className="wz-icon" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} title="Đổi giao diện">
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </header>

      <div className="wz-body">
        <aside className="wz-rail">
          {STEP_TITLES.map((title, index) => (
            <div key={title} className={`wz-step ${index === step ? 'active' : ''} ${index < step ? 'done' : ''}`}>
              <span className="wz-step-dot">{index < step ? <Check size={13} /> : index + 1}</span>
              <span>{title}</span>
            </div>
          ))}
        </aside>

        <main className="wz-main">
          {error && (
            <div className="wz-error">
              <TriangleAlert size={16} />
              <span>{error}</span>
            </div>
          )}

          {step === 0 && (
            <section className="wz-pane">
              <div className="wz-hero-icon"><Globe2 size={30} /></div>
              <h1>HTTPS hợp lệ cho iPhone, không cần mở cổng</h1>
              <p className="wz-lead">
                Trợ lý sẽ tạo một tên miền phụ miễn phí tại DuckDNS, trỏ về IP LAN của máy tiệm và xin chứng chỉ
                Let's Encrypt. Ứng dụng không mở cổng, không chỉnh router, không đưa ảnh khách lên Internet.
              </p>
              <div className="wz-facts">
                <div><ShieldCheck size={17} /><span>Chứng chỉ tin cậy trên Safari</span></div>
                <div><Wifi size={17} /><span>Chỉ truy cập trong Wi-Fi của tiệm</span></div>
                <div><RefreshCw size={17} /><span>Tự cập nhật IP và gia hạn</span></div>
              </div>
              <div className="wz-note">
                Bạn cần một tài khoản DuckDNS miễn phí. Việc đăng ký do bạn tự làm trên trang DuckDNS;
                trợ lý không tạo tài khoản và không vượt captcha.
              </div>
              <div className="wz-actions">
                <button className="wz-btn gold" onClick={() => setStep(1)}>
                  Bắt đầu <ArrowRight size={16} />
                </button>
              </div>
            </section>
          )}

          {step === 1 && (
            <section className="wz-pane">
              <div className="wz-kicker">Bước 1</div>
              <h2>Mở DuckDNS và đăng nhập</h2>
              <p className="wz-lead">
                DuckDNS là dịch vụ tên miền động miễn phí. Bạn có thể đăng nhập bằng Google, GitHub, Reddit hoặc Twitter.
              </p>
              <div className="wz-illustration">
                <Cloud size={44} />
                <div>
                  <b>www.duckdns.org</b>
                  <span>Trang mở bằng trình duyệt mặc định</span>
                </div>
                <button className="wz-btn" onClick={() => void window.hhWizard.openDuckdns()}>
                  <ExternalLink size={15} /> Mở duckdns.org
                </button>
              </div>
              <ul className="wz-list">
                <li>Đăng nhập bằng tài khoản bạn đã có, hoặc tạo tài khoản mới trên trang DuckDNS.</li>
                <li>Không nhập mật khẩu DuckDNS vào trợ lý này.</li>
                <li>Sau khi đăng nhập, quay lại cửa sổ này.</li>
              </ul>
              <div className="wz-actions">
                <button className="wz-btn ghost" onClick={() => setStep(0)}><ArrowLeft size={16} /> Quay lại</button>
                <button className="wz-btn gold" onClick={() => setStep(2)}>Đã đăng nhập <ArrowRight size={16} /></button>
              </div>
            </section>
          )}

          {step === 2 && (
            <section className="wz-pane">
              <div className="wz-kicker">Bước 2</div>
              <h2>Tạo tên miền phụ</h2>
              <p className="wz-lead">
                Trong trang DuckDNS, nhập một tên dễ nhớ và bấm <b>add domain</b>. Tên này sẽ thành
                <span className="wz-code"> tenban.duckdns.org</span>.
              </p>
              <div className="wz-suggest">
                <div><Sparkles size={16} /><b>Gợi ý</b></div>
                <span>tiemcuaban</span><span>anhcuatiem</span><span>nhantuhanh</span>
              </div>
              <ul className="wz-list">
                <li>Chỉ dùng chữ thường, số và dấu gạch ngang; không dấu cách, không tiếng Việt có dấu.</li>
                <li>Token của tài khoản nằm ngay trên trang DuckDNS. Bạn sẽ dán token ở bước sau.</li>
                <li>Không đổi tên miền sau khi đã in QR, vì địa chỉ truy cập sẽ thay đổi.</li>
              </ul>
              <div className="wz-actions">
                <button className="wz-btn ghost" onClick={() => setStep(1)}><ArrowLeft size={16} /> Quay lại</button>
                <button className="wz-btn gold" onClick={() => setStep(3)}>Đã tạo tên miền <ArrowRight size={16} /></button>
              </div>
            </section>
          )}

          {step === 3 && (
            <section className="wz-pane">
              <div className="wz-kicker">Bước 3</div>
              <h2>Nhập tên miền và token</h2>
              <p className="wz-lead">Trợ lý kiểm tra trực tiếp với DuckDNS. Token chỉ được lưu sau khi bạn bấm lưu ở bước sau.</p>
              <div className="wz-field">
                <label>Tên miền phụ</label>
                <div className="wz-input-row">
                  <input
                    value={subdomain}
                    onChange={(e) => setSubdomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    placeholder="tiemcuaban"
                    autoFocus
                  />
                  <span className="wz-suffix">.duckdns.org</span>
                </div>
              </div>
              <div className="wz-field">
                <label>DuckDNS token</label>
                <div className="wz-input-row">
                  <input
                    type={showToken ? 'text' : 'password'}
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder={init?.tokenSaved ? 'Đã lưu token — để trống nếu không đổi' : 'Dán token từ DuckDNS'}
                  />
                  <button className="wz-icon" onClick={() => setShowToken((v) => !v)} type="button">
                    {showToken ? <LockKeyhole size={15} /> : <KeyRound size={15} />}
                  </button>
                </div>
              </div>
              <div className="wz-note">
                Token được mã hóa bằng Windows DPAPI. Trợ lý không ghi token vào log và không gửi token cho dịch vụ nào khác ngoài DuckDNS.
              </div>
              {check && (
                <div className="wz-ok"><CheckCircle2 size={16} /> {check.message}</div>
              )}
              <div className="wz-actions">
                <button className="wz-btn ghost" onClick={() => setStep(2)}><ArrowLeft size={16} /> Quay lại</button>
                <button className="wz-btn gold" disabled={busy || !subdomain.trim()} onClick={() => void doCheck()}>
                  {busy ? <Loader2 size={16} className="spin" /> : <Globe2 size={16} />} Kiểm tra với DuckDNS
                </button>
              </div>
            </section>
          )}

          {step === 4 && (
            <section className="wz-pane">
              <div className="wz-kicker">Bước 4</div>
              <h2>Chọn IP LAN của máy tiệm</h2>
              <p className="wz-lead">
                Tên miền sẽ trỏ về địa chỉ này. Chọn card Wi-Fi hoặc Hotspot đang phục vụ khách; không dùng IP công cộng.
              </p>
              <div className="wz-ip-list">
                {(init?.interfaces ?? []).map((iface) => (
                  <button
                    key={iface.address}
                    className={`wz-ip ${ip === iface.address ? 'selected' : ''}`}
                    onClick={() => setIp(iface.address)}
                  >
                    <span className="wz-ip-icon"><Network size={17} /></span>
                    <span className="wz-ip-text">
                      <b>{iface.address}</b>
                      <small>{iface.name}{iface.cidr ? ` · ${iface.cidr}` : ''}</small>
                    </span>
                    {iface.recommended && <span className="wz-badge">Ưu tiên</span>}
                    {ip === iface.address && <Check size={16} />}
                  </button>
                ))}
                {!init?.interfaces.length && <div className="wz-warn">Chưa phát hiện mạng LAN. Kết nối Wi-Fi/LAN rồi mở lại trợ lý.</div>}
              </div>
              <div className="wz-actions">
                <button className="wz-btn ghost" onClick={() => setStep(3)}><ArrowLeft size={16} /> Quay lại</button>
                <button className="wz-btn gold" disabled={busy || !ip} onClick={() => void doSave()}>
                  {busy ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />} Lưu và cập nhật bản ghi A
                </button>
              </div>
            </section>
          )}

          {step === 5 && (
            <section className="wz-pane">
              <div className="wz-kicker">Bước 5</div>
              <h2>Kiểm tra tên miền có trỏ đúng máy tiệm</h2>
              <p className="wz-lead">
                Trợ lý kiểm tra bằng DNS của Windows và một DNS công cộng. Nếu công cộng đúng mà máy không thấy,
                router có thể đang bật DNS rebinding protection.
              </p>
              {dns ? (
                <div className={`wz-dns ${dns.publicMatches && dns.systemMatches ? 'ok' : 'warn'}`}>
                  <div>
                    <span>DNS Windows</span>
                    <b>{dns.system.join(', ') || 'Chưa thấy'}</b>
                  </div>
                  <div>
                    <span>DNS công cộng</span>
                    <b>{dns.public.join(', ') || 'Chưa thấy'}</b>
                  </div>
                  <p>{dns.message}</p>
                  {dns.rebindingSuspected && (
                    <div className="wz-note">
                      Cách xử lý trong phạm vi máy này: tắt DNS rebinding protection cho tên miền trên router (nếu bạn
                      quản lý router), hoặc dùng Windows Hotspot và đổi DNS của máy admin. Trợ lý không tự sửa router.
                    </div>
                  )}
                </div>
              ) : (
                <div className="wz-wait"><Loader2 size={18} className="spin" /> Đang kiểm tra DNS…</div>
              )}
              <div className="wz-actions">
                <button className="wz-btn ghost" onClick={() => setStep(4)}><ArrowLeft size={16} /> Quay lại</button>
                <button className="wz-btn" onClick={() => void doDns()} disabled={busy}>
                  <RefreshCw size={15} /> Kiểm tra lại
                </button>
                <button className="wz-btn gold" onClick={doStart} disabled={busy}>
                  Tiếp tục cấp chứng chỉ <ArrowRight size={16} />
                </button>
              </div>
            </section>
          )}

          {step === 6 && (
            <section className="wz-pane">
              <div className="wz-kicker">Bước 6</div>
              <h2>Đang thiết lập HTTPS</h2>
              <p className="wz-lead">
                Trợ lý thử bằng môi trường staging trước, sau đó xin chứng chỉ thật. Không đóng cửa sổ này trong khi chờ.
              </p>
              <div className="wz-progress">
                <div className="wz-progress-bar"><i style={{ width: `${progress?.percent ?? 5}%` }} /></div>
                <div className="wz-progress-row">
                  <span className="wz-badge">Bước hiện tại</span>
                  <b>{progress?.message ?? 'Đang chuẩn bị…'}</b>
                </div>
                <div className="wz-progress-steps">
                  <span className={progress && progress.percent >= 30 ? 'done' : ''}>TXT DuckDNS</span>
                  <span className={progress && progress.percent >= 55 ? 'done' : ''}>Staging</span>
                  <span className={progress && progress.percent >= 90 ? 'done' : ''}>Chứng chỉ thật</span>
                </div>
              </div>
              {busy && <div className="wz-wait"><Loader2 size={18} className="spin" /> Quá trình có thể mất 30–90 giây…</div>}
              {https?.error && <div className="wz-error"><TriangleAlert size={16} /> {https.error}</div>}
              <div className="wz-actions">
                <button className="wz-btn ghost" onClick={() => setStep(5)} disabled={busy}><ArrowLeft size={16} /> Quay lại</button>
                {!busy && https?.error && (
                  <button className="wz-btn gold" onClick={doStart}><RefreshCw size={15} /> Thử lại</button>
                )}
              </div>
            </section>
          )}

          {step === 7 && (
            <section className="wz-pane">
              <div className="wz-success-icon"><CheckCircle2 size={34} /></div>
              <div className="wz-kicker">Hoàn tất</div>
              <h2>HTTPS đã sẵn sàng</h2>
              <p className="wz-lead">Mở địa chỉ này trên iPhone cùng Wi-Fi. Mã QR bên dưới dùng để thử ngay.</p>
              <div className="wz-url">
                <span>{https?.accessUrls?.[0] ?? init?.accessUrl ?? ''}</span>
                <button
                  className="wz-icon"
                  onClick={() => {
                    const url = https?.accessUrls?.[0] ?? init?.accessUrl ?? '';
                    if (url) void navigator.clipboard.writeText(url);
                  }}
                  title="Sao chép"
                >
                  <Copy size={15} />
                </button>
              </div>
              <div className="wz-success-grid">
                <div><b>Hạn chứng chỉ</b><span>{https?.daysLeft != null ? `${https.daysLeft} ngày` : '—'}</span></div>
                <div><b>Tên miền</b><span>{https?.domain ?? init?.domain ?? '—'}</span></div>
                <div><b>IP LAN</b><span>{ip || init?.selectedIp || '—'}</span></div>
              </div>
              <button className="wz-btn" onClick={() => setShowQr((v) => !v)}>
                <QrCode size={16} /> {showQr ? 'Ẩn mã QR' : 'Kiểm tra từ điện thoại'}
              </button>
              {showQr && qr && <img className="wz-qr" src={qr} alt="QR truy cập Customer Web" />}
              <div className="wz-actions">
                <button className="wz-btn ghost" onClick={() => void window.hhWizard.openMain()}>
                  <MonitorSmartphone size={16} /> Mở ứng dụng chính
                </button>
                <button className="wz-btn gold" onClick={() => setStep(0)}><RefreshCw size={15} /> Thiết lập lại</button>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
