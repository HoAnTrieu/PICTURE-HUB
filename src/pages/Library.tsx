import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Clipboard,
  Download,
  Eye,
  FolderOpen,
  Images,
  ImageOff,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Customer, Photo, PhotoPage } from '../../electron/shared/types';
import { formatPhone } from '../../electron/shared/phone';
import { useApp } from '../lib/state';
import { fmtBytes, fmtDateTime, fmtNumber } from '../lib/format';
import { ConfirmDialog, EmptyState, ErrorBanner, Spinner } from '../components/ui';

type Tab = 'active' | 'missing' | 'trash';
type Sort = 'newest' | 'oldest' | 'name' | 'size';

const PAGE_SIZE = 120;

export function LibraryPage() {
  const { globalSearch, statsVersion, toast } = useApp();
  const [tab, setTab] = useState<Tab>('active');
  const [search, setSearch] = useState(globalSearch);
  const [debounced, setDebounced] = useState(globalSearch);
  const [format, setFormat] = useState('all');
  const [customerId, setCustomerId] = useState<number | undefined>(undefined);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sort, setSort] = useState<Sort>('newest');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [total, setTotal] = useState(0);
  const [formats, setFormats] = useState<{ ext: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [lastIndex, setLastIndex] = useState<number | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<null | 'trash' | 'empty' | 'delete'>(null);
  const [busy, setBusy] = useState(false);
  const [trashCount, setTrashCount] = useState(0);
  const offsetRef = useRef(0);
  const loadingRef = useRef(false);
  const requestSeq = useRef(0);

  useEffect(() => {
    if (globalSearch) setSearch(globalSearch);
  }, [globalSearch]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const load = useCallback(
    async (reset: boolean) => {
      if (!reset && loadingRef.current) return;
      const seq = reset ? ++requestSeq.current : requestSeq.current;
      loadingRef.current = true;
      const offset = reset ? 0 : offsetRef.current;
      if (reset) {
        setLoading(true);
        setLoadError(null);
        setSelected(new Set());
      } else {
        setLoadingMore(true);
      }
      try {
        if (tab === 'trash') {
          const list = await window.hh.photos.trashList();
          if (seq !== requestSeq.current) return;
          setPhotos(list);
          setTotal(list.length);
          setTrashCount(list.length);
          offsetRef.current = list.length;
        } else {
          const page: PhotoPage = await window.hh.photos.list({
            search: debounced || undefined,
            format,
            customerId,
            sort,
            status: tab,
            from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
            to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
            limit: PAGE_SIZE,
            offset,
          });
          if (seq !== requestSeq.current) return;
          setPhotos((prev) => (reset ? page.items : [...prev, ...page.items]));
          setTotal(page.total);
          if (reset) setFormats(page.formats);
          offsetRef.current = offset + page.items.length;
        }
      } catch (err) {
        if (seq === requestSeq.current) {
          setLoadError((err as Error).message);
          toast('error', (err as Error).message, 'Không tải được thư viện');
        }
      } finally {
        if (seq === requestSeq.current) {
          loadingRef.current = false;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [tab, debounced, format, customerId, sort, from, to, toast],
  );

  useEffect(() => {
    void load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, debounced, format, customerId, sort, from, to]);

  useEffect(() => {
    void window.hh.customers
      .list({ limit: 200, offset: 0, sort: 'recent' })
      .then((res) => setCustomers(res.items))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (statsVersion > 0) {
      void load(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statsVersion]);

  useEffect(() => {
    if (tab !== 'trash') {
      void window.hh.photos.trashList().then((l) => setTrashCount(l.length)).catch(() => undefined);
    }
  }, [tab, statsVersion]);

  const loadMore = useCallback(() => {
    if (tab === 'trash' || loadingRef.current) return;
    if (photos.length >= total) return;
    void load(false);
  }, [tab, photos.length, total, load]);

  const toggle = (index: number, shift: boolean) => {
    const photo = photos[index];
    if (!photo) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (shift && lastIndex !== null) {
        const [a, b] = [Math.min(lastIndex, index), Math.max(lastIndex, index)];
        for (let i = a; i <= b; i++) {
          const p = photos[i];
          if (!p) continue;
          if (next.has(p.id)) next.delete(p.id);
          else next.add(p.id);
        }
      } else if (next.has(photo.id)) {
        next.delete(photo.id);
      } else {
        next.add(photo.id);
      }
      return next;
    });
    setLastIndex(index);
  };

  const doTrash = async () => {
    setBusy(true);
    try {
      const res = await window.hh.photos.trash([...selected]);
      toast('success', `Đã chuyển ${res.moved} ảnh vào thùng rác.`);
      setSelected(new Set());
      setConfirm(null);
      await load(true);
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const doRestore = async () => {
    setBusy(true);
    try {
      const res = await window.hh.photos.restore([...selected]);
      toast('success', `Đã phục hồi ${res.restored} ảnh.`);
      setSelected(new Set());
      await load(true);
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const doEmpty = async () => {
    setBusy(true);
    try {
      const res = await window.hh.photos.emptyTrash();
      toast('success', `Đã xoá vĩnh viễn ${res.deleted} ảnh.`);
      setSelected(new Set());
      setConfirm(null);
      await load(true);
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const viewer = viewerIndex !== null ? photos[viewerIndex] : null;

  return (
    <div className="page" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 136px)' }}>
      <div className="page-head" style={{ marginBottom: 16 }}>
        <div>
          <h2>Thư viện ảnh</h2>
          <p>
            {fmtNumber(total)} ảnh {tab === 'trash' ? 'trong thùng rác' : tab === 'missing' ? 'bị thiếu file' : 'đang lưu'}
            {tab !== 'trash' && trashCount > 0 ? ` · ${trashCount} ảnh trong thùng rác` : ''}
          </p>
        </div>
        <div className="page-actions">
          {selected.size > 0 && (
            <button className="btn btn-sm" onClick={() => setSelected(new Set())}>
              Bỏ chọn
            </button>
          )}
          <button className="btn" onClick={() => void load(true)}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> Làm mới
          </button>
        </div>
      </div>

      {loadError && <ErrorBanner message={loadError} onRetry={() => void load(true)} />}

      <div className="card" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div className="card-body" style={{ paddingBottom: 12 }}>
          <div className="tabs" style={{ marginBottom: 12 }}>
            <button className={tab === 'active' ? 'active' : ''} onClick={() => setTab('active')}>
              Đang lưu <span className="count">{tab === 'active' ? fmtNumber(total) : ''}</span>
            </button>
            <button className={tab === 'missing' ? 'active' : ''} onClick={() => setTab('missing')}>
              Bị thiếu file
            </button>
            <button className={tab === 'trash' ? 'active' : ''} onClick={() => setTab('trash')}>
              Thùng rác {trashCount > 0 && <span className="count">{trashCount}</span>}
            </button>
          </div>
          <div className="toolbar">
            <div className="input-wrap search" style={{ maxWidth: 330 }}>
              <Search />
              <input
                className="input"
                placeholder="Tên file, khách hàng, SĐT, mã lượt…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {tab !== 'trash' && (
              <>
                <select className="select" style={{ width: 150, height: 38 }} value={format} onChange={(e) => setFormat(e.target.value)}>
                  <option value="all">Mọi định dạng</option>
                  {formats.map((f) => (
                    <option key={f.ext} value={f.ext}>
                      {f.ext.toUpperCase()} ({f.count})
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  style={{ width: 180, height: 38 }}
                  value={customerId ?? ''}
                  onChange={(e) => setCustomerId(e.target.value ? Number(e.target.value) : undefined)}
                >
                  <option value="">Mọi khách hàng</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {formatPhone(c.phone)}
                    </option>
                  ))}
                </select>
                <select className="select" style={{ width: 155, height: 38 }} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                  <option value="newest">Mới nhất trước</option>
                  <option value="oldest">Cũ nhất trước</option>
                  <option value="name">Tên A → Z</option>
                  <option value="size">Dung lượng lớn</option>
                </select>
                <input className="input" type="date" style={{ width: 142, height: 38 }} value={from} onChange={(e) => setFrom(e.target.value)} />
                <input className="input" type="date" style={{ width: 142, height: 38 }} value={to} onChange={(e) => setTo(e.target.value)} />
              </>
            )}
            <div style={{ flex: 1 }} />
            {selected.size > 0 && tab !== 'trash' && (
              <button
                className="btn btn-sm"
                onClick={() => setSelected(new Set(photos.map((p) => p.id)))}
              >
                Chọn tất cả đã tải
              </button>
            )}
            {tab === 'trash' && (
              <>
                <button className="btn btn-sm" onClick={() => void doRestore()} disabled={selected.size === 0 || busy}>
                  <RotateCcw size={14} /> Phục hồi
                </button>
                <button className="btn btn-sm btn-danger" onClick={() => setConfirm('empty')} disabled={busy}>
                  <Trash2 size={14} /> Dọn thùng rác
                </button>
              </>
            )}
          </div>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', borderTop: '1px solid var(--line)' }}>
          {loading ? (
            <div style={{ padding: 20, display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(190px,1fr))', gap: 14 }}>
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="skeleton" style={{ aspectRatio: '1' }} />
              ))}
            </div>
          ) : photos.length === 0 ? (
            <EmptyState
              icon={tab === 'trash' ? <Trash2 size={24} /> : <Images size={24} />}
              title={tab === 'trash' ? 'Thùng rác đang trống' : tab === 'missing' ? 'Không có ảnh bị thiếu' : 'Chưa có ảnh nào'}
              description={
                tab === 'trash'
                  ? 'Ảnh bị xoá sẽ nằm ở đây để có thể phục hồi khi lỡ tay.'
                  : tab === 'missing'
                    ? 'Các file bị di chuyển hoặc xoá khỏi thư mục sẽ được đánh dấu ở đây. Hồ sơ khách vẫn được giữ nguyên.'
                    : 'Khách gửi ảnh qua Customer Web hoặc bạn có thể thêm ảnh trực tiếp vào thư mục lưu trữ.'
              }
            />
          ) : (
            <VirtualPhotoGrid
              photos={photos}
              selected={selected}
              tab={tab}
              onToggle={toggle}
              onOpen={(i) => setViewerIndex(i)}
              onEnd={loadMore}
              loadingMore={loadingMore}
            />
          )}
        </div>
      </div>

      {selected.size > 0 && (
        <div className="selection-bar">
          <b>{selected.size} ảnh</b>
          {tab === 'trash' ? (
            <button className="btn btn-sm" onClick={() => void doRestore()} disabled={busy}>
              <RotateCcw size={14} /> Phục hồi
            </button>
          ) : (
            <>
              <button
                className="btn btn-sm"
                onClick={async () => {
                  const res = await window.hh.photos.exportCopy([...selected]);
                  if (res.ok) toast('success', res.message);
                }}
              >
                <Download size={14} /> Xuất
              </button>
              <button
                className="btn btn-sm"
                onClick={async () => {
                  const n = await window.hh.photos.copyPaths([...selected]);
                  toast('success', `Đã sao chép ${n} đường dẫn.`);
                }}
              >
                <Clipboard size={14} /> Sao chép đường dẫn
              </button>
              <button className="btn btn-sm danger" onClick={() => setConfirm('trash')}>
                <Trash2 size={14} /> Thùng rác
              </button>
            </>
          )}
          <button className="icon-btn" style={{ width: 30, height: 30, color: '#fff' }} onClick={() => setSelected(new Set())}>
            <X size={15} />
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirm === 'trash'}
        title="Chuyển ảnh vào thùng rác?"
        message={`${selected.size} ảnh sẽ được chuyển vào thùng rác. Bạn có thể phục hồi bất cứ lúc nào; hồ sơ khách hàng không bị ảnh hưởng.`}
        confirmLabel="Chuyển vào thùng rác"
        danger
        busy={busy}
        onConfirm={() => void doTrash()}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'empty'}
        title="Dọn sạch thùng rác?"
        message="Toàn bộ ảnh trong thùng rác sẽ bị xoá vĩnh viễn khỏi ổ đĩa. Hồ sơ khách và lịch sử lượt gửi vẫn được giữ lại."
        confirmLabel="Xoá vĩnh viễn"
        danger
        busy={busy}
        onConfirm={() => void doEmpty()}
        onClose={() => setConfirm(null)}
      />

      {viewer && (
        <PhotoViewer
          photo={viewer}
          index={viewerIndex!}
          count={photos.length}
          onClose={() => setViewerIndex(null)}
          onPrev={() => setViewerIndex((i) => (i === null ? null : Math.max(0, i - 1)))}
          onNext={() => setViewerIndex((i) => (i === null ? null : Math.min(photos.length - 1, i + 1)))}
          onTrash={() => {
            setSelected(new Set([viewer.id]));
            setViewerIndex(null);
            setConfirm('trash');
          }}
          toast={toast}
        />
      )}
    </div>
  );
}

function VirtualPhotoGrid({
  photos,
  selected,
  tab,
  onToggle,
  onOpen,
  onEnd,
  loadingMore,
}: {
  photos: Photo[];
  selected: Set<number>;
  tab: Tab;
  onToggle: (index: number, shift: boolean) => void;
  onOpen: (index: number) => void;
  onEnd: () => void;
  loadingMore: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(500);
  
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth);
      setHeight(el.clientHeight);
    });
    ro.observe(el);
    setWidth(el.clientWidth);
    setHeight(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  const min = 188;
  const gap = 14;
  const contentWidth = Math.max(0, width - gap * 2);
  const cols = Math.max(1, Math.floor((contentWidth + gap) / (min + gap)));
  const tile = (contentWidth - gap * (cols - 1)) / cols;
  const rowH = tile + gap;
  const rows = Math.ceil(photos.length / cols);
  const startRow = Math.max(0, Math.floor(scrollTop / rowH) - 2);
  const endRow = Math.min(rows - 1, Math.ceil((scrollTop + height) / rowH) + 2);
  const visible: { photo: Photo; index: number }[] = [];
  for (let r = startRow; r <= endRow; r++) {
    for (let c = 0; c < cols; c++) {
      const index = r * cols + c;
      if (index >= photos.length) break;
      visible.push({ photo: photos[index], index });
    }
  }

  useEffect(() => {
    if (scrollTop + height > rows * rowH - rowH * 2 && photos.length > 0) onEnd();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollTop, height, rows, photos.length]);

  return (
    <div
      ref={ref}
      style={{ height: '100%', overflow: 'auto', position: 'relative', padding: gap }}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div style={{ height: Math.max(0, rows * rowH), position: 'relative' }}>
        {visible.map(({ photo, index }) => {
          const row = Math.floor(index / cols);
          const col = index % cols;
          return (
            <div
              key={photo.id}
              className={`photo-tile ${selected.has(photo.id) ? 'selected' : ''}`}
              style={{
                position: 'absolute',
                width: tile,
                height: tile,
                transform: `translate(${col * (tile + gap)}px, ${row * rowH}px)`,
              }}
              onClick={(e) => onToggle(index, e.shiftKey)}
              onDoubleClick={() => onOpen(index)}
              title={photo.fileName}
            >
              {tab === 'missing' ? (
                <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', alignContent: 'center', gap: 6, color: 'var(--muted)' }}>
                  <ImageOff size={26} />
                  <span style={{ fontSize: 10.5 }}>Thiếu file</span>
                </div>
              ) : (
                <img src={`hhmedia://thumb/${photo.id}`} alt={photo.fileName} loading="lazy" draggable={false} />
              )}
              <div className="photo-check">{selected.has(photo.id) ? <Check size={13} /> : null}</div>
              {photo.duplicateOfId && <span className="photo-badge dup">Trùng</span>}
              {tab === 'missing' && <span className="photo-badge missing">Missing</span>}
              <div className="ph-meta">
                <span>{photo.fileName}</span>
                <span>{fmtBytes(photo.size)}</span>
              </div>
              <button
                className="icon-btn"
                style={{
                  position: 'absolute',
                  right: 6,
                  bottom: 6,
                  width: 28,
                  height: 28,
                  background: 'rgba(0,0,0,.55)',
                  color: '#fff',
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen(index);
                }}
                title="Xem ảnh"
              >
                <Eye size={14} />
              </button>
            </div>
          );
        })}
      </div>
      {loadingMore && (
        <div style={{ textAlign: 'center', padding: 12, color: 'var(--muted)' }}>
          <Spinner /> Đang tải thêm…
        </div>
      )}
    </div>
  );
}

function PhotoViewer({
  photo,
  index,
  count,
  onClose,
  onPrev,
  onNext,
  onTrash,
  toast,
}: {
  photo: Photo;
  index: number;
  count: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onTrash: () => void;
  toast: (kind: 'success' | 'error' | 'info', message: string) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onPrev();
      if (e.key === 'ArrowRight') onNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onPrev, onNext]);

  return createPortal(
    <div className="viewer">
      <div className="viewer-top">
        <div className="viewer-title" style={{ flex: 1 }}>
          <b>{photo.fileName}</b>
          <span>
            {index + 1} / {count} · {photo.customerName || 'Chưa xác định'} · {photo.submissionCode || '—'}
          </span>
        </div>
        <button className="icon-btn" onClick={() => void window.hh.photos.open(photo.id)} title="Mở bằng ứng dụng ngoài">
          <Eye size={19} />
        </button>
        <button className="icon-btn" onClick={() => void window.hh.photos.reveal(photo.id)} title="Mở trong Explorer">
          <FolderOpen size={19} />
        </button>
        <button
          className="icon-btn"
          title="Sao chép đường dẫn"
          onClick={async () => {
            await window.hh.photos.copyPaths([photo.id]);
            toast('success', 'Đã sao chép đường dẫn ảnh.');
          }}
        >
          <Clipboard size={19} />
        </button>
        <button className="icon-btn" title="Đóng" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <div className="viewer-stage">
        <img src={`hhmedia://preview/${photo.id}`} alt={photo.fileName} />
        <button className="viewer-nav prev" onClick={onPrev} disabled={index === 0} style={{ opacity: index === 0 ? 0.3 : 1 }}>
          <ArrowLeft size={20} />
        </button>
        <button className="viewer-nav next" onClick={onNext} disabled={index >= count - 1} style={{ opacity: index >= count - 1 ? 0.3 : 1 }}>
          <ArrowRight size={20} />
        </button>
        <div className="viewer-side">
          <h4>Thông tin ảnh</h4>
          <div className="kv">
            <span>Kích thước</span>
            <b>
              {photo.width && photo.height ? `${photo.width} × ${photo.height}` : '—'} · {fmtBytes(photo.size)}
            </b>
          </div>
          <div className="kv">
            <span>Định dạng</span>
            <b>{photo.ext.toUpperCase()}</b>
          </div>
          <div className="kv">
            <span>Khách hàng</span>
            <b>{photo.customerName || 'Chưa xác định'}</b>
          </div>
          <div className="kv">
            <span>Số điện thoại</span>
            <b>{photo.customerPhone || '—'}</b>
          </div>
          <div className="kv">
            <span>Lượt gửi</span>
            <b>{photo.submissionCode || '—'}</b>
          </div>
          <div className="kv">
            <span>Nhận lúc</span>
            <b>{fmtDateTime(photo.createdAt)}</b>
          </div>
          {photo.duplicateOfId && (
            <div className="kv">
              <span>Trùng với</span>
              <b>Ảnh #{photo.duplicateOfId}</b>
            </div>
          )}
          <div style={{ marginTop: 10 }}>
            <h4>Đường dẫn</h4>
            <div style={{ fontSize: 10.5, color: 'rgba(255,255,255,.55)', wordBreak: 'break-all', lineHeight: 1.5 }}>{photo.relPath}</div>
          </div>
          {photo.sha256 && (
            <div style={{ marginTop: 10 }}>
              <h4>SHA-256</h4>
              <div style={{ fontSize: 9.5, color: 'rgba(255,255,255,.4)', wordBreak: 'break-all' }}>{photo.sha256}</div>
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
            <button className="btn btn-sm" style={{ background: 'rgba(255,255,255,.08)', borderColor: 'rgba(255,255,255,.15)', color: '#fff' }} onClick={onTrash}>
              <Trash2 size={14} /> Chuyển vào thùng rác
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
