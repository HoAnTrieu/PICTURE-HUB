import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppEvent,
  AppSettings,
  Bootstrap,
  BrandInfo,
  DashboardStats,
  Notification,
  Photo,
  SubmissionSummary,
} from '../../electron/shared/types';

export type Page = 'dashboard' | 'submissions' | 'library' | 'customers' | 'notifications' | 'qr' | 'settings';

export interface ToastItem {
  id: number;
  kind: 'success' | 'error' | 'info';
  message: string;
  title?: string;
}

export interface UploadPopup {
  submission: SubmissionSummary;
  notification: Notification;
  photos: Photo[];
}

interface AppContextValue {
  boot: Bootstrap;
  settings: AppSettings;
  brand: BrandInfo;
  stats: DashboardStats;
  statsVersion: number;
  refreshStats: () => Promise<void>;
  applySettings: (settings: AppSettings) => void;
  page: Page;
  navigate: (page: Page) => void;
  resolvedTheme: 'light' | 'dark';
  setTheme: (theme: AppSettings['appearance']['theme']) => void;
  toasts: ToastItem[];
  toast: (kind: ToastItem['kind'], message: string, title?: string) => void;
  dismissToast: (id: number) => void;
  unread: number;
  setUnread: (n: number) => void;
  refreshUnread: () => Promise<void>;
  popup: UploadPopup | null;
  popups: UploadPopup[];
  dismissPopup: (id: number) => void;
  globalSearch: string;
  setGlobalSearch: (value: string) => void;
  focusSubmission: number | null;
  setFocusSubmission: (id: number | null) => void;
  showOnboarding: boolean;
  setShowOnboarding: (value: boolean) => void;
  reloadBootstrap: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('App context missing');
  return ctx;
}

function applyThemeAttribute(theme: AppSettings['appearance']['theme']) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  return dark ? 'dark' : 'light';
}

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [
      { f: 880, t: 0, d: 0.16 },
      { f: 1174.66, t: 0.13, d: 0.24 },
      { f: 1567.98, t: 0.27, d: 0.32 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = n.f;
      gain.gain.setValueAtTime(0.0001, now + n.t);
      gain.gain.exponentialRampToValueAtTime(0.16, now + n.t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.d);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.05);
    }
    setTimeout(() => ctx.close().catch(() => undefined), 1200);
  } catch {
    /* ignore */
  }
}

export function playNotificationSound(settings: AppSettings) {
  if (!settings.notifications.enabled || settings.notifications.sound === 'none') return;
  if (settings.notifications.sound === 'custom' && settings.notifications.customSound) {
    const name = settings.notifications.customSound.replace(/^sound:/, '');
    const audio = new Audio(`hhmedia://sound/${encodeURIComponent(name)}`);
    audio.volume = 0.85;
    void audio.play().catch(() => playChime());
    return;
  }
  playChime();
}

