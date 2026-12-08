import React from 'react';

export function Wordmark({
  name,
  size = 26,
  onDark = false,
  className = '',
  title,
}: {
  name: string;
  size?: number;
  onDark?: boolean;
  className?: string;
  title?: string;
}) {
  const length = Array.from(name).length;
  const scale = length > 10 ? Math.max(0.55, 1 - (length - 10) * 0.045) : 1;
  const fontSize = Math.max(12, size * scale);
  const hasOwnHub = name.toLowerCase().endsWith('hub');
  const base = hasOwnHub ? name.slice(0, -3) : name;
  const suffix = hasOwnHub ? name.slice(-3) : 'HUB';
  return (
    <span
      className={`wordmark ${onDark ? 'on-dark' : ''} ${className}`}
      style={{ fontSize }}
      title={title ?? (hasOwnHub ? name : `${name} HUB`)}
    >
      <span className="wm-name">{base}</span>
      {suffix && <span className="hub">{suffix}</span>}
    </span>
  );
}
