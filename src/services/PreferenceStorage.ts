export interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class Preferences implements PreferenceStorage {
  constructor(
    private readonly storage: PreferenceStorage,
    private readonly legacy?: PreferenceStorage,
  ) {}

  getItem(key: string): string | null {
    const stored: string | null = this.storage.getItem(key);
    if (stored !== null || !this.legacy) return stored;
    let previous: string | null = null;
    try { previous = this.legacy.getItem(key); } catch { /* Legacy storage may be unavailable. */ }
    if (previous !== null) this.setItem(key, previous);
    return previous;
  }

  setItem(key: string, value: string): void {
    try { this.storage.setItem(key, value); }
    catch (error) {
      console.error('Failed to persist preference:', key, error);
      throw error;
    }
  }
}