export function AppProvider({ boot, children }: { boot: Bootstrap; children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(boot.settings);
  const [brand, setBrand] = useState<BrandInfo>(boot.brand);
  const [stats, setStats] = useState<DashboardStats>(boot.stats);
  const [statsVersion, setStatsVersion] = useState(0);
  const [page, setPage] = useState<Page>('dashboard');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [popups, setPopups] = useState<UploadPopup[]>([]);
  const popupsRef = useRef<UploadPopup[]>([]);
  const [globalSearch, setGlobalSearch] = useState('');
  const [focusSubmission, setFocusSubmission] = useState<number | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(boot.firstRun);
  const [theme, setThemeState] = useState<'light' | 'dark'>(() => applyThemeAttribute(boot.settings.appearance.theme));
  const statsTimer = useRef<number | null>(null);
  const toastTimers = useRef(new Map<number, number>());
  const toastId = useRef(1);

  const toast = useCallback((kind: ToastItem['kind'], message: string, title?: string) => {
    const id = toastId.current++;
    setToasts((list) => [...list.slice(-3), { id, kind, message, title }]);
    const timer = window.setTimeout(() => {
      toastTimers.current.delete(id);
      setToasts((list) => list.filter((t) => t.id !== id));
    }, 4600);
    toastTimers.current.set(id, timer);
  }, []);

  const dismissToast = useCallback((id: number) => {
    const timer = toastTimers.current.get(id);
    if (timer) window.clearTimeout(timer);
    toastTimers.current.delete(id);
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const refreshStats = useCallback(async () => {
    if (statsTimer.current) window.clearTimeout(statsTimer.current);
    statsTimer.current = window.setTimeout(async () => {
      try {
        const next = await window.hh.app.dashboard();
        setStats(next);
      } catch {
        /* ignore */
      }
    }, 350);
  }, []);

  const refreshUnread = useCallback(async () => {
    try {
      setUnread(await window.hh.notifications.unread());
    } catch {
      /* ignore */
    }
  }, []);

  const applySettings = useCallback((next: AppSettings) => {
    setSettings(next);
    setBrand((b) => ({ ...b, name: next.brand.name, full: `${next.brand.name} ${b.fixed}` }));
    setThemeState(applyThemeAttribute(next.appearance.theme));
  }, []);

  const setTheme = useCallback(
    (next: AppSettings['appearance']['theme']) => {
      applySettings({ ...settings, appearance: { ...settings.appearance, theme: next } });
      void window.hh.settings.update({ appearance: { theme: next } }).catch(() => undefined);
    },
    [settings, applySettings],
  );

  const navigate = useCallback((next: Page) => {
    setPage(next);
    const scroller = document.querySelector('.page-scroll');
    scroller?.scrollTo({ top: 0 });
  }, []);

  const dismissPopup = useCallback(
    (notificationId: number) => {
      const target = popupsRef.current.find((p) => p.notification.id === notificationId);
      popupsRef.current = popupsRef.current.filter((p) => p.notification.id !== notificationId);
      setPopups((list) => list.filter((p) => p.notification.id !== notificationId));
      if (target && !target.notification.readAt) {
        setUnread((n) => Math.max(0, n - 1));
        void window.hh.notifications
          .markRead(notificationId)
          .then(() => refreshUnread())
          .catch(() => undefined);
      }
    },
    [refreshUnread],
  );

  const reloadBootstrap = useCallback(async () => {
    const bootNext = await window.hh.app.bootstrap();
    applySettings(bootNext.settings);
    setBrand(bootNext.brand);
    setStats(bootNext.stats);
    setStatsVersion((v) => v + 1);
  }, [applySettings]);

  useEffect(() => {
    document.title = `${brand.full} — Quản trị`;
  }, [brand.full]);

  useEffect(() => {
    void refreshUnread();
  }, [refreshUnread]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (settings.appearance.theme === 'system') setThemeState(applyThemeAttribute('system'));
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings.appearance.theme]);

  useEffect(() => {
    const unsubscribe = window.hh.app.onEvent((event: AppEvent) => {
      if (event.type === 'upload:completed') {
        const popup = { submission: event.submission, notification: event.notification, photos: event.photos };
        popupsRef.current = [popup, ...popupsRef.current.filter((p) => p.notification.id !== popup.notification.id)].slice(0, 3);
        setPopups(popupsRef.current);
        playNotificationSound(settings);
        setUnread((n) => n + 1);
        void refreshStats();
        setStatsVersion((v) => v + 1);
      } else if (event.type === 'brand:updated') {
        setBrand(event.brand);
        setSettings((s) => ({ ...s, brand: { name: event.brand.name } }));
      } else if (event.type === 'settings:updated') {
        applySettings(event.settings);
      } else if (event.type === 'stats:changed') {
        void refreshStats();
        setStatsVersion((v) => v + 1);
      } else if (event.type === 'sync:state') {
        setStats((s) => ({ ...s, sync: event.state }));
        if (event.state.error) toast('error', event.state.error, 'Đồng bộ thư viện');
      } else if (event.type === 'network:changed') {
        setStats((s) => ({ ...s, network: event.network }));
        setStatsVersion((v) => v + 1);
      } else if (event.type === 'toast') {
        toast(event.kind, event.message);
      } else if (event.type === 'navigate') {
        setPage(event.page);
      } else if (event.type === 'https:status') {
        setStats((s) => ({
          ...s,
          network: {
            ...s.network,
            httpsSecure: event.status.secure,
            httpsMode: event.status.mode,
            certExpiresAt: event.status.expiresAt,
            certDaysLeft: event.status.daysLeft,
          },
        }));
      }
    });
    return unsubscribe;
  }, [applySettings, refreshStats, settings, toast]);

  useEffect(
    () => () => {
      if (statsTimer.current) window.clearTimeout(statsTimer.current);
      for (const timer of toastTimers.current.values()) window.clearTimeout(timer);
      toastTimers.current.clear();
    },
    [],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      boot,
      settings,
      brand,
      stats,
      statsVersion,
      refreshStats,
      applySettings,
      page,
      navigate,
      resolvedTheme: theme,
      setTheme,
      toasts,
      toast,
      dismissToast,
      unread,
      setUnread,
      refreshUnread,
      popup: popups[0] ?? null,
      popups,
      dismissPopup,
      globalSearch,
      setGlobalSearch,
      focusSubmission,
      setFocusSubmission,
      showOnboarding,
      setShowOnboarding,
      reloadBootstrap,
    }),
    [
      boot,
      settings,
      brand,
      stats,
      statsVersion,
      refreshStats,
      applySettings,
      page,
      navigate,
      theme,
      setTheme,
      toasts,
      toast,
      dismissToast,
      unread,
      refreshUnread,
      popups,
      dismissPopup,
      globalSearch,
      focusSubmission,
      showOnboarding,
      reloadBootstrap,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
