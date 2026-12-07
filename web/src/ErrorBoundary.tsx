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

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="cw">
        <main className="cw-main">
          <div className="cw-paused">
            <div className="icon">
              <AlertTriangle />
            </div>
            <h1 className="cw-title" style={{ fontSize: 30 }}>
              Có lỗi hiển thị
            </h1>
            <p className="cw-sub">Ảnh của bạn vẫn an toàn. Vui lòng tải lại trang để thử lại.</p>
            <button className="cw-btn" onClick={() => window.location.reload()}>
              <RefreshCw size={18} /> Tải lại trang
            </button>
          </div>
        </main>
      </div>
    );
  }
}
