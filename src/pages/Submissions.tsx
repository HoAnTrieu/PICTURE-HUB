import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronRight,
  FolderOpen,
  Images,
  Inbox,
  Maximize2,
  MessageSquare,
  RefreshCw,
  Search,
  StickyNote,
} from 'lucide-react';
import type { Customer, Photo, SubmissionPage, SubmissionStatus, SubmissionSummary } from '../../electron/shared/types';
import { useApp } from '../lib/state';
import { fmtBytes, fmtDate, fmtDateTime, fmtNumber, fmtTime, statusLabel, timeAgo } from '../lib/format';
import { formatPhone } from '../../electron/shared/phone';
import { Drawer, EmptyState, ErrorBanner, Modal, Segmented, Spinner, StatusPill } from '../components/ui';

type StatusTab = SubmissionStatus | 'all';

export function SubmissionsPage() {
  const { statsVersion, globalSearch, focusSubmission, setFocusSubmission, toast, navigate } = useApp();
  const [search, setSearch] = useState(globalSearch);
  const [debounced, setDebounced] = useState(globalSearch);
  const [status, setStatus] = useState<StatusTab>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<SubmissionPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<SubmissionSummary | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [note, setNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [viewer, setViewer] = useState<Photo | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignSearch, setAssignSearch] = useState('');
  const [assignList, setAssignList] = useState<Customer[]>([]);
  const [assignTarget, setAssignTarget] = useState<Customer | null>(null);
  const [assigning, setAssigning] = useState(false);
  const noteTimer = useRef<number | null>(null);
  const detailAliveRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (noteTimer.current) window.clearTimeout(noteTimer.current);
    },
    [],
  );

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(search.trim()), 320);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (globalSearch) setSearch(globalSearch);
  }, [globalSearch]);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const page = await window.hh.submissions.list({
        search: debounced || undefined,
        status,
        from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
        to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
        limit: 100,
        offset: 0,
      });
      setData(page);
    } catch (err) {
      setLoadError((err as Error).message);
      toast('error', (err as Error).message, 'Không tải được lượt gửi');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, status, from, to, statsVersion]);

  const openDetail = async (id: number) => {
    detailAliveRef.current = id;
    setSelectedId(id);
    setDetail(null);
    setPhotos([]);
    setNote('');
    try {
      const [sub, list] = await Promise.all([window.hh.submissions.get(id), window.hh.submissions.photos(id)]);
      if (detailAliveRef.current !== id) return;
      setDetail(sub);
      setPhotos(list);
      setNote(sub?.note ?? '');
    } catch (err) {
      if (detailAliveRef.current === id) toast('error', (err as Error).message);
    }
  };

  useEffect(() => {
    if (focusSubmission) {
      void openDetail(focusSubmission);
      setFocusSubmission(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSubmission]);

  const changeStatus = async (next: SubmissionStatus) => {
    if (!detail) return;
    await window.hh.submissions.setStatus(detail.id, next);
    if (detailAliveRef.current === detail.id) setDetail({ ...detail, status: next });
    setData((d) => (d ? { ...d, items: d.items.map((s) => (s.id === detail.id ? { ...s, status: next } : s)) } : d));
    toast('success', `Đã chuyển sang “${statusLabel(next)}”.`);
  };

  const saveNote = async (value = note) => {
    if (!detail) return;
    setSavingNote(true);
    try {
      await window.hh.submissions.setNote(detail.id, value);
      if (detailAliveRef.current === detail.id) setDetail({ ...detail, note: value });
      setData((d) => (d ? { ...d, items: d.items.map((s) => (s.id === detail.id ? { ...s, note: value } : s)) } : d));
    } finally {
      setSavingNote(false);
    }
  };

  const scheduleNote = (value: string) => {
    setNote(value);
    if (noteTimer.current) window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => void saveNote(value), 900);
  };

  useEffect(() => {
    if (!assignOpen) return;
    const t = window.setTimeout(async () => {
      const res = await window.hh.customers.list({ search: assignSearch.trim() || undefined, limit: 30, offset: 0 });
      setAssignList(res.items);
    }, 250);
    return () => window.clearTimeout(t);
  }, [assignOpen, assignSearch]);

  const assignCustomer = async () => {
    if (!detail || !assignTarget) return;
    setAssigning(true);
    try {
      const updated = await window.hh.submissions.assign(detail.id, assignTarget.id);
      if (detailAliveRef.current === detail.id) setDetail(updated);
      setData((d) => (d ? { ...d, items: d.items.map((s) => (s.id === updated.id ? updated : s)) } : d));
      setAssignOpen(false);
      setAssignTarget(null);
      toast('success', `Đã gán lượt gửi cho ${assignTarget.name}.`);
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setAssigning(false);
    }
  };

  const counts = data?.counts ?? { all: 0, new: 0, processing: 0, done: 0 };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Lượt gửi ảnh</h2>
          <p>{fmtNumber(data?.total ?? 0)} lượt gửi · {fmtNumber(counts.new)} lượt mới cần xử lý</p>
        </div>
        <div className="page-actions">
          <button className="btn" onClick={() => void load()}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> Làm mới
          </button>
        </div>
      </div>

      {loadError && <ErrorBanner message={loadError} onRetry={() => void load()} />}

      <div className="card">
        <div className="card-body" style={{ paddingBottom: 14 }}>
          <div className="toolbar">
            <div className="input-wrap search" style={{ maxWidth: 380 }}>
              <Search />
              <input
                className="input"
                placeholder="Tìm theo tên, SĐT, mã lượt, ghi chú…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="row" style={{ gap: 6 }}>
              <CalendarDays size={15} style={{ color: 'var(--muted)' }} />
              <input className="input" type="date" style={{ width: 150, height: 38 }} value={from} onChange={(e) => setFrom(e.target.value)} />
              <span style={{ color: 'var(--muted)' }}>→</span>
              <input className="input" type="date" style={{ width: 150, height: 38 }} value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            {(from || to) && (
              <button className="btn btn-sm btn-ghost" onClick={() => { setFrom(''); setTo(''); }}>
                Xoá lọc
              </button>
            )}
          </div>
          <div className="tabs" style={{ marginTop: 14, marginBottom: 0 }}>
            {(
              [
                ['all', 'Tất cả', counts.all],
                ['new', 'Mới', counts.new],
                ['processing', 'Đang xử lý', counts.processing],
                ['done', 'Hoàn thành', counts.done],
              ] as [StatusTab, string, number][]
            ).map(([key, label, count]) => (
              <button key={key} className={status === key ? 'active' : ''} onClick={() => setStatus(key)}>
                {label} <span className="count">{count}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        {loading && !data ? (
          <div style={{ padding: 20 }}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton" style={{ height: 52, marginBottom: 8 }} />
            ))}
          </div>
        ) : data && data.items.length === 0 ? (
          <EmptyState
            icon={<Inbox size={24} />}
            title="Chưa có lượt gửi nào"
            description="Khi khách gửi ảnh qua Customer Web, lượt gửi sẽ xuất hiện ở đây ngay lập tức."
            action={
              <button className="btn btn-sm" onClick={() => navigate('qr')}>
                Tạo mã QR cho khách
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Lượt gửi</th>
                  <th>Khách hàng</th>
                  <th>Ảnh</th>
                  <th>Dung lượng</th>
                  <th>Thời gian</th>
                  <th>Trạng thái</th>
                  <th style={{ width: 52 }} />
                </tr>
              </thead>
              <tbody>
                {data?.items.map((s) => (
                  <tr key={s.id} onClick={() => void openDetail(s.id)} style={{ cursor: 'pointer' }}>
                    <td>
                      <div className="cell-main">{s.code}</div>
                      <div className="cell-sub">
                        {s.source === 'sync' ? 'Nhập từ thư mục' : s.source === 'import' ? 'Nhập thủ công' : 'Customer Web'}
                      </div>
                    </td>
                    <td>
                      <div className="cell-main">
                        {s.customerName || 'Chưa xác định chủ'}
                        {s.duplicateCount > 0 && <span className="pill gold" style={{ height: 20 }}>{s.duplicateCount} trùng</span>}
                      </div>
                      <div className="cell-sub">{s.customerPhone ? formatPhone(s.customerPhone) : 'Không có SĐT'}</div>
                    </td>
                    <td>
                      <span style={{ fontWeight: 700 }}>{fmtNumber(s.photoCount)}</span>
                    </td>
                    <td>{fmtBytes(s.totalBytes)}</td>
                    <td>
                      <div className="cell-main" style={{ fontWeight: 500 }}>{fmtTime(s.createdAt)}</div>
                      <div className="cell-sub">{fmtDate(s.createdAt)} · {timeAgo(s.createdAt)}</div>
                    </td>
                    <td>
                      <StatusPill status={s.status} />
                    </td>
                    <td>
                      <ChevronRight size={16} style={{ color: 'var(--muted)' }} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Drawer
        open={selectedId !== null}
        onClose={() => {
          if (noteTimer.current) window.clearTimeout(noteTimer.current);
          detailAliveRef.current = null;
          setSelectedId(null);
          setDetail(null);
          setPhotos([]);
          setNote('');
          setViewer(null);
          setAssignOpen(false);
          setAssignTarget(null);
          setAssignList([]);
        }}
        width="wide"
        title={detail?.customerName || 'Chi tiết lượt gửi'}
        description={detail ? `${detail.code} · ${fmtDateTime(detail.createdAt)}${detail.customerPhone ? ` · ${formatPhone(detail.customerPhone)}` : ''}` : 'Đang tải…'}
        footer={
          detail && (
            <>
              <button className="btn" onClick={() => void window.hh.submissions.revealFolder(detail.id)}>
                <FolderOpen size={15} /> Mở thư mục
              </button>
              <div style={{ flex: 1 }} />
              <button className="btn btn-primary" onClick={() => void changeStatus('done')} disabled={detail.status === 'done'}>
                Đánh dấu hoàn thành
              </button>
            </>
          )
        }
      >
        {!detail ? (
          <div className="loading-page">
            <Spinner size={22} /> Đang tải chi tiết…
          </div>
        ) : (
          <>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <Segmented
                value={detail.status}
                onChange={(v) => void changeStatus(v)}
                options={[
                  { value: 'new', label: 'Mới' },
                  { value: 'processing', label: 'Đang xử lý' },
                  { value: 'done', label: 'Hoàn thành' },
                ]}
              />
              <span className="pill gold">
                <Images size={13} /> {fmtNumber(detail.photoCount)} ảnh
              </span>
            </div>

            <div className="kv-list">
              <div className="row">
                <span>Khách hàng</span>
                <b>{detail.customerName || 'Chưa xác định'}</b>
              </div>
              <div className="row">
                <span>Số điện thoại</span>
                <b>{detail.customerPhone || '—'}</b>
              </div>
              <div className="row">
                <span>Dung lượng</span>
                <b>{fmtBytes(detail.totalBytes)}</b>
              </div>
              <div className="row">
                <span>Nhận lúc</span>
                <b>{fmtDateTime(detail.createdAt)}</b>
              </div>
              {detail.completedAt && (
                <div className="row">
                  <span>Hoàn thành lúc</span>
                  <b>{fmtDateTime(detail.completedAt)}</b>
                </div>
              )}
            </div>

            {!detail.customerId && (
              <div className="warn-box" style={{ marginTop: 14, alignItems: 'center' }}>
                <AlertTriangle size={15} />
                <span style={{ flex: 1 }}>Ảnh được nhập từ thư mục và chưa xác định chủ sở hữu.</span>
                <button className="btn btn-sm" onClick={() => setAssignOpen(true)}>
                  Gán khách hàng
                </button>
              </div>
            )}

            <div className="divider" />
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <div className="card-title" style={{ fontSize: 13 }}>
                <Images size={15} /> Ảnh trong lượt gửi
              </div>
              <span className="notice">Bấm ảnh để xem lớn</span>
            </div>
            {photos.length === 0 ? (
              <div className="notice">Chưa có ảnh nào được lưu.</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                {photos.map((p) => (
                  <button
                    key={p.id}
                    className="photo-tile"
                    style={{ aspectRatio: '1', border: 0, padding: 0 }}
                    onClick={() => setViewer(p)}
                  >
                    <img src={`hhmedia://thumb/${p.id}`} alt={p.fileName} loading="lazy" />
                    <span className="ph-meta" style={{ opacity: 1, padding: '18px 8px 7px', fontSize: 9.5 }}>
                      <span>{p.fileName}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="divider" />
            <div className="label" style={{ marginBottom: 8 }}>
              <span>
                <StickyNote size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                Ghi chú nội bộ
              </span>
              <span className="notice">{savingNote ? 'Đang lưu…' : 'Tự động lưu'}</span>
            </div>
            <textarea
              className="textarea"
              placeholder="Ví dụ: khách lấy ảnh thứ 3, 7; cần chỉnh màu…"
              value={note}
              onChange={(e) => scheduleNote(e.target.value)}
              onBlur={() => void saveNote()}
            />
          </>
        )}
      </Drawer>

      <Modal open={!!viewer} onClose={() => setViewer(null)} title={viewer?.fileName ?? 'Xem ảnh'} width="wide">
        {viewer && (
          <div style={{ display: 'grid', placeItems: 'center', background: '#0b0b0c', borderRadius: 14, overflow: 'hidden' }}>
            <img src={`hhmedia://preview/${viewer.id}`} alt={viewer.fileName} style={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain' }} />
          </div>
        )}
      </Modal>

      <Modal
        open={assignOpen}
        onClose={() => {
          setAssignOpen(false);
          setAssignTarget(null);
          setAssignList([]);
          setAssignSearch('');
        }}
        title="Gán lượt gửi cho khách hàng"
        description="Ảnh và lịch sử sẽ được chuyển sang hồ sơ khách được chọn."
        footer={
          <>
            <button className="btn" onClick={() => setAssignOpen(false)}>
              Huỷ
            </button>
            <button className="btn btn-primary" disabled={!assignTarget || assigning} onClick={() => void assignCustomer()}>
              {assigning && <Spinner />} Gán khách hàng
            </button>
          </>
        }
      >
        <div className="input-wrap" style={{ marginBottom: 12 }}>
          <Search />
          <input className="input" placeholder="Tìm khách theo tên, SĐT, mã khách…" value={assignSearch} onChange={(e) => setAssignSearch(e.target.value)} />
        </div>
        <div style={{ maxHeight: 320, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 12 }}>
          {assignList.length === 0 && <div className="notice" style={{ padding: 18 }}>Không tìm thấy khách hàng phù hợp.</div>}
          {assignList.map((c) => (
            <button
              key={c.id}
              className="notif-item"
              style={{
                width: '100%',
                background: assignTarget?.id === c.id ? 'var(--gold-soft)' : 'transparent',
                border: 0,
                borderBottom: '1px solid var(--line)',
                textAlign: 'left',
              }}
              onClick={() => setAssignTarget(c)}
            >
              <div className="avatar sm">{c.name.slice(0, 2).toUpperCase()}</div>
              <div style={{ flex: 1 }}>
                <b>{c.name}</b>
                <p>
                  {c.phone && formatPhone(c.phone)} · {c.publicId} · {c.photoCount} ảnh
                </p>
              </div>
              {assignTarget?.id === c.id && <span className="pill gold">Đã chọn</span>}
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
