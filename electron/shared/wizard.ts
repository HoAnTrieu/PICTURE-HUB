import type { BrandInfo, HttpsStatus } from './types';

export interface LanInterface {
  name: string;
  address: string;
  cidr: string | null;
  recommended: boolean;
}

export interface WizardInit {
  brand: BrandInfo;
  theme: 'light' | 'dark';
  domain: string;
  provider: 'duckdns' | 'manual';
  selectedIp: string;
  interfaces: LanInterface[];
  https: HttpsStatus;
  accessUrl: string;
  tokenSaved: boolean;
  paired: boolean;
}

export interface WizardCheck {
  ok: boolean;
  domain: string;
  ip: string;
  message: string;
}

export interface DnsCheckView {
  domain: string;
  expected: string;
  system: string[];
  public: string[];
  systemMatches: boolean;
  publicMatches: boolean;
  rebindingSuspected: boolean;
  message: string;
}

export interface WizardProgressEvent {
  step: 'dns' | 'staging' | 'production' | 'installed' | 'error';
  message: string;
  percent: number;
}

export interface WizardSaveInput {
  subdomain: string;
  token?: string;
  ip: string;
}

export interface WizardApi {
  init(): Promise<WizardInit>;
  check(input: { subdomain: string; token: string; ip: string }): Promise<WizardCheck>;
  save(input: WizardSaveInput): Promise<WizardInit>;
  dnsCheck(): Promise<DnsCheckView>;
  start(): Promise<HttpsStatus>;
  qr(): Promise<string>;
  openDuckdns(): Promise<void>;
  openMain(): Promise<void>;
  onProgress(cb: (event: WizardProgressEvent) => void): () => void;
}

declare global {
  interface Window {
    hhWizard: WizardApi;
  }
}
