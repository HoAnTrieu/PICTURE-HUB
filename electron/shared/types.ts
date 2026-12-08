export const APP_ID = 'com.hunghub.app';
export const FIXED_BRAND_PART = 'HUB';
export const DEFAULT_BRAND_NAME = 'Photohub';
export const DEFAULT_PORT = 8443;

export interface BrandInfo {
  name: string;
  full: string;
  fixed: string;
  defaultName: string;
}

export type ThemeMode = 'light' | 'dark' | 'system';
export type SubmissionStatus = 'new' | 'processing' | 'done';
export type PhotoStatus = 'active' | 'missing' | 'trashed' | 'deleted';
export type CustomerTier = 'new' | 'returning' | 'vip';

export interface QrPerk {
  title: string;
  text: string;
}

export interface QrSettings {
  ssid: string;
  password: string;
  security: 'WPA' | 'WEP' | 'nopass';
  title: string;
  subtitle: string;
  eyebrow: string;
  studioTitle: string;
  studioSubtitle: string;
  perks: QrPerk[];
  footerNote: string;
  accessLabel: string;
  instructions: string[];
  accent: string;
  logoDataUrl: string | null;
}

export interface AppSettings {
  brand: { name: string };
  appearance: { theme: ThemeMode };
  storage: { root: string };
  upload: { maxFileMb: number; maxFiles: number; chunkMb: number };
  notifications: {
    enabled: boolean;
    sound: 'chime' | 'custom' | 'none';
    customSound: string | null;
    desktopPopup: boolean;
    popupSeconds: number;
  };
  network: { port: number; allowedCidrs: string[]; paused: boolean };
  https: {
    mode: 'selfsigned' | 'acme';
    domain: string;
    email: string;
    provider: 'duckdns' | 'manual';
    staging: boolean;
    autoRenew: boolean;
    lastIssuedAt: string | null;
    expiresAt: string | null;
    lanIp: string;
  };
  sync: { enabled: boolean; watch: boolean; lastRunAt: string | null };
  backup: {
    enabled: boolean;
    folder: string;
    includePhotos: boolean;
    time: string;
    keep: number;
    lastRunAt: string | null;
  };
  startup: { openAtLogin: boolean; minimizeToTray: boolean; closeToTray: boolean };
  retention: { enabled: boolean; days: number; action: 'trash' };
  firstRun: { completed: boolean };
  qr: QrSettings;
}

export type SettingsPatch = {
  [K in keyof AppSettings]?: Partial<AppSettings[K]>;
};

export interface PublicConfig {
  brand: BrandInfo;
  paused: boolean;
  maxFileMb: number;
  maxFiles: number;
  chunkMb: number;
  accept: string[];
  accessUrl: string;
  httpsSecure: boolean;
}

