import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileText,
  ImagePlus,
  Info,
  Loader2,
  Plus,
  QrCode,
  Save,
  Trash2,
  Wifi,
} from 'lucide-react';
import type { AppSettings, NetworkInfo } from '../../electron/shared/types';
import type { QrPayload } from '../../electron/shared/api';
import { useApp } from '../lib/state';
import { Wordmark } from '../components/Wordmark';
import { Spinner } from '../components/ui';

export function QrStudioPage() {
  const { settings, brand, applySettings, toast, stats } = useApp();
  const [draft, setDraft] = useState(settings.qr);
  const [payload, setPayload] = useState<QrPayload | null>(null);
  const [network, setNetwork] = useState<NetworkInfo>(stats.network);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadPayload = async () => {
    try {
      const [p, n] = await Promise.all([window.hh.qr.data(), window.hh.network.info()]);
      setPayload(p);
      setNetwork(n);
      setLoadError(null);
    } catch (err) {
      setLoadError((err as Error).message);
    }
  };

  useEffect(() => {
    void loadPayload();
  }, []);

  useEffect(() => {
    setDraft(settings.qr);
  }, [settings.qr]);

  useEffect(() => {
    setNetwork(stats.network);
    if (payload && stats.network.primaryUrl && payload.accessUrl !== stats.network.primaryUrl) {
      void loadPayload();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats.network.primaryUrl, stats.network.httpsSecure]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(settings.qr), [draft, settings.qr]);
  const accessUrl = payload?.accessUrl ?? network.primaryUrl;

  const save = async (silent = false) => {
    setSaving(true);
    try {
      const next = await window.hh.settings.update({ qr: draft });
      applySettings(next);
      await loadPayload();
      if (!silent) toast('success', 'Đã lưu bảng QR. Mã QR đã được cập nhật.');
      if (!draft.ssid.trim() && !silent) toast('info', 'Chưa nhập Wi-Fi — mã QR Wi-Fi sẽ trống.');
      return true;
    } catch (err) {
      toast('error', (err as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const ensureSaved = async () => {
    if (dirty) return save(true);
    return true;
  };

  const exportAs = async (kind: 'png' | 'pdf') => {
    if (!(await ensureSaved())) return;
    setExporting(kind);
    try {
      const res = kind === 'png' ? await window.hh.qr.exportPng() : await window.hh.qr.exportPdf();
      if (res.message) toast(res.ok === false ? 'error' : 'success', res.message);
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setExporting(null);
    }
  };

  const setQr = (patch: Partial<AppSettings['qr']>) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>QR & bảng hướng dẫn</h2>
          <p>Khách quét Wi-Fi, quét trang gửi ảnh và làm theo 4 bước — không cần cài ứng dụng.</p>
        </div>
        <div className="page-actions">
          <button className="btn" onClick={() => void exportAs('png')} disabled={!!exporting}>
            {exporting === 'png' ? <Spinner /> : <Download size={15} />} PNG
          </button>
          <button className="btn" onClick={() => void exportAs('pdf')} disabled={!!exporting}>
            {exporting === 'pdf' ? <Spinner /> : <FileText size={15} />} PDF
          </button>
          <button className="btn btn-gold" onClick={() => void save()} disabled={saving}>
            {saving ? <Spinner /> : <Save size={15} />} Lưu
          </button>
        </div>
      </div>

      {loadError && (
        <div className="warn-box danger" style={{ marginBottom: 16 }}>
          <AlertTriangle size={16} />
          <span style={{ flex: 1 }}>Không tải được dữ liệu QR: {loadError}</span>
          <button className="btn btn-sm" onClick={() => void loadPayload()}>
            Thử lại
          </button>
        </div>
      )}

      {!network.httpsSecure && (
        <div className="warn-box danger" style={{ marginBottom: 16 }}>
          <AlertTriangle size={16} />
          <span>
            Chưa có HTTPS hợp lệ. iPhone/Safari sẽ cảnh báo chứng chỉ khi quét mã. Hãy thiết lập tên miền + Let's Encrypt trong{' '}
            <b>Cài đặt → HTTPS</b> trước khi in bảng cho khách.
          </span>
        </div>
      )}
      {!draft.ssid.trim() && (
        <div className="warn-box" style={{ marginBottom: 16 }}>
          <Wifi size={16} />
          <span>Chưa nhập tên Wi-Fi. Mã QR “Kết nối Wi-Fi” sẽ để trống cho đến khi bạn điền SSID.</span>
        </div>
      )}

      <div className="qr-layout">
        <div className="qr-form">
          <div className="setting-block">
            <div className="setting-block-head">
              <div>
                <h3>Nội dung bảng</h3>
                <p>Tiêu đề và hướng dẫn hiển thị trên bảng in</p>
              </div>
            </div>
            <div className="setting-block-body">
              <div className="field">
                <label>Tiêu đề</label>
                <input
                  className="input"
                  placeholder={`Gửi ảnh cho ${brand.full}`}
                  value={draft.title}
                  maxLength={80}
                  onChange={(e) => setQr({ title: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Mô tả ngắn</label>
                <input className="input" value={draft.subtitle} maxLength={140} onChange={(e) => setQr({ subtitle: e.target.value })} />
              </div>
              <div className="field">
                <label>Dòng giới thiệu (eyebrow)</label>
                <input className="input" value={draft.eyebrow} maxLength={80} onChange={(e) => setQr({ eyebrow: e.target.value })} />
              </div>
              <div className="field">
                <label>Ba điểm nổi bật</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {draft.perks.map((perk, index) => (
                    <div key={index} className="row" style={{ alignItems: 'stretch' }}>
                      <span className="pill gold" style={{ width: 26, justifyContent: 'center', padding: 0, flex: '0 0 26px' }}>
                        {index + 1}
                      </span>
                      <input
                        className="input"
                        style={{ flex: '0 0 38%' }}
                        value={perk.title}
                        maxLength={60}
                        placeholder="Tiêu đề"
                        onChange={(e) =>
                          setQr({
                            perks: draft.perks.map((item, i) => (i === index ? { ...item, title: e.target.value } : item)),
                          })
                        }
                      />
                      <input
                        className="input"
                        value={perk.text}
                        maxLength={120}
                        placeholder="Mô tả"
                        onChange={(e) =>
                          setQr({
                            perks: draft.perks.map((item, i) => (i === index ? { ...item, text: e.target.value } : item)),
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
              <div className="field">
                <label>Ghi chú chân bảng</label>
                <textarea
                  className="textarea"
                  rows={3}
                  value={draft.footerNote}
                  maxLength={300}
                  onChange={(e) => setQr({ footerNote: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Nhãn địa chỉ gửi ảnh</label>
                <input className="input" value={draft.accessLabel} maxLength={40} onChange={(e) => setQr({ accessLabel: e.target.value })} />
              </div>
              <div className="field">
                <label>Các bước hướng dẫn</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {draft.instructions.map((step, i) => (
                    <div key={i} className="row">
                      <span className="pill gold" style={{ width: 26, justifyContent: 'center', padding: 0 }}>
                        {i + 1}
                      </span>
                      <input
                        className="input"
                        value={step}
                        maxLength={140}
                        onChange={(e) =>
                          setQr({ instructions: draft.instructions.map((s, idx) => (idx === i ? e.target.value : s)) })
                        }
                      />
                      {draft.instructions.length > 1 && (
                        <button
                          className="icon-btn"
                          style={{ width: 32, height: 32 }}
                          onClick={() => setQr({ instructions: draft.instructions.filter((_, idx) => idx !== i) })}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                  {draft.instructions.length < 6 && (
                    <button
                      className="btn btn-sm btn-ghost"
                      style={{ alignSelf: 'flex-start' }}
                      onClick={() => setQr({ instructions: [...draft.instructions, ''] })}
                    >
                      <Plus size={14} /> Thêm bước
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="setting-block">
            <div className="setting-block-head">
              <div>
                <h3>
                  <Wifi size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                  Wi-Fi của tiệm
                </h3>
                <p>Dùng để tạo mã QR kết nối nhanh</p>
              </div>
            </div>
            <div className="setting-block-body">
              <div className="field">
                <label>Tên Wi-Fi (SSID)</label>
                <input className="input" placeholder="Ví dụ: Studio An" value={draft.ssid} maxLength={64} onChange={(e) => setQr({ ssid: e.target.value })} />
              </div>
              <div className="form-grid">
                <div className="field">
                  <label>Mật khẩu</label>
                  <input
                    className="input"
                    type="text"
                    placeholder="Mật khẩu Wi-Fi"
                    value={draft.password}
                    maxLength={128}
                    onChange={(e) => setQr({ password: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Bảo mật</label>
                  <select className="select" value={draft.security} onChange={(e) => setQr({ security: e.target.value as never })}>
                    <option value="WPA">WPA / WPA2 / WPA3</option>
                    <option value="WEP">WEP</option>
                    <option value="nopass">Không mật khẩu</option>
                  </select>
                </div>
              </div>
              <div className="info-box">
                <Info size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                Mã QR chỉ chứa thông tin Wi-Fi và địa chỉ trang gửi ảnh. Không có dữ liệu khách hàng nào trong mã.
              </div>
            </div>
          </div>

          <div className="setting-block">
            <div className="setting-block-head">
              <div>
                <h3>Nhận diện</h3>
                <p>Logo và màu nhấn trên bảng in</p>
              </div>
            </div>
            <div className="setting-block-body">
              <div className="field">
                <label>Dòng studio trên đầu bảng</label>
                <div className="form-grid">
                  <input
                    className="input"
                    value={draft.studioTitle}
                    maxLength={60}
                    placeholder="Photo studio"
                    onChange={(e) => setQr({ studioTitle: e.target.value })}
                  />
                  <input
                    className="input"
                    value={draft.studioSubtitle}
                    maxLength={80}
                    placeholder="Nhận ảnh trực tuyến"
                    onChange={(e) => setQr({ studioSubtitle: e.target.value })}
                  />
                </div>
              </div>
              <div className="setting-row">
                <div className="sr-text">
                  <b>Logo của tiệm</b>
                  <span>PNG/JPG, nền trong suốt càng tốt. Logo đặt ở góc bảng, không che mã QR.</span>
                </div>
                <div className="row">
                  {draft.logoDataUrl && <img src={draft.logoDataUrl} alt="logo" style={{ width: 42, height: 42, objectFit: 'contain', borderRadius: 8, background: '#fff' }} />}
                  <button
                    className="btn btn-sm"
                    onClick={async () => {
                      const data = await window.hh.qr.saveLogo();
                      if (data) {
                        setQr({ logoDataUrl: data });
                        await loadPayload();
                        toast('success', 'Đã cập nhật logo.');
                      }
                    }}
                  >
                    <ImagePlus size={14} /> Chọn logo
                  </button>
                  {draft.logoDataUrl && (
                    <button
                      className="icon-btn"
                      style={{ width: 32, height: 32 }}
                      onClick={async () => {
                        setQr({ logoDataUrl: null });
                        const next = await window.hh.settings.update({ qr: { logoDataUrl: null } });
                        applySettings(next);
                        await loadPayload();
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
              <div className="setting-row">
                <div className="sr-text">
                  <b>Màu nhấn</b>
                  <span>Dùng cho thẻ QR truy cập và các chi tiết nhỏ</span>
                </div>
                <div className="row">
                  {['#F5C242', '#FFB020', '#E7A62B', '#C9A227', '#8FAE7B', '#4F7CAC'].map((color) => (
                    <button
                      key={color}
                      title={color}
                      onClick={() => setQr({ accent: color })}
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 8,
                        background: color,
                        border: draft.accent === color ? '2px solid var(--ink)' : '2px solid transparent',
                        boxShadow: '0 0 0 1px var(--line)',
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="setting-block-foot">
              <span className="notice" style={{ marginRight: 'auto' }}>
                Tên thương hiệu lấy từ Cài đặt → Thương hiệu.
              </span>
              <button className="btn btn-primary" onClick={() => void save()} disabled={!dirty || saving}>
                {saving ? <Spinner /> : <Save size={15} />} Lưu thay đổi
              </button>
            </div>
          </div>
        </div>

        <div>
          <div className="poster-stage" style={{ position: 'sticky', top: 0 }}>
            <div className="poster">
              <div className="poster-head">
                <Wordmark name={brand.name} size={34} />
                <div className="studio">
                  {draft.studioTitle}
                  <br />
                  {draft.studioSubtitle}
                </div>
              </div>
              <div className="poster-main">
                <div className="poster-eyebrow">{draft.eyebrow}</div>
                <h1>{draft.title || `Gửi ảnh cho ${brand.full}`}</h1>
                <p className="lead">{draft.subtitle || 'Kết nối Wi-Fi và quét mã để gửi ảnh cho tiệm. Ảnh được giữ nguyên chất lượng gốc.'}</p>
                <div className="poster-cards">
                  <div className="poster-card">
                    <span className="step">BƯỚC 01</span>
                    <h2>Kết nối Wi-Fi</h2>
                    <span className="sub">Quét bằng Camera điện thoại</span>
                    <div className="poster-qr">
                      {payload?.wifiQr ? <img src={payload.wifiQr} alt="QR Wi-Fi" /> : <div className="qr-missing">Chưa thiết lập Wi-Fi cho mã QR</div>}
                    </div>
                    <div className="poster-chip">{draft.ssid || 'Chưa thiết lập Wi-Fi'}</div>
                  </div>
                  <div className="poster-card gold" style={{ background: draft.accent, borderColor: draft.accent }}>
                    <span className="step">BƯỚC 02</span>
                    <h2>Truy cập trang gửi ảnh</h2>
                    <span className="sub">Quét hoặc mở đường dẫn bên dưới</span>
                    <div className="poster-qr">{payload?.accessQr ? <img src={payload.accessQr} alt="QR trang gửi ảnh" /> : <div className="qr-missing">Đang tạo mã…</div>}</div>
                    <div className="poster-chip">{accessUrl}</div>
                  </div>
                </div>
                <div className="poster-perks">
                  {draft.perks.map((perk, index) => (
                    <div key={index}>
                      <b>{perk.title}</b>
                      <span>{perk.text}</span>
                    </div>
                  ))}
                </div>
                <div className="poster-steps">
                  {draft.instructions.map((text, i) => (
                    <div key={i}>
                      <i>{i + 1}</i>
                      <span>{text}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="poster-foot">
                <div style={{ whiteSpace: 'pre-line' }}>{draft.footerNote}</div>
                <div style={{ textAlign: 'right' }}>
                  <small>{draft.accessLabel}</small>
                  <b>{accessUrl}</b>
                </div>
              </div>
            </div>
          </div>
          <div className="row" style={{ marginTop: 14, justifyContent: 'center', color: 'var(--muted)', fontSize: 11 }}>
            <QrCode size={14} />
            Bản xem trước · Kích thước in A4
            {dirty && <span className="pill gold">Có thay đổi chưa lưu</span>}
            {saving && (
              <span className="row">
                <Loader2 size={13} className="spin" /> Đang lưu
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
