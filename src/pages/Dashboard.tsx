import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CalendarRange,
  CheckCircle2,
  Clock3,
  Database,
  HardDrive,
  Images,
  Inbox,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  Wifi,
} from 'lucide-react';
import type { DashboardStats } from '../../electron/shared/types';
import { formatPhone } from '../../electron/shared/phone';
import { ActivityChart } from '../components/Chart';
import { Avatar, ErrorBanner, Modal, Segmented } from '../components/ui';
import { useApp } from '../lib/state';
import { fmtBytes, fmtDate, fmtNumber, greeting, isoDay, timeAgo } from '../lib/format';

type Range = '7' | '30' | '90' | 'week' | 'month' | 'custom';
type Granularity = 'day' | 'week' | 'month';

export function DashboardPage() {
  const { stats, statsVersion, navigate, refreshStats, toast } = useApp();
  const [range, setRange] = useState<Range>('30');
  const [data, setData] = useState<DashboardStats>(stats);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [customRange, setCustomRange] = useState<{ from: string; to: string } | null>(null);
  const [from, setFrom] = useState(isoDay(new Date(Date.now() - 29 * 86400000)));
  const [to, setTo] = useState(isoDay(new Date()));
  const loadSeq = useRef(0);

  const load = async (opts?: { days?: number; from?: string; to?: string }) => {
    const id = ++loadSeq.current;
    setLoading(true);
    setLoadError(null);
    try {
      const next = await window.hh.app.dashboard(opts);
      if (id === loadSeq.current) setData(next);
    } catch (err) {
      if (id === loadSeq.current) {
        setLoadError((err as Error).message);
        toast('error', (err as Error).message, 'Không tải được tổng quan');
      }
    } finally {
      if (id === loadSeq.current) setLoading(false);
    }
  };

  useEffect(() => {
    setData(stats);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (range === 'custom') {
      if (customRange) {
        void load({
          from: new Date(`${customRange.from}T00:00:00`).toISOString(),
          to: new Date(`${customRange.to}T23:59:59`).toISOString(),
        });
      }
      return;
    }
    const days = range === 'week' ? 84 : range === 'month' ? 365 : Number(range);
    void load({ days });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, customRange, statsVersion]);

  const granularity: Granularity = range === 'week' ? 'week' : range === 'month' ? 'month' : 'day';
  const series = aggregateSeries(data.series, granularity);
  const totalPhotos = series.reduce((s, d) => s + d.photos, 0);
  const totalSubs = series.reduce((s, d) => s + d.submissions, 0);
  const storagePct = data.storage.totalBytes
    ? Math.min(100, Math.round(((data.storage.totalBytes - data.storage.freeBytes) / data.storage.totalBytes) * 100))
    : 0;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>{greeting()}, quản trị viên</h2>
          <p>
            Hôm nay tiệm đã nhận <b style={{ color: 'var(--ink)' }}>{fmtNumber(data.photosToday)} ảnh</b> từ{' '}
            {fmtNumber(data.submissionsToday)} lượt gửi.
          </p>
        </div>
        <div className="page-actions">
          <button className="btn" onClick={() => void refreshStats()} title="Làm mới số liệu">
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> Làm mới
          </button>
          <button className="btn btn-gold" onClick={() => navigate('qr')}>
            <QrCode size={16} /> Tạo bảng QR
          </button>
        </div>
      </div>

      {loadError && <ErrorBanner message={`Không tải được số liệu mới nhất: ${loadError}`} onRetry={() => void load()} />}

      <div className="grid grid-4" style={{ marginBottom: 18 }}>
        <div className="kpi">
          <div className="kpi-top">
            <div className="kpi-icon gold">
              <Images />
            </div>
            <span className="trend">
              <ArrowUpRight size={13} /> +{fmtNumber(data.photosToday)} hôm nay
            </span>
          </div>
          <div className="kpi-value">{fmtNumber(data.photosTotal)}</div>
          <div className="kpi-label">Ảnh đã nhận</div>
          <div className="kpi-meta">
            <Sparkles size={12} /> {fmtNumber(totalPhotos)} ảnh trong kỳ đã chọn
          </div>
        </div>
        <div className="kpi">
          <div className="kpi-top">
            <div className="kpi-icon">
              <Inbox />
            </div>
            <span className="trend">
              <ArrowUpRight size={13} /> +{fmtNumber(data.submissionsToday)} hôm nay
            </span>
          </div>
          <div className="kpi-value">{fmtNumber(data.submissionsTotal)}</div>
          <div className="kpi-label">Lượt gửi ảnh</div>
          <div className="kpi-meta">
            <Clock3 size={12} /> {fmtNumber(data.pending)} lượt cần xử lý
          </div>
        </div>
        <div className="kpi">
          <div className="kpi-top">
            <div className="kpi-icon">
              <Users />
            </div>
            <span className="trend">
              <ArrowUpRight size={13} /> +{fmtNumber(data.newCustomers)} trong kỳ
            </span>
          </div>
          <div className="kpi-value">{fmtNumber(data.customersTotal)}</div>
          <div className="kpi-label">Khách hàng</div>
          <div className="kpi-meta">
            <CheckCircle2 size={12} /> {fmtNumber(data.returningCustomers)} khách quay lại
          </div>
        </div>
        <div className="kpi">
          <div className="kpi-top">
            <div className="kpi-icon">
              <HardDrive />
            </div>
            <span className={`pill ${data.storage.lowSpace ? 'danger' : 'success'}`} style={{ height: 22 }}>
              {data.storage.lowSpace ? 'Sắp đầy' : 'Ổn định'}
            </span>
          </div>
          <div className="kpi-value">{fmtBytes(data.storage.photoBytes)}</div>
          <div className="kpi-label">Dung lượng ảnh</div>
          <div className="kpi-meta">
            <Database size={12} /> Còn trống {fmtBytes(data.storage.freeBytes)}
          </div>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.7fr) minmax(0, 1fr)', marginBottom: 18 }}>
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">
                Nhịp tiếp nhận ảnh <span className="pill gold" style={{ height: 21 }}>{fmtNumber(totalSubs)} lượt</span>
              </div>
              <div className="card-sub">
                Số ảnh và số lượt gửi theo {granularity === 'day' ? 'ngày' : granularity === 'week' ? 'tuần' : 'tháng'}
              </div>
            </div>
            <div className="row">
              <Segmented
                value={range}
                onChange={(v) => {
                  if (v === 'custom') {
                    setCustomOpen(true);
                    return;
                  }
                  setRange(v);
                }}
                options={[
                  { value: '7', label: '7 ngày' },
                  { value: '30', label: '30 ngày' },
                  { value: '90', label: '90 ngày' },
                  { value: 'week', label: 'Tuần' },
                  { value: 'month', label: 'Tháng' },
                  { value: 'custom', label: <CalendarRange size={13} /> },
                ]}
              />
            </div>
          </div>
          <div className="card-body">
            {loading && <div className="skeleton" style={{ height: 250 }} />}
            {!loading && <ActivityChart data={series} mode={granularity} />}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Trạng thái hệ thống</div>
              <div className="card-sub">Cập nhật trực tiếp</div>
            </div>
            <span className={`status-dot ${data.network.serverRunning ? '' : 'off'}`} />
          </div>
          <div className="card-body">
            <div className="status-list">
              <div className="status-line">
                <Wifi size={15} style={{ color: 'var(--muted)' }} />
                <span>Customer Web</span>
                <b>{data.network.serverRunning ? 'Đang chạy' : 'Ngoại tuyến'}</b>
              </div>
              <div className="status-line">
                {data.network.httpsSecure ? (
                  <ShieldCheck size={15} style={{ color: 'var(--success)' }} />
                ) : (
                  <ShieldAlert size={15} style={{ color: 'var(--gold)' }} />
                )}
                <span>HTTPS</span>
                <b>{data.network.httpsSecure ? `Hợp lệ${data.network.certDaysLeft != null ? ` · ${data.network.certDaysLeft} ngày` : ''}` : 'Chưa hợp lệ'}</b>
              </div>
              <div className="status-line">
                <Wifi size={15} style={{ color: 'var(--muted)' }} />
                <span>Địa chỉ LAN</span>
                <b>{data.network.lanIps[0] ?? 'Chưa kết nối'}</b>
              </div>
              <div className="status-line">
                <RefreshCw size={15} style={{ color: 'var(--muted)' }} />
                <span>Đồng bộ thư viện</span>
                <b>{data.sync.running ? 'Đang quét…' : data.sync.lastRunAt ? timeAgo(data.sync.lastRunAt) : 'Chưa chạy'}</b>
              </div>
            </div>
            <div className="divider" />
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-sm" style={{ flex: 1 }} onClick={() => navigate('settings')}>
                Cài đặt hệ thống
              </button>
              <button
                className="btn btn-sm"
                onClick={() =>
                  navigator.clipboard.writeText(data.network.accessUrls[0] ?? '').then(() => toast('success', 'Đã sao chép địa chỉ truy cập.'))
                }
              >
                Sao chép link
              </button>
            </div>
            {!data.network.httpsSecure && (
              <div className="warn-box" style={{ marginTop: 14 }}>
                <ShieldAlert size={15} />
                <span>iPhone sẽ cảnh báo chứng chỉ. Thiết lập tên miền và Let's Encrypt trong Cài đặt → HTTPS.</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-3">
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Hoạt động gần đây</div>
              <div className="card-sub">Những việc vừa diễn ra trong tiệm</div>
            </div>
            <button className="icon-btn" onClick={() => navigate('notifications')} title="Xem thông báo">
              <ArrowUpRight size={16} />
            </button>
          </div>
          <div className="card-body">
            {data.recent.length === 0 && <div className="notice">Chưa có hoạt động nào.</div>}
            <div className="timeline">
              {data.recent.slice(0, 6).map((item) => (
                <div className="timeline-item" key={item.id}>
                  <div className="tl-icon">
                    {item.type.startsWith('upload') ? <Images size={15} /> : item.type.startsWith('sync') ? <RefreshCw size={15} /> : <CheckCircle2 size={15} />}
                  </div>
                  <div>
                    <b>{item.message}</b>
                    <span>{timeAgo(item.createdAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Khách nổi bật</div>
              <div className="card-sub">Nhiều ảnh nhất trong thư viện</div>
            </div>
            <button className="btn btn-sm btn-ghost" onClick={() => navigate('customers')}>
              Tất cả
            </button>
          </div>
          <div className="card-body">
            {data.topCustomers.length === 0 && <div className="notice">Chưa có dữ liệu khách hàng.</div>}
            <div className="top-list">
              {data.topCustomers.map((c, i) => (
                <div className="top-item" key={c.id}>
                  <span className="rank">{String(i + 1).padStart(2, '0')}</span>
                  <Avatar name={c.name} />
                  <div style={{ minWidth: 0 }}>
                    <b>{c.name}</b>
                    <span style={{ display: 'block' }}>{formatPhone(c.phone)}</span>
                  </div>
                  <span className="num">{fmtNumber(c.photoCount)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Dung lượng lưu trữ</div>
              <div className="card-sub" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 260 }} title={data.storage.root}>
                {data.storage.root}
              </div>
            </div>
            <div className="ring" style={{ '--p': storagePct } as React.CSSProperties}>
              <b>{storagePct}%</b>
            </div>
          </div>
          <div className="card-body">
            <div className="storage-bar">
              <i style={{ width: `${storagePct}%` }} />
            </div>
            <div className="kv-list" style={{ marginTop: 8 }}>
              <div className="row">
                <span>Ảnh đã lưu</span>
                <b>{fmtBytes(data.storage.photoBytes)}</b>
              </div>
              <div className="row">
                <span>Còn trống</span>
                <b>{fmtBytes(data.storage.freeBytes)}</b>
              </div>
              <div className="row">
                <span>Tổng dung lượng ổ</span>
                <b>{fmtBytes(data.storage.totalBytes)}</b>
              </div>
              <div className="row">
                <span>Ảnh trùng nội dung</span>
                <b>{fmtNumber(data.duplicates)}</b>
              </div>
            </div>
            {data.storage.lowSpace && (
              <div className="warn-box danger" style={{ marginTop: 12 }}>
                <ShieldAlert size={15} />
                <span>Dung lượng sắp đầy. Hãy chọn ổ đĩa khác hoặc dọn thùng rác.</span>
              </div>
            )}
            <div style={{ marginTop: 12 }}>
              <button className="btn btn-sm" onClick={() => navigate('settings')}>
                Đổi thư mục lưu
              </button>
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        title="Chọn khoảng thời gian"
        description="Thống kê theo ngày nhận ảnh"
        width="narrow"
        footer={
          <>
            <button className="btn" onClick={() => setCustomOpen(false)}>
              Huỷ
            </button>
            <button
              className="btn btn-primary"
              onClick={() => {
                setCustomRange({ from, to });
                setRange('custom');
                setCustomOpen(false);
              }}
            >
              Áp dụng
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>Từ ngày</label>
            <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="field">
            <label>Đến ngày</label>
            <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
      </Modal>
    </div>
  );
}

function aggregateSeries(
  series: { date: string; photos: number; submissions: number }[],
  mode: Granularity,
): { date: string; photos: number; submissions: number }[] {
  if (mode === 'day') return series;
  const map = new Map<string, { date: string; photos: number; submissions: number }>();
  for (const point of series) {
    const d = new Date(`${point.date}T00:00:00`);
    let key: string;
    if (mode === 'week') {
      const shift = (d.getDay() + 6) % 7;
      d.setDate(d.getDate() - shift);
      key = isoDay(d);
    } else {
      key = `${point.date.slice(0, 7)}-01`;
    }
    const current = map.get(key) ?? { date: key, photos: 0, submissions: 0 };
    current.photos += point.photos;
    current.submissions += point.submissions;
    map.set(key, current);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}
