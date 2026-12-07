import React, { useEffect, useState } from 'react';
import type { Bootstrap } from '../electron/shared/types';
import { AppProvider, useApp } from './lib/state';
import { Sidebar, Topbar, UploadPopup } from './components/Layout';
import { Toasts } from './components/ui';
import { Onboarding } from './components/Onboarding';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardPage } from './pages/Dashboard';
import { SubmissionsPage } from './pages/Submissions';
import { LibraryPage } from './pages/Library';
import { CustomersPage } from './pages/Customers';
import { NotificationsPage } from './pages/Notifications';
import { QrStudioPage } from './pages/QrStudio';
import { SettingsPage } from './pages/Settings';

export function App() {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setError(null);
    window.hh.app
      .bootstrap()
      .then((b) => alive && setBoot(b))
      .catch((err: Error) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, [attempt]);

  if (error) {
    return (
      <div className="boot-screen">
        <div className="boot-glow" />
        <div className="boot-box">
          <div className="boot-mark">!</div>
          <h1>Không khởi động được</h1>
          <p>{error}</p>
          <button className="btn btn-gold" onClick={() => setAttempt((a) => a + 1)}>
            Thử lại
          </button>
        </div>
      </div>
    );
  }
  if (!boot) {
    return (
      <div className="boot-screen">
        <div className="boot-glow" />
        <div className="boot-box">
          <span className="spinner" style={{ width: 26, height: 26, color: 'var(--gold-bright)' }} />
          <p style={{ color: 'rgba(255,255,255,.55)' }}>Đang chuẩn bị không gian làm việc…</p>
        </div>
      </div>
    );
  }
  return (
    <AppProvider boot={boot}>
      <ErrorBoundary>
        <Shell />
      </ErrorBoundary>
    </AppProvider>
  );
}

function Shell() {
  const { page, showOnboarding } = useApp();
  return (
    <>
      <div className="app-shell">
        <Sidebar />
        <div className="main-area">
          <Topbar />
          <div className="page-scroll" data-page={page}>
            {page === 'dashboard' && <DashboardPage />}
            {page === 'submissions' && <SubmissionsPage />}
            {page === 'library' && <LibraryPage />}
            {page === 'customers' && <CustomersPage />}
            {page === 'notifications' && <NotificationsPage />}
            {page === 'qr' && <QrStudioPage />}
            {page === 'settings' && <SettingsPage />}
          </div>
        </div>
      </div>
      <UploadPopup />
      <Toasts />
      {showOnboarding && <Onboarding />}
    </>
  );
}
