import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronRight,
  Download,
  FolderOpen,
  Images,
  Inbox,
  Mail,
  Phone,
  RefreshCw,
  Search,
  Sparkles,
  UserRound,
  Users,
} from 'lucide-react';
import type { Customer, CustomerDetail, CustomerPage, CustomerTier } from '../../electron/shared/types';
import { useApp } from '../lib/state';
import { fmtDate, fmtDateTime, fmtNumber, timeAgo, tierLabel } from '../lib/format';
import { formatPhone } from '../../electron/shared/phone';
import { Avatar, ConfirmDialog, Drawer, EmptyState, ErrorBanner, Modal, Segmented, Spinner, TierPill } from '../components/ui';

type TierTab = CustomerTier | 'all';

export function CustomersPage() {
  const { statsVersion, toast, setGlobalSearch, navigate } = useApp();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [tier, setTier] = useState<TierTab>('all');
  const [sort, setSort] = useState<'recent' | 'name' | 'photos'>('recent');
  const [data, setData] = useState<CustomerPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [form, setForm] = useState({ name: '', email: '', notes: '', tier: 'auto' as 'auto' | 'vip' });
  const [saving, setSaving] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSearch, setMergeSearch] = useState('');
  const [mergeList, setMergeList] = useState<Customer[]>([]);
  const [mergeTarget, setMergeTarget] = useState<Customer | null>(null);
  const detailAliveRef = useRef<number | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setData(await window.hh.customers.list({ search: debounced || undefined, tier, sort, limit: 200, offset: 0 }));
    } catch (err) {
      setLoadError((err as Error).message);
      toast('error', (err as Error).message, 'Không tải được khách hàng');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, tier, sort, statsVersion]);

  const openDetail = async (id: number) => {
    detailAliveRef.current = id;
    setSelectedId(id);
    setDetail(null);
    try {
      const d = await window.hh.customers.get(id);
      if (detailAliveRef.current !== id) return;
      setDetail(d);
      if (d) setForm({ name: d.name, email: d.email ?? '', notes: d.notes ?? '', tier: d.tier === 'vip' ? 'vip' : 'auto' });
    } catch (err) {
      if (detailAliveRef.current === id) toast('error', (err as Error).message);
    }
  };

  const save = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      await window.hh.customers.update(detail.id, {
        name: form.name.trim(),
        email: form.email.trim() || null,
        notes: form.notes,
        tier: form.tier,
      });
      const next = await window.hh.customers.get(detail.id);
      if (detailAliveRef.current === detail.id) setDetail(next);
      toast('success', 'Đã lưu thông tin khách hàng.');
      void load();
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!mergeOpen) return;
    const t = window.setTimeout(async () => {
      const res = await window.hh.customers.list({ search: mergeSearch.trim() || undefined, limit: 30, offset: 0 });
      setMergeList(res.items.filter((c) => c.id !== detail?.id));
    }, 250);
    return () => window.clearTimeout(t);
  }, [mergeOpen, mergeSearch, detail]);

  const doMerge = async () => {
    if (!detail || !mergeTarget) return;
    setSaving(true);
    try {
      await window.hh.customers.merge(detail.id, mergeTarget.id);
      toast('success', `Đã hợp nhất vào hồ sơ ${mergeTarget.name}.`);
      setMergeOpen(false);
      detailAliveRef.current = null;
      setSelectedId(null);
      setDetail(null);
      setMergeTarget(null);
      void load();
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Khách hàng</h2>
          <p>
            {fmtNumber(data?.total ?? 0)} hồ sơ · {fmtNumber(data?.items.filter((c) => c.tier === 'vip').length ?? 0)} khách thân thiết
          </p>
        </div>
        <div className="page-actions">
          <button
            className="btn"
            onClick={async () => {
              const res = await window.hh.customers.exportCsv();
              if (res.ok) toast('success', `Đã xuất ${res.count} khách hàng ra CSV.`);
            }}
          >
            <Download size={15} /> Xuất CSV
          </button>
          <button className="btn" onClick={() => void load()}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> Làm mới
          </button>
        </div>
      </div>

      {loadError && <ErrorBanner message={loadError} onRetry={() => void load()} />}

      <div className="card">
        <div className="card-body" style={{ paddingBottom: 14 }}>
          <div className="tabs" style={{ marginBottom: 14 }}>
            {(
              [
                ['all', 'Tất cả'],
                ['new', 'Khách mới'],
                ['returning', 'Quay lại'],
                ['vip', 'Thân thiết'],
              ] as [TierTab, string][]
            ).map(([key, label]) => (
              <button key={key} className={tier === key ? 'active' : ''} onClick={() => setTier(key)}>
                {label}
              </button>
            ))}
          </div>
          <div className="toolbar">
            <div className="input-wrap search" style={{ maxWidth: 380 }}>
              <Search />
              <input
                className="input"
                placeholder="Tìm tên, số điện thoại, email, mã khách…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select className="select" style={{ width: 170, height: 38 }} value={sort} onChange={(e) => setSort(e.target.value as never)}>
              <option value="recent">Gần đây nhất</option>
              <option value="name">Tên A → Z</option>
              <option value="photos">Nhiều ảnh nhất</option>
            </select>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        {loading && !data ? (
          <div style={{ padding: 20 }}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton" style={{ height: 54, marginBottom: 8 }} />
            ))}
          </div>
        ) : data && data.items.length === 0 ? (
          <EmptyState
            icon={<Users size={24} />}
            title="Chưa có khách hàng"
            description="Hồ sơ khách được tạo tự động khi khách nhập số điện thoại trên trang gửi ảnh."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Khách hàng</th>
                  <th>Số điện thoại</th>
                  <th>Phân loại</th>
                  <th>Lượt gửi</th>
                  <th>Ảnh</th>
                  <th>Lần gần nhất</th>
                  <th style={{ width: 40 }} />
                </tr>
              </thead>
              <tbody>
                {data?.items.map((c) => (
                  <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => void openDetail(c.id)}>
                    <td>
                      <div className="row">
                        <Avatar name={c.name} gold={c.tier === 'vip'} />
                        <div>
                          <div className="cell-main">{c.name}</div>
                          <div className="cell-sub">
                            {c.publicId} · {c.email || 'Chưa có email'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>{formatPhone(c.phone)}</td>
                    <td><TierPill tier={c.tier} /></td>
                    <td>{fmtNumber(c.submissionCount)}</td>
                    <td>{fmtNumber(c.photoCount)}</td>
                    <td>
                      <div>{c.lastVisitAt ? fmtDate(c.lastVisitAt) : '—'}</div>
                      <div className="cell-sub">{c.lastVisitAt ? timeAgo(c.lastVisitAt) : ''}</div>
                    </td>
                    <td><ChevronRight size={16} style={{ color: 'var(--muted)' }} /></td>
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
          detailAliveRef.current = null;
          setSelectedId(null);
          setDetail(null);
        }}
        title={detail?.name || 'Hồ sơ khách hàng'}
        description={detail ? `${detail.publicId} · ${formatPhone(detail.phone)}` : 'Đang tải…'}
        footer={
          detail && (
            <>
              <button className="btn" onClick={() => setMergeOpen(true)}>
                <ArrowLeftRight size={15} /> Hợp nhất
              </button>
              <div style={{ flex: 1 }} />
              <button className="btn btn-primary" onClick={() => void save()} disabled={saving}>
                {saving && <Spinner />} Lưu thay đổi
              </button>
            </>
          )
        }
      >
        {!detail ? (
          <div className="loading-page">
            <Spinner size={22} /> Đang tải hồ sơ…
          </div>
        ) : (
          <>
            <div className="row" style={{ gap: 14, marginBottom: 18 }}>
              <Avatar name={detail.name} size="lg" gold={detail.tier === 'vip'} />
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <b style={{ fontSize: 17 }}>{detail.name}</b>
                  <TierPill tier={detail.tier} />
                </div>
                <div className="notice" style={{ marginTop: 4 }}>
                  Khách từ {detail.firstVisitAt ? fmtDate(detail.firstVisitAt) : '—'} · {fmtNumber(detail.submissionCount)} lượt gửi · {fmtNumber(detail.photoCount)} ảnh
                </div>
              </div>
            </div>

            <div className="form-grid">
              <div className="field full">
                <label>Tên khách hàng</label>
                <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} />
              </div>
              <div className="field">
                <label>Số điện thoại</label>
                <input className="input" value={detail.phone} disabled />
              </div>
              <div className="field">
                <label>Email</label>
                <input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className="field full">
                <label>Nhãn thân thiết</label>
                <div className="setting-row" style={{ padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 10 }}>
                  <div className="sr-text">
                    <b>Khách hàng thân thiết</b>
                    <span>Tự động gắn nhãn vàng trong danh sách và bảng QR?</span>
                  </div>
                  <Segmented
                    value={form.tier}
                    onChange={(v) => setForm({ ...form, tier: v })}
                    options={[
                      { value: 'auto', label: 'Tự động' },
                      { value: 'vip', label: 'Thân thiết' },
                    ]}
                  />
                </div>
              </div>
              <div className="field full">
                <label>Ghi chú nội bộ</label>
                <textarea className="textarea" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Sở thích, yêu cầu riêng, lịch hẹn…" />
              </div>
            </div>

            <div className="divider" />
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <div className="card-title" style={{ fontSize: 13 }}>
                <Inbox size={15} /> Lịch sử gửi ảnh
              </div>
              <button
                className="btn btn-sm btn-ghost"
                onClick={() => {
                  setGlobalSearch(detail.phone);
                  navigate('submissions');
                }}
              >
                Xem tất cả
              </button>
            </div>
            {detail.submissions.length === 0 ? (
              <div className="notice">Chưa có lượt gửi nào.</div>
            ) : (
              <div className="table-wrap" style={{ border: '1px solid var(--line)' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Mã</th>
                      <th>Thời gian</th>
                      <th>Ảnh</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {detail.submissions.slice(0, 8).map((s) => (
                      <tr key={s.id}>
                        <td className="cell-main">{s.code}</td>
                        <td>{fmtDateTime(s.createdAt)}</td>
                        <td>{fmtNumber(s.photoCount)}</td>
                        <td>
                          <button className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => void window.hh.submissions.revealFolder(s.id)}>
                            <FolderOpen size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="divider" />
            <div className="kv-list">
              <div className="row">
                <span>Mã khách hàng</span>
                <b>{detail.publicId}</b>
              </div>
              <div className="row">
                <span>Lần đầu sử dụng</span>
                <b>{detail.firstVisitAt ? fmtDateTime(detail.firstVisitAt) : '—'}</b>
              </div>
              <div className="row">
                <span>Lần gần nhất</span>
                <b>{detail.lastVisitAt ? fmtDateTime(detail.lastVisitAt) : '—'}</b>
              </div>
              <div className="row">
                <span>Tổng số ảnh</span>
                <b>{fmtNumber(detail.photoCount)}</b>
              </div>
            </div>
          </>
        )}
      </Drawer>

      <Modal
        open={mergeOpen}
        onClose={() => {
          setMergeOpen(false);
          setMergeTarget(null);
          setMergeList([]);
          setMergeSearch('');
        }}
        title="Hợp nhất hồ sơ trùng"
        description={`Chọn hồ sơ đích để gộp “${detail?.name ?? ''}” vào. Lượt gửi và ảnh sẽ được chuyển sang hồ sơ đích.`}
        width="wide"
        footer={
          <>
            <button className="btn" onClick={() => setMergeOpen(false)}>
              Huỷ
            </button>
            <button className="btn btn-danger" disabled={!mergeTarget || saving} onClick={() => void doMerge()}>
              {saving && <Spinner />} Hợp nhất vào hồ sơ đã chọn
            </button>
          </>
        }
      >
        <div className="input-wrap" style={{ marginBottom: 12 }}>
          <Search />
          <input className="input" placeholder="Tìm hồ sơ đích theo tên hoặc SĐT…" value={mergeSearch} onChange={(e) => setMergeSearch(e.target.value)} />
        </div>
        <div style={{ maxHeight: 320, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 12 }}>
          {mergeList.length === 0 && <div className="notice" style={{ padding: 18 }}>Không tìm thấy hồ sơ phù hợp.</div>}
          {mergeList.map((c) => (
            <button
              key={c.id}
              className="notif-item"
              style={{ width: '100%', background: mergeTarget?.id === c.id ? 'var(--gold-soft)' : 'transparent', border: 0, borderBottom: '1px solid var(--line)', textAlign: 'left' }}
              onClick={() => setMergeTarget(c)}
            >
              <Avatar name={c.name} />
              <div style={{ flex: 1 }}>
                <b>{c.name}</b>
                <p>
                  {formatPhone(c.phone)} · {c.publicId} · {c.photoCount} ảnh
                </p>
              </div>
              {mergeTarget?.id === c.id && <span className="pill gold">Đã chọn</span>}
            </button>
          ))}
        </div>
        <div className="warn-box danger" style={{ marginTop: 12 }}>
          <Sparkles size={15} />
          <span>Hồ sơ nguồn sẽ bị ẩn khỏi danh sách (không xoá dữ liệu). Thao tác này không thể hoàn tác tự động.</span>
        </div>
      </Modal>
    </div>
  );
}
