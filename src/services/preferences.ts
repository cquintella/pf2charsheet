import { Preferences, type PreferenceStorage } from './PreferenceStorage';
import { LockedSheets } from './LockedSheets';

class BrowserPreferenceStorage implements PreferenceStorage {
  getItem(key: string): string | null { return window.localStorage.getItem(key); }
  setItem(key: string, value: string): void { window.localStorage.setItem(key, value); }
}

/** Keeps synchronous React initializers while serializing writes to the shared user DB. */
class HttpPreferenceStorage implements PreferenceStorage {
  private values: Record<string, string> = {};
  private pending: Promise<void> = Promise.resolve();

  constructor(private readonly legacy: PreferenceStorage) {}

  async initialize(): Promise<void> {
    const response: Response = await fetch('/api/preferences');
    if (!response.ok) throw new Error('Failed to load preferences');
    this.values = await response.json() as Record<string, string>;
    const pendingValues: Record<string, string> = {};
    for (const key of this.pendingKeys()) {
      const value: string | null = this.legacy.getItem(key);
      if (value !== null) pendingValues[key] = value;
    }
    if (Object.keys(pendingValues).length) {
      const saved: Response = await fetch('/api/preferences', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: pendingValues }),
      });
      if (!saved.ok) throw new Error('Failed to recover pending preferences');
      this.values = await saved.json() as Record<string, string>;
      this.legacy.setItem('pf2e_pending_preferences', '[]');
    }
  }

  private pendingKeys(): string[] {
    try {
      const keys: unknown = JSON.parse(this.legacy.getItem('pf2e_pending_preferences') || '[]');
      return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string' && key.startsWith('pf2e_') && key !== 'pf2e_pending_preferences') : [];
    } catch { return []; }
  }

  getItem(key: string): string | null { return this.values[key] ?? null; }

  setItem(key: string, value: string): void {
    if (this.values[key] === value) return;
    this.values[key] = value;
    // A local copy survives closing a browser tab before an HTTP write completes.
    try {
      this.legacy.setItem(key, value);
      this.legacy.setItem('pf2e_pending_preferences', JSON.stringify([...new Set([...this.pendingKeys(), key])]));
    } catch { /* The server remains authoritative. */ }
    this.pending = this.pending.then(async () => {
      const response: Response = await fetch('/api/preferences', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: { [key]: value } }),
      });
      if (!response.ok) throw new Error('Failed to save preferences');
      if (this.values[key] === value) {
        try { this.legacy.setItem('pf2e_pending_preferences', JSON.stringify(this.pendingKeys().filter(entry => entry !== key))); }
        catch { /* Replaying the same value on startup is safe. */ }
      }
    }).catch((error: unknown) => { console.error('Failed to persist preference:', key, error); });
  }
}

export class PreferenceBootstrap {
  constructor(private readonly remote?: HttpPreferenceStorage) {}
  async initialize(): Promise<void> {
    if (this.remote) await this.remote.initialize();
  }
}

const browserStorage: PreferenceStorage = new BrowserPreferenceStorage();
const desktopStorage: PreferenceStorage | undefined = window.electronAPI?.preferences;
const remoteStorage: HttpPreferenceStorage | undefined = desktopStorage ? undefined : new HttpPreferenceStorage(browserStorage);
export const preferenceBootstrap: PreferenceBootstrap = new PreferenceBootstrap(remoteStorage);
export const preferences: Preferences = new Preferences(desktopStorage ?? remoteStorage!, browserStorage);
export const lockedSheets: LockedSheets = new LockedSheets(preferences);
