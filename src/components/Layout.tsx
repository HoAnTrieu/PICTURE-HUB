import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellRing,
  CheckCheck,
  ChevronRight,
  CircleHelp,
  Clipboard,
  Images,
  Inbox,
  LayoutDashboard,
  Moon,
  PauseCircle,
  PlayCircle,
  QrCode,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Trash2,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import type { Notification } from '../../electron/shared/types';
import { useApp } from '../lib/state';
import { fmtTime, timeAgo } from '../lib/format';
import { Wordmark } from './Wordmark';
import { ConfirmDialog } from './ui';

const NAV: { group: string; items: { page: string; label: string; icon: React.ReactNode }[] }[] = [
  {
    group: 'Không gian làm việc',
    items: [
      { page: 'dashboard', label: 'Tổng quan', icon: <LayoutDashboard /> },
      { page: 'submissions', label: 'Lượt gửi ảnh', icon: <Inbox /> },
      { page: 'library', label: 'Thư viện ảnh', icon: <Images /> },
      { page: 'customers', label: 'Khách hàng', icon: <Users /> },
    ],
  },
  {
    group: 'Tiếp nhận',
    items: [
      { page: 'notifications', label: 'Thông báo', icon: <Bell /> },
      { page: 'qr', label: 'QR & bảng in', icon: <QrCode /> },
    ],
  },
  {
    group: 'Hệ thống',
    items: [{ page: 'settings', label: 'Cài đặt', icon: <Settings /> }],
  },
];

const META: Record<string, { title: string; sub: string }> = {
  dashboard: { title: 'Tổng quan', sub: 'Hoạt động tiếp nhận ảnh của tiệm' },
  submissions: { title: 'Lượt gửi ảnh', sub: 'Theo dõi và xử lý từng phiên nhận ảnh' },
  library: { title: 'Thư viện ảnh', sub: 'Toàn bộ ảnh đã nhận, tìm kiếm và sắp xếp' },
  customers: { title: 'Khách hàng', sub: 'Hồ sơ, lịch sử và phân loại khách' },
  notifications: { title: 'Thông báo', sub: 'Lịch sử ảnh mới gửi đến tiệm' },
  qr: { title: 'QR & bảng in', sub: 'Tạo bảng hướng dẫn dành cho khách' },
  settings: { title: 'Cài đặt', sub: 'Tùy chỉnh hệ thống và thương hiệu' },
};

