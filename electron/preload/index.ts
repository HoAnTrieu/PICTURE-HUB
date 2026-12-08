import { contextBridge, ipcRenderer } from 'electron';
import type { HhApi } from '../shared/api';
import type { AppEvent } from '../shared/types';

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> => ipcRenderer.invoke(channel, ...args) as Promise<T>;

const api: HhApi = {
  app: {
    bootstrap: () => invoke('app:bootstrap'),
    dashboard: (opts) => invoke('app:dashboard', opts),
    diagnostics: () => invoke('app:diagnostics'),
    logs: (limit) => invoke('app:logs', limit),
    onEvent: (cb) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: AppEvent) => cb(payload);
      ipcRenderer.on('app:event', listener);
      return () => ipcRenderer.removeListener('app:event', listener);
    },
  },
  settings: {
    get: () => invoke('settings:get'),
    update: (patch) => invoke('settings:update', patch),
    updateBrand: (name) => invoke('settings:brand', name),
    restoreBrand: () => invoke('settings:brand-restore'),
    chooseStorage: () => invoke('settings:choose-storage'),
    chooseBackupFolder: () => invoke('settings:choose-backup-folder'),
    chooseSound: () => invoke('settings:choose-sound'),
    testSound: () => invoke('settings:test-sound'),
  },
  submissions: {
    list: (q) => invoke('submissions:list', q),
    get: (id) => invoke('submissions:get', id),
    photos: (id) => invoke('submissions:photos', id),
    setStatus: (id, status) => invoke('submissions:status', id, status),
    setNote: (id, note) => invoke('submissions:note', id, note),
    assign: (id, customerId) => invoke('submissions:assign', id, customerId),
    revealFolder: (id) => invoke('submissions:reveal', id),
  },
  photos: {
    list: (q) => invoke('photos:list', q),
    get: (id) => invoke('photos:get', id),
    trash: (ids) => invoke('photos:trash', ids),
    restore: (ids) => invoke('photos:restore', ids),
    emptyTrash: () => invoke('photos:empty-trash'),
    trashList: () => invoke('photos:trash-list'),
    reveal: (id) => invoke('photos:reveal', id),
    open: (id) => invoke('photos:open', id),
    exportCopy: (ids) => invoke('photos:export', ids),
    copyPaths: (ids) => invoke('photos:copy-paths', ids),
  },
  customers: {
    list: (q) => invoke('customers:list', q),
    get: (id) => invoke('customers:get', id),
    update: (id, patch) => invoke('customers:update', id, patch),
    merge: (sourceId, targetId) => invoke('customers:merge', sourceId, targetId),
    exportCsv: () => invoke('customers:export'),
  },
  notifications: {
    list: () => invoke('notifications:list'),
    unread: () => invoke('notifications:unread'),
    markRead: (id) => invoke('notifications:read', id),
    markAllRead: () => invoke('notifications:read-all'),
    remove: (id) => invoke('notifications:delete', id),
    removeRead: () => invoke('notifications:delete-read'),
    removeAll: () => invoke('notifications:delete-all'),
  },
  qr: {
    data: () => invoke('qr:data'),
    exportPng: () => invoke('qr:export-png'),
    exportPdf: () => invoke('qr:export-pdf'),
    print: () => invoke('qr:print'),
    saveLogo: () => invoke('qr:save-logo'),
  },
  https: {
    status: () => invoke('https:status'),
    issue: (manual) => invoke('https:issue', manual),
    setDuckdnsToken: (token) => invoke('https:set-duckdns-token', token),
    verifyManual: () => invoke('https:verify'),
    cancelManual: () => invoke('https:cancel'),
  },
  sync: {
    run: () => invoke('sync:run'),
    status: () => invoke('sync:status'),
  },
  network: {
    info: () => invoke('network:info'),
    pause: (paused) => invoke('network:pause', paused),
  },
  backup: {
    list: () => invoke('backup:list'),
    run: () => invoke('backup:run'),
    restore: (path) => invoke('backup:restore', path),
  },
  system: {
    openDataFolder: () => invoke('system:open-data'),
    openPath: (target) => invoke('system:open-path', target),
    openExternal: (url) => invoke('system:open-external', url),
    quit: () => invoke('system:quit'),
    restart: () => invoke('system:restart'),
    setZoom: (factor) => invoke('system:set-zoom', factor),
    openDomainWizard: () => invoke('system:open-domain-wizard'),
  },
};

contextBridge.exposeInMainWorld('hh', api);
