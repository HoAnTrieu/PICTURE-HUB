import React, { useEffect, useState } from 'react';
import { Bell, BellOff, Check, CheckCheck, Inbox, RefreshCw } from 'lucide-react';
import type { Notification } from '../../electron/shared/types';
import { useApp } from '../lib/state';
import { fmtDateTime, timeAgo } from '../lib/format';
import { EmptyState, ErrorBanner, Segmented, Spinner } from '../components/ui';

export function NotificationsPage() {
  const { navigate, setFocusSubmission, refreshUnread, toast } = useApp();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setItems(await window.hh.notifications.list());
    } catch (err) {
      setLoadError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const open = async (n: Notification) => {
    if (!n.readAt) {
      await window.hh.notifications.markRead(n.id);
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)));
      void refreshUnread();
    }
    if (n.submissionId) {
      setFocusSubmission(n.submissionId);
      navigate('submissions');
    }
  };

  const filtered = filter === 'unread' ? items.filter((n) => !n.readAt) : items;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Thông báo</h2>
          <p>{items.filter((n) => !n.readAt).length} thông báo chưa đọc · lưu tối đa 100 thông báo gần nhất</p>
        </div>
        <div className="page-actions">
          <button
            className="btn"
            onClick={async () => {
              await window.hh.notifications.markAllRead();
              await load();
              await refreshUnread();
              toast('success', 'Đã đánh dấu tất cả là đã đọc.');
            }}
          >
            <CheckCheck size={15} /> Đánh dấu đã đọc
          </button>
          <button className="btn" onClick={() => void load()}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> Làm mới
          </button>
        </div>
      </div>

      {loadError && <ErrorBanner message={loadError} onRetry={() => void load()} />}

      <div className="card">
        <div className="card-head" style={{ paddingBottom: 14 }}>
          <div className="row">
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: `Tất cả (${items.length})` },
                { value: 'unread', label: `Chưa đọc (${items.filter((n) => !n.readAt).length})` },
              ]}
            />
          </div>
          <span className="notice">Bấm vào thông báo để mở lượt gửi tương ứng</span>
        </div>
        {loading ? (
          <div className="loading-page">
            <Spinner size={22} />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={filter === 'unread' ? <BellOff size={24} /> : <Bell size={24} />}
            title={filter === 'unread' ? 'Không còn thông báo chưa đọc' : 'Chưa có thông báo'}
            description="Mỗi khi khách gửi ảnh thành công, thông báo sẽ xuất hiện ở đây kèm ảnh đại diện."
          />
        ) : (
          <div className="notif-list">
            {filtered.map((n) => (
              <div
                key={n.id}
                className={`notif-item ${n.readAt ? '' : 'unread'}`}
                style={{ padding: '16px 20px' }}
                onClick={() => void open(n)}
              >
                {n.coverPhotoId ? (
                  <img className="notif-thumb" style={{ width: 58, height: 58 }} src={`hhmedia://thumb/${n.coverPhotoId}`} alt="" />
                ) : (
                  <div className="notif-thumb" style={{ width: 58, height: 58, display: 'grid', placeItems: 'center' }}>
                    <Inbox size={20} />
                  </div>
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <b style={{ fontSize: 13.5 }}>{n.title}</b>
                  <p style={{ fontSize: 12 }}>{n.body}</p>
                  <time style={{ fontSize: 10.5 }}>
                    {fmtDateTime(n.createdAt)} · {timeAgo(n.createdAt)}
                  </time>
                </div>
                {!n.readAt ? (
                  <span className="status-dot warn" style={{ alignSelf: 'center', flex: '0 0 auto' }} />
                ) : (
                  <Check size={16} style={{ color: 'var(--muted-2)', alignSelf: 'center' }} />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
