import React, { useMemo, useState } from 'react';
import { dayLabel, fmtNumber } from '../lib/format';

interface SeriesPoint {
  date: string;
  photos: number;
  submissions: number;
}

const W = 820;
const H = 250;
const PAD = { l: 46, r: 40, t: 18, b: 30 };

export function ActivityChart({ data, mode = 'day' }: { data: SeriesPoint[]; mode?: 'day' | 'week' | 'month' }) {
  const [hover, setHover] = useState<number | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  const labelFor = (date: string) =>
    mode === 'week'
      ? `Tuần ${date.slice(8)}/${date.slice(5, 7)}`
      : mode === 'month'
        ? `Tháng ${Number(date.slice(5, 7))}/${date.slice(2, 4)}`
        : dayLabel(date);

  const { points, subPoints, max, subMax, ticks } = useMemo(() => {
    const maxPhotos = Math.max(1, ...data.map((d) => d.photos));
    const maxSubs = Math.max(1, ...data.map((d) => d.submissions));
    const niceMax = niceCeil(maxPhotos);
    const plotW = W - PAD.l - PAD.r;
    const plotH = H - PAD.t - PAD.b;
    const px = (i: number) => PAD.l + (data.length <= 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
    const py = (v: number) => PAD.t + plotH - (v / niceMax) * plotH;
    const pySub = (v: number) => PAD.t + plotH - (v / maxSubs) * plotH * 0.82;
    const pts = data.map((d, i) => ({ x: px(i), y: py(d.photos), ...d }));
    const subs = data.map((d, i) => ({ x: px(i), y: pySub(d.submissions), ...d }));
    const tickCount = niceMax <= 5 ? niceMax + 1 : 6;
    return {
      points: pts,
      subPoints: subs,
      max: niceMax,
      subMax: maxSubs,
      ticks: Array.from({ length: tickCount }, (_, i) => {
        const t = i / (tickCount - 1);
        return {
          y: PAD.t + plotH - t * plotH,
          label: Math.round(niceMax * t),
        };
      }),
    };
  }, [data]);

  if (!data.length || data.every((d) => d.photos === 0 && d.submissions === 0)) {
    return (
      <div style={{ height: 250, display: 'grid', placeItems: 'center', color: 'var(--muted)' }}>
        <div style={{ textAlign: 'center' }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 15,
              background: 'var(--surface-3)',
              display: 'grid',
              placeItems: 'center',
              margin: '0 auto 12px',
            }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M4 19V9M10 19V5M16 19v-6M22 19H2" />
            </svg>
          </div>
          <b style={{ fontSize: 13, color: 'var(--ink)' }}>Chưa có ảnh trong kỳ này</b>
          <p className="notice" style={{ marginTop: 4 }}>Khi khách gửi ảnh, biểu đồ sẽ hiển thị tại đây.</p>
        </div>
      </div>
    );
  }

  const path = smoothPath(points);
  const subPath = smoothPath(subPoints);
  const area = `${path} L ${points[points.length - 1].x} ${H - PAD.b} L ${points[0].x} ${H - PAD.b} Z`;
  const labelEvery = Math.max(1, Math.ceil(data.length / 7));
  const active = hover === null ? null : points[hover];

  const onMove = (e: React.MouseEvent) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const xInView = ((e.clientX - rect.left) / rect.width) * W;
    const plotW = W - PAD.l - PAD.r;
    const ratio = Math.min(1, Math.max(0, (xInView - PAD.l) / plotW));
    setHover(Math.round(ratio * (data.length - 1)));
  };

  return (
    <div className="chart" ref={ref} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height: 250 }}>
        <defs>
          <linearGradient id="goldFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--gold-bright)" stopOpacity="0.34" />
            <stop offset="70%" stopColor="var(--gold-bright)" stopOpacity="0.06" />
            <stop offset="100%" stopColor="var(--gold-bright)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={PAD.l} x2={W - PAD.r} y1={t.y} y2={t.y} stroke="var(--line)" strokeDasharray={i === 0 ? '' : '3 5'} />
            <text x={PAD.l - 10} y={t.y + 4} textAnchor="end" fontSize="9" fill="var(--muted)" fontFamily="inherit">
              {t.label}
            </text>
          </g>
        ))}
        {active && (
          <line x1={active.x} x2={active.x} y1={PAD.t} y2={H - PAD.b} stroke="var(--line-2)" strokeDasharray="4 4" />
        )}
        <path d={area} fill="url(#goldFill)" />
        <path d={path} fill="none" stroke="var(--gold)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d={subPath} fill="none" stroke="var(--ink)" strokeWidth="1.5" strokeDasharray="4 5" opacity="0.55" />
        {points.map((p, i) => (
          <g key={p.date}>
            {(i % labelEvery === 0 || i === data.length - 1) && (
              <text x={p.x} y={H - 10} textAnchor="middle" fontSize="9" fill="var(--muted)" fontFamily="inherit">
                {mode === 'day' && data.length > 14 ? `${p.date.slice(8)}/${p.date.slice(5, 7)}` : labelFor(p.date)}
              </text>
            )}
          </g>
        ))}
        {active && (
          <>
            <circle cx={active.x} cy={active.y} r="4.5" fill="var(--surface)" stroke="var(--gold)" strokeWidth="2.5" />
            <circle cx={active.x} cy={subPoints[hover!].y} r="3" fill="var(--ink)" opacity="0.55" />
          </>
        )}
      </svg>
      {active && (
        <div
          className="chart-tooltip"
          style={{
            left: `${(active.x / W) * 100}%`,
            top: `${(active.y / H) * 100}%`,
          }}
        >
          <span style={{ opacity: 0.7 }}>{labelFor(active.date)}</span> · <b>{fmtNumber(active.photos)}</b> ảnh · {fmtNumber(active.submissions)} lượt
        </div>
      )}
      <div className="chart-legend" style={{ justifyContent: 'flex-end', marginTop: 2 }}>
        <span>
          <i style={{ background: 'var(--gold)' }} /> Ảnh nhận
        </span>
        <span>
          <i style={{ background: 'var(--ink)', opacity: 0.55 }} /> Lượt gửi
        </span>
        <span style={{ color: 'var(--muted-2)' }}>
          Cao nhất {fmtNumber(max)} ảnh/{mode === 'day' ? 'ngày' : mode === 'week' ? 'tuần' : 'tháng'}
        </span>
      </div>
      <span style={{ display: 'none' }}>{subMax}</span>
    </div>
  );
}

function smoothPath(pts: { x: number; y: number }[]): string {
  if (!pts.length) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

function niceCeil(value: number): number {
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  const norm = value / exp;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return step * exp;
}
