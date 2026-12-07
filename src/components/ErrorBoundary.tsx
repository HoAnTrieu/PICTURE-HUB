import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[renderer]', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--bg)', padding: 24 }}>
        <div style={{ maxWidth: 440, textAlign: 'center' }}>
          <div
            style={{
              width: 58,
              height: 58,
              borderRadius: 18,
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              display: 'grid',
              placeItems: 'center',
              margin: '0 auto 16px',
            }}
          >
            <AlertTriangle size={26} />
          </div>
          <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>Giao diện gặp sự cố</h1>
          <p style={{ color: 'var(--muted)', fontSize: 13, lineHeight: 1.6, margin: '0 0 18px' }}>
            Dữ liệu và ảnh vẫn an toàn. Hãy tải lại giao diện để tiếp tục làm việc.
          </p>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>
            <RefreshCw size={15} /> Tải lại
          </button>
        </div>
      </div>
    );
  }
}
