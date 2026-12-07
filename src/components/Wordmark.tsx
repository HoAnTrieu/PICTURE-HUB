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
  return (
    <span
      className={`wordmark ${onDark ? 'on-dark' : ''} ${className}`}
      style={{ fontSize }}
      title={title ?? `${name} HUB`}
    >
      <span className="wm-name">{name}</span>
      <span className="hub">HUB</span>
    </span>
  );
}
