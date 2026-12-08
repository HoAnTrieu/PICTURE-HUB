import type {
  AppEvent,
  AppSettings,
  BackupEntry,
  BackupResult,
  Bootstrap,
  BrandInfo,
  Customer,
  CustomerDetail,
  CustomerPage,
  CustomerQuery,
  DashboardStats,
  DiagnosticInfo,
  HttpsStatus,
  NetworkInfo,
  Notification,
  Photo,
  PhotoPage,
  PhotoQuery,
  SettingsPatch,
  SubmissionPage,
  SubmissionQuery,
  SubmissionStatus,
  SubmissionSummary,
  SyncState,
} from './types';

export interface QrPayload {
  brand: BrandInfo;
  wifiConfigured: boolean;
  wifiQr: string | null;
  accessQr: string;
  accessUrl: string;
  ssid: string;
  instructions: string[];
  title: string;
  subtitle: string;
  eyebrow: string;
  studioTitle: string;
  studioSubtitle: string;
  perks: { title: string; text: string }[];
  footerNote: string;
  accessLabel: string;
  accent: string;
  logoDataUrl: string | null;
}

export interface PhotoExportResult {
  ok: boolean;
  count: number;
  message: string;
}

export interface HhApi {
  app: {
    bootstrap(): Promise<Bootstrap>;
    dashboard(opts?: { days?: number; from?: string; to?: string }): Promise<DashboardStats>;
    diagnostics(): Promise<DiagnosticInfo>;
    logs(limit?: number): Promise<{ at: string; level: string; scope: string; message: string }[]>;
    onEvent(cb: (event: AppEvent) => void): () => void;
  };
  settings: {
    get(): Promise<AppSettings>;
    update(patch: SettingsPatch): Promise<AppSettings>;
    updateBrand(name: string): Promise<{ settings: AppSettings; brand: BrandInfo }>;
    restoreBrand(): Promise<{ settings: AppSettings; brand: BrandInfo }>;
    chooseStorage(): Promise<string | null>;
    chooseBackupFolder(): Promise<string | null>;
    chooseSound(): Promise<string | null>;
    testSound(): Promise<void>;
  };
  submissions: {
    list(q: SubmissionQuery): Promise<SubmissionPage>;
    get(id: number): Promise<SubmissionSummary | null>;
    photos(id: number): Promise<Photo[]>;
    setStatus(id: number, status: SubmissionStatus): Promise<void>;
    setNote(id: number, note: string): Promise<void>;
    assign(id: number, customerId: number): Promise<SubmissionSummary>;
    revealFolder(id: number): Promise<void>;
  };
  photos: {
    list(q: PhotoQuery): Promise<PhotoPage>;
    get(id: number): Promise<Photo | null>;
    trash(ids: number[]): Promise<{ moved: number }>;
    restore(ids: number[]): Promise<{ restored: number }>;
    emptyTrash(): Promise<{ deleted: number }>;
    trashList(): Promise<Photo[]>;
    reveal(id: number): Promise<void>;
    open(id: number): Promise<void>;
    exportCopy(ids: number[]): Promise<PhotoExportResult>;
    copyPaths(ids: number[]): Promise<number>;
  };
  customers: {
    list(q: CustomerQuery): Promise<CustomerPage>;
    get(id: number): Promise<CustomerDetail | null>;
    update(
      id: number,
      patch: { name?: string; email?: string | null; notes?: string | null; tier?: 'auto' | 'vip' },
    ): Promise<Customer | null>;
    merge(sourceId: number, targetId: number): Promise<Customer>;
    exportCsv(): Promise<{ ok: boolean; path?: string; count: number }>;
  };
  notifications: {
    list(): Promise<Notification[]>;
    unread(): Promise<number>;
    markRead(id: number): Promise<void>;
    markAllRead(): Promise<void>;
    remove(id: number): Promise<{ removed: number }>;
    removeRead(): Promise<{ removed: number }>;
    removeAll(): Promise<{ removed: number }>;
  };
  qr: {
    data(): Promise<QrPayload>;
    exportPng(): Promise<{ ok: boolean; path?: string; message: string }>;
    exportPdf(): Promise<{ ok: boolean; path?: string; message: string }>;
    print(): Promise<{ ok: boolean; message: string }>;
    saveLogo(): Promise<string | null>;
  };
  https: {
    status(): Promise<HttpsStatus>;
    issue(manual: boolean): Promise<HttpsStatus>;
    setDuckdnsToken(token: string | null): Promise<HttpsStatus>;
    verifyManual(): Promise<void>;
    cancelManual(): Promise<void>;
  };
  sync: {
    run(): Promise<SyncState>;
    status(): Promise<SyncState>;
  };
  network: {
    info(): Promise<NetworkInfo>;
    pause(paused: boolean): Promise<NetworkInfo>;
  };
  backup: {
    list(): Promise<BackupEntry[]>;
    run(): Promise<BackupResult>;
    restore(path: string): Promise<BackupResult>;
  };
  system: {
    openDataFolder(): Promise<void>;
    openPath(target: string): Promise<void>;
    openExternal(url: string): Promise<void>;
    quit(): Promise<void>;
    restart(): Promise<void>;
    setZoom(factor: number): Promise<void>;
    openDomainWizard(): Promise<void>;
  };
}

declare global {
  interface Window {
    hh: HhApi;
  }
}
