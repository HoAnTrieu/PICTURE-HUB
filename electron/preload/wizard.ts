import { contextBridge, ipcRenderer } from 'electron';
import type { WizardApi, WizardProgressEvent } from '../shared/wizard';

const pair =
  process.argv.find((arg) => arg.startsWith('--hh-pair='))?.slice('--hh-pair='.length) ??
  '';

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> =>
  ipcRenderer.invoke(channel, { pair, args }) as Promise<T>;

const api: WizardApi = {
  init: () => invoke('wizard:init'),
  check: (input) => invoke('wizard:check', input),
  save: (input) => invoke('wizard:save', input),
  dnsCheck: () => invoke('wizard:dns'),
  start: () => invoke('wizard:start'),
  qr: () => invoke('wizard:qr'),
  openDuckdns: () => invoke('wizard:open-duckdns'),
  openMain: () => invoke('wizard:open-main'),
  onProgress: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: WizardProgressEvent) => cb(payload);
    ipcRenderer.on('wizard:event', listener);
    return () => ipcRenderer.removeListener('wizard:event', listener);
  },
};

contextBridge.exposeInMainWorld('hhWizard', api);