export interface Customer {
  id: number;
  publicId: string;
  phone: string;
  name: string;
  email: string | null;
  notes: string | null;
  tier: CustomerTier;
  submissionCount: number;
  photoCount: number;
  firstVisitAt: string | null;
  lastVisitAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDetail extends Customer {
  submissions: SubmissionSummary[];
}

export interface SubmissionSummary {
  id: number;
  code: string;
  customerId: number | null;
  customerName: string | null;
  customerPhone: string | null;
  status: SubmissionStatus;
  note: string | null;
  photoCount: number;
  totalBytes: number;
  duplicateCount: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  source: 'web' | 'sync' | 'import';
  coverPhotoId: number | null;
}

export interface Photo {
  id: number;
  submissionId: number | null;
  customerId: number | null;
  relPath: string;
  fileName: string;
  ext: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  sha256: string | null;
  status: PhotoStatus;
  duplicateOfId: number | null;
  trashPath: string | null;
  createdAt: string;
  updatedAt: string;
  submissionCode: string | null;
  customerName: string | null;
  customerPhone: string | null;
}

export interface Notification {
  id: number;
  submissionId: number | null;
  title: string;
  body: string;
  photoCount: number;
  createdAt: string;
  readAt: string | null;
  customerName: string | null;
  customerPhone: string | null;
  coverPhotoId: number | null;
}

export interface ActivityEntry {
  id: number;
  type: string;
  message: string;
  meta: Record<string, unknown> | null;
  createdAt: string;
}

export interface StorageInfo {
  root: string;
  usedBytes: number;
  freeBytes: number;
  totalBytes: number;
  photoBytes: number;
  photoCount: number;
  lowSpace: boolean;
}

export interface NetworkInfo {
  lanIps: string[];
  accessUrls: string[];
  primaryUrl: string;
  online: boolean;
  hotspot: boolean;
  paused: boolean;
  serverRunning: boolean;
  httpsMode: 'selfsigned' | 'acme';
  httpsSecure: boolean;
  domain: string | null;
  certExpiresAt: string | null;
  certDaysLeft: number | null;
  port: number;
}

export interface SyncState {
  running: boolean;
  lastRunAt: string | null;
  added: number;
  updated: number;
  missing: number;
  unmatched: number;
  error: string | null;
}

export interface DashboardStats {
  photosTotal: number;
  photosToday: number;
  submissionsTotal: number;
  submissionsToday: number;
  customersTotal: number;
  newCustomers: number;
  returningCustomers: number;
  pending: number;
  duplicates: number;
  storage: StorageInfo;
  network: NetworkInfo;
  sync: SyncState;
  series: { date: string; photos: number; submissions: number }[];
  recent: ActivityEntry[];
  topCustomers: { id: number; name: string; phone: string; photoCount: number }[];
}

export interface PhotoQuery {
  search?: string;
  from?: string;
  to?: string;
  customerId?: number | null;
  submissionId?: number | null;
  format?: string;
  status?: PhotoStatus | 'all';
  sort?: 'newest' | 'oldest' | 'name' | 'size';
  limit?: number;
  offset?: number;
}

export interface PhotoPage {
  items: Photo[];
  total: number;
  limit: number;
  offset: number;
  formats: { ext: string; count: number }[];
}

export interface SubmissionQuery {
  search?: string;
  status?: SubmissionStatus | 'all';
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export interface SubmissionPage {
  items: SubmissionSummary[];
  total: number;
  counts: { all: number; new: number; processing: number; done: number };
}

export interface CustomerQuery {
  search?: string;
  tier?: CustomerTier | 'all';
  limit?: number;
  offset?: number;
  sort?: 'recent' | 'name' | 'photos';
}

export interface CustomerPage {
  items: Customer[];
  total: number;
}

export interface UploadFileInput {
  fileId: string;
  name: string;
  size: number;
  type?: string;
}

export interface UploadStateFile {
  fileId: string;
  name: string;
  size: number;
  received: number;
  status: 'pending' | 'uploading' | 'complete' | 'error';
  error?: string | null;
  photoId: number | null;
}

export interface UploadState {
  uploadId: string;
  status: 'open' | 'complete' | 'abandoned';
  files: UploadStateFile[];
  receiptCode: string | null;
  createdAt: string;
}

export interface ReceiptInfo {
  code: string;
  status: 'open' | 'complete';
  photoCount: number;
  createdAt: string;
}

export interface BrandValidation {
  ok: boolean;
  value: string;
  error?: string;
}

export interface AppPaths {
  userData: string;
  db: string;
  thumbnails: string;
  logs: string;
  certs: string;
  backup: string;
}

export interface HttpsStatus {
  mode: 'selfsigned' | 'acme';
  domain: string | null;
  provider: 'duckdns' | 'manual';
  duckdnsConfigured: boolean;
  expiresAt: string | null;
  daysLeft: number | null;
  secure: boolean;
  running: boolean;
  error: string | null;
  issuing: boolean;
  staging: boolean;
  pendingManual: { fqdn: string; value: string; domain: string } | null;
  accessUrls: string[];
}

export interface Bootstrap {
  settings: AppSettings;
  brand: BrandInfo;
  stats: DashboardStats;
  paths: AppPaths;
  version: string;
  firstRun: boolean;
  platform: string;
}

export type AppEvent =
  | { type: 'upload:completed'; notification: Notification; photos: Photo[]; submission: SubmissionSummary }
  | { type: 'notification:new'; notification: Notification }
  | { type: 'brand:updated'; brand: BrandInfo }
  | { type: 'settings:updated'; settings: AppSettings }
  | { type: 'sync:state'; state: SyncState }
  | { type: 'network:changed'; network: NetworkInfo }
  | { type: 'https:status'; status: HttpsStatus }
  | { type: 'stats:changed' }
  | { type: 'navigate'; page: 'dashboard' | 'submissions' | 'library' | 'customers' | 'notifications' | 'qr' | 'settings' }
  | { type: 'toast'; kind: 'success' | 'error' | 'info'; message: string };

export interface BackupResult {
  ok: boolean;
  path?: string;
  message: string;
}

export interface BackupEntry {
  name: string;
  path: string;
  size: number;
  mtime: string;
}

export interface DiagnosticInfo {
  version: string;
  electron: string;
  node: string;
  platform: string;
  userData: string;
  dbSize: number;
  photoCount: number;
  storageRoot: string;
  freeBytes: number;
  httpsMode: string;
  domain: string | null;
  lanIps: string[];
  errors: number;
}
