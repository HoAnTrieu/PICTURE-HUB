import type { DashboardStats, NetworkInfo } from '../shared/types';
import type { Repo } from './repo';
import type { SettingsStore } from './settings';
import type { CertManager } from './https';
import type { SyncService } from './sync';
import { diskUsage } from './storage';
import { accessUrls, bindAddress, lanAddresses } from './net';

export function currentNetwork(
  settings: SettingsStore,
  certs: CertManager,
  serverRunning: boolean,
  serverUrls?: string[],
): NetworkInfo {
  const cfg = settings.get();
  const ips = lanAddresses().map((x) => x.address);
  const urls = serverUrls ?? accessUrls(cfg.https.domain, cfg.network.port, ips);
  const httpsStatus = certs.status();
  return {
    lanIps: ips,
    accessUrls: urls,
    primaryUrl: urls[0] ?? '',
    online: ips.length > 0,
    hotspot: ips.some((ip) => ip.startsWith('192.168.137.')),
    paused: cfg.network.paused,
    serverRunning,
    httpsMode: httpsStatus.mode,
    httpsSecure: httpsStatus.secure,
    domain: cfg.https.domain || null,
    certExpiresAt: httpsStatus.expiresAt,
    certDaysLeft: httpsStatus.daysLeft,
    port: cfg.network.port,
  };
}

export function primaryAccessUrl(settings: SettingsStore): string {
  const cfg = settings.get();
  const bound = bindAddress(cfg.https.lanIp);
  const ips = bound === '127.0.0.1' ? [] : [bound];
  if (cfg.https.domain) return accessUrls(cfg.https.domain, cfg.network.port, ips)[0];
  return accessUrls('', cfg.network.port, ips)[0] ?? `https://localhost:${cfg.network.port}`;
}

export async function buildDashboard(input: {
  repo: Repo;
  settings: SettingsStore;
  certs: CertManager;
  sync: SyncService;
  serverRunning: boolean;
  serverUrls?: string[];
  days?: number;
  from?: string;
  to?: string;
}): Promise<DashboardStats> {
  const { repo, settings, certs, sync } = input;
  const cfg = settings.get();
  const days = Math.min(365, Math.max(1, input.days ?? 30));
  const to = input.to ? new Date(input.to) : new Date();
  const from = input.from ? new Date(input.from) : new Date(to.getTime() - (days - 1) * 86400000);
  const fromIso = from.toISOString();
  const toIso = new Date(to.getTime() + 86399999).toISOString();

  const totals = repo.totals();
  const today = repo.todayCounts();
  const usage = await diskUsage(cfg.storage.root);
  const lowSpace = usage.freeBytes > 0 && (usage.freeBytes < 5 * 1024 ** 3 || usage.freeBytes / Math.max(1, usage.totalBytes) < 0.08);

  const seriesMap = new Map(repo.series(fromIso, toIso).map((s) => [s.date, s]));
  const series: DashboardStats['series'] = [];
  const cursor = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  while (cursor <= end && series.length < 400) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
    series.push(seriesMap.get(key) ?? { date: key, photos: 0, submissions: 0 });
    cursor.setDate(cursor.getDate() + 1);
  }

  return {
    photosTotal: totals.photosTotal,
    photosToday: today.photos,
    submissionsTotal: totals.submissionsTotal,
    submissionsToday: today.submissions,
    customersTotal: totals.customersTotal,
    newCustomers: repo.newCustomersBetween(fromIso, toIso),
    returningCustomers: repo.returningCustomers(),
    pending: totals.pending,
    duplicates: totals.duplicates,
    storage: {
      root: cfg.storage.root,
      usedBytes: usage.usedBytes,
      freeBytes: usage.freeBytes,
      totalBytes: usage.totalBytes,
      photoBytes: totals.photoBytes,
      photoCount: totals.photosTotal,
      lowSpace,
    },
    network: currentNetwork(settings, certs, input.serverRunning, input.serverUrls),
    sync: sync.status(),
    series,
    recent: repo.recentActivity(12),
    topCustomers: repo.topCustomers(5),
  };
}