export function Sidebar() {
  const { brand, page, navigate, stats, unread, toast, settings } = useApp();
  const pending = stats.pending;
  const url = stats.network.accessUrls[0] ?? '';
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <Wordmark name={brand.name} size={27} onDark />
        <span className="brand-dot" />
      </div>
      <nav style={{ flex: 1, overflow: 'auto' }}>
        {NAV.map((group) => (
          <div className="nav-group" key={group.group}>
            <div className="nav-label">{group.group}</div>
            {group.items.map((item) => {
              const badge =
                item.page === 'submissions' ? pending : item.page === 'notifications' ? unread : 0;
              return (
                <button
                  key={item.page}
                  className={`nav-item ${page === item.page ? 'active' : ''}`}
                  onClick={() => navigate(item.page as never)}
                  title={item.label}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {badge > 0 && <span className="nav-badge">{badge > 99 ? '99+' : badge}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="sidebar-footer">
        <div className="sidebar-status">
          <span className={`status-dot ${stats.network.serverRunning ? '' : 'off'}`} />
          <div style={{ minWidth: 0 }}>
            <b>{settings.network.paused ? 'Tạm dừng nhận ảnh' : stats.network.serverRunning ? 'Đang nhận ảnh' : 'Máy chủ chưa chạy'}</b>
            <span>{url || 'Chưa có địa chỉ truy cập'}</span>
          </div>
          <button
            className="icon-btn"
            style={{ width: 26, height: 26, marginLeft: 'auto', color: '#8f897d' }}
            title="Sao chép địa chỉ"
            onClick={() => {
              if (!url) return;
              void navigator.clipboard.writeText(url);
              toast('success', 'Đã sao chép địa chỉ truy cập.');
            }}
          >
            <Clipboard size={13} />
          </button>
        </div>
        <div className="sidebar-user">
          <div className="avatar">{initialsOf(brand.name)}</div>
          <div style={{ minWidth: 0 }}>
            <b>Quản trị viên</b>
            <span>Máy chủ nội bộ</span>
          </div>
          <CircleHelp size={15} style={{ marginLeft: 'auto', color: '#55534d' }} />
        </div>
      </div>
    </aside>
  );
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? 'H') + (parts[1]?.[0] ?? 'H')).toUpperCase();
}

export function Topbar() {
  const {
    page,
    settings,
    stats,
    unread,
    resolvedTheme,
    setTheme,
    navigate,
    setGlobalSearch,
    globalSearch,
    toast,
  } = useApp();
  const meta = META[page];
  const [q, setQ] = useState(globalSearch);
  const [bellOpen, setBellOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const submitSearch = () => {
    const value = q.trim();
    if (!value) return;
    setGlobalSearch(value);
    navigate('library');
  };

  return (
    <header className="topbar">
      <div className="topbar-title">
        <h1>{meta.title}</h1>
        <p>{meta.sub}</p>
      </div>
      <div className="topbar-actions">
        <div className="input-wrap" style={{ width: 260 }}>
          <Search />
          <input
            ref={searchRef}
            className="input"
            placeholder="Tìm ảnh, khách, mã lượt…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitSearch()}
            style={{ height: 36 }}
          />
          <span className="kbd" style={{ position: 'absolute', right: 8 }}>
            Ctrl K
          </span>
        </div>
        <button
          className={`pill ${settings.network.paused || !stats.network.serverRunning ? 'danger' : 'success'}`}
          style={{ height: 36, cursor: 'pointer' }}
          title={
            !stats.network.serverRunning
              ? 'Máy chủ chưa chạy — mở Cài đặt để kiểm tra'
              : settings.network.paused
                ? 'Tiếp tục nhận ảnh'
                : 'Tạm dừng nhận ảnh'
          }
          onClick={async () => {
            if (!stats.network.serverRunning) {
              navigate('settings');
              return;
            }
            await window.hh.network.pause(!settings.network.paused);
            toast('success', !settings.network.paused ? 'Đã tạm dừng nhận ảnh.' : 'Đã tiếp tục nhận ảnh.');
          }}
        >
          {!stats.network.serverRunning ? <ShieldAlert size={14} /> : settings.network.paused ? <PlayCircle size={14} /> : <PauseCircle size={14} />}
          {!stats.network.serverRunning ? 'Máy chủ lỗi' : settings.network.paused ? 'Đang tạm dừng' : 'Đang nhận ảnh'}
        </button>
        <button
          className={`pill ${stats.network.httpsSecure ? 'success' : 'gold'}`}
          style={{ height: 36, cursor: 'pointer' }}
          title={stats.network.httpsSecure ? 'HTTPS hợp lệ' : 'Chưa có HTTPS hợp lệ — mở cài đặt'}
          onClick={() => navigate('settings')}
        >
          {stats.network.httpsSecure ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
          {stats.network.httpsSecure ? 'HTTPS an toàn' : 'HTTPS dev'}
        </button>
        <button
          className="icon-btn"
          title={resolvedTheme === 'dark' ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'}
          onClick={() => setTheme(settings.appearance.theme === 'dark' ? 'light' : 'dark')}
        >
          {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <button className="icon-btn" onClick={() => setBellOpen((v) => !v)} title="Thông báo">
          {unread > 0 ? <BellRing size={19} /> : <Bell size={19} />}
          {unread > 0 && <span className="dot-badge">{unread > 99 ? '99+' : unread}</span>}
        </button>
      </div>
      <NotificationBell open={bellOpen} onClose={() => setBellOpen(false)} />
    </header>
  );
}

function NotificationBell({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { navigate, setFocusSubmission, refreshUnread, setUnread, stats, toast } = useApp();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirm, setConfirm] = useState<'read' | 'all' | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = () =>
    window.hh.notifications
      .list()
      .then((list) => setItems(list));
  const markRead = async (n: Notification) => {
    await window.hh.notifications.markRead(n.id);
    setItems((list) => list.map((x) => (x.id === n.id ? { ...x, readAt: x.readAt ?? new Date().toISOString() } : x)));
    void refreshUnread();
  };
  const remove = async (n: Notification) => {
    await window.hh.notifications.remove(n.id);
    setItems((list) => list.filter((x) => x.id !== n.id));
    void refreshUnread();
  };

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    void load()
      .then(() => refreshUnread())
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [open, stats.pending, refreshUnread]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const doConfirm = async () => {
    if (!confirm) return;
    setDeleting(true);
    try {
      const res = confirm === 'all' ? await window.hh.notifications.removeAll() : await window.hh.notifications.removeRead();
      await load();
      await refreshUnread();
      onClose();
      toast('success', `Đã xóa ${res.removed} thông báo. Lượt gửi và ảnh vẫn được giữ.`);
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setDeleting(false);
      setConfirm(null);
    }
  };

  if (!open) return null;
  return createPortal(
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 65, background: 'rgba(8,7,5,.18)' }} onClick={onClose} />
      <div className="notif-pop">
        <div className="notif-pop-head">
          <b>Thông báo gần đây</b>
          <div className="row" style={{ gap: 6 }}>
            <button
              className="btn btn-sm btn-ghost"
              onClick={async () => {
                await window.hh.notifications.markAllRead();
                setUnread(0);
                setItems((list) => list.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
                void refreshUnread();
              }}
            >
              <CheckCheck size={14} /> Đã đọc tất cả
            </button>
            <button
              className="icon-btn"
              title="Xóa thông báo đã đọc"
              disabled={!items.some((n) => n.readAt)}
              onClick={() => setConfirm('read')}
            >
              <Trash2 size={14} />
            </button>
            <button className="icon-btn" title="Đóng" aria-label="Đóng thông báo" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>
        <div className="notif-list">
          {loading && <div style={{ padding: 20, color: 'var(--muted)' }}>Đang tải…</div>}
          {!loading && items.length === 0 && (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--muted)', fontSize: 12 }}>
              Chưa có thông báo nào.
            </div>
          )}
          {items.slice(0, 10).map((n) => (
            <div
              key={n.id}
              className={`notif-item ${n.readAt ? '' : 'unread'}`}
              onClick={async () => {
                await markRead(n);
                if (n.submissionId) {
                  setFocusSubmission(n.submissionId);
                  navigate('submissions');
                }
                onClose();
              }}
            >
              {n.coverPhotoId ? (
                <img className="notif-thumb" src={`hhmedia://thumb/${n.coverPhotoId}`} alt="" />
              ) : (
                <div className="notif-thumb" style={{ display: 'grid', placeItems: 'center' }}>
                  <Inbox size={18} />
                </div>
              )}
              <div style={{ minWidth: 0, flex: 1 }}>
                <b>{n.title}</b>
                <p>{n.body}</p>
                <time>{timeAgo(n.createdAt)}</time>
              </div>
              <button
                className="icon-btn notif-x"
                title="Đóng và đánh dấu đã đọc"
                onClick={(e) => {
                  e.stopPropagation();
                  void markRead(n).then(() => remove(n));
                }}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
        <div className="notif-pop-foot">
          <button
            className="btn btn-ghost"
            style={{ height: 40 }}
            onClick={() => {
              navigate('notifications');
              onClose();
            }}
          >
            Xem tất cả lịch sử <ChevronRight size={14} />
          </button>
          {items.length > 0 && (
            <button className="btn btn-ghost" style={{ height: 40, color: 'var(--danger)' }} onClick={() => setConfirm('all')}>
              <Trash2 size={14} /> Xóa tất cả
            </button>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={!!confirm}
        title={confirm === 'all' ? 'Xóa tất cả thông báo?' : 'Xóa thông báo đã đọc?'}
        message="Chỉ lịch sử thông báo bị xóa; lượt gửi, khách hàng và ảnh gốc vẫn được giữ nguyên."
        confirmLabel="Xóa"
        danger
        busy={deleting}
        onConfirm={() => void doConfirm()}
        onClose={() => setConfirm(null)}
      />
    </>,
    document.body,
  );
}

export function UploadPopup() {
  const { popups, dismissPopup, navigate, setFocusSubmission, settings } = useApp();
  if (!popups.length || !settings.notifications.enabled || !settings.notifications.desktopPopup) return null;
  return (
    <div className="upload-stack">
      {popups.map((popup) => (
        <UploadCard
          key={popup.notification.id}
          popup={popup}
          seconds={settings.notifications.popupSeconds}
          onClose={() => dismissPopup(popup.notification.id)}
          onOpen={() => {
            dismissPopup(popup.notification.id);
            setFocusSubmission(popup.submission.id);
            navigate('submissions');
          }}
        />
      ))}
    </div>
  );
}

function UploadCard({
  popup,
  seconds,
  onClose,
  onOpen,
}: {
  popup: ReturnType<typeof useApp>['popups'][number];
  seconds: number;
  onClose: () => void;
  onOpen: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => closeRef.current(), Math.max(4, seconds) * 1000);
    return () => window.clearTimeout(timer);
  }, [paused, seconds, popup.notification.id]);

  const cover = popup.photos[0];
  return (
    <div
      className="upload-pop"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="up-head">
        <Wifi size={13} /> Ảnh mới vừa gửi đến
        <button className="icon-btn" style={{ marginLeft: 'auto', width: 24, height: 24 }} onClick={onClose} aria-label="Đóng">
          <X size={13} />
        </button>
      </div>
      <div className="up-body" onClick={onOpen} style={{ cursor: 'pointer' }}>
        {cover ? (
          <img className="up-thumb" src={`hhmedia://thumb/${cover.id}`} alt="" />
        ) : (
          <div className="up-thumb" />
        )}
        <div style={{ minWidth: 0 }}>
          <b>{popup.submission.customerName || popup.notification.customerName || 'Khách hàng'}</b>
          <p>
            {popup.notification.customerPhone || popup.submission.customerPhone || 'Chưa có SĐT'}
            <br />
            {popup.submission.photoCount} ảnh · {popup.submission.code}
          </p>
        </div>
      </div>
      <div className="up-foot">
        <span>{fmtTime(popup.submission.createdAt)} · Bấm để xem lượt gửi</span>
        <button className="btn btn-sm btn-gold" onClick={onOpen}>
          Xem ngay <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
