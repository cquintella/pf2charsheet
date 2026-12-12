import type { PreferenceStorage } from './PreferenceStorage';

/** Remembers which character sheets the user locked against edits, across restarts. */
export class LockedSheets {
  private static readonly KEY: string = 'pf2e_locked_sheets';

  constructor(private readonly storage: PreferenceStorage) {}

  isLocked(characterId: string): boolean {
    return this.read().has(characterId);
  }

  setLocked(characterId: string, locked: boolean): void {
    const ids: Set<string> = this.read();
    if (locked) ids.add(characterId);
    else ids.delete(characterId);
    try { this.storage.setItem(LockedSheets.KEY, JSON.stringify([...ids])); }
    catch { /* The lock still applies for this session. */ }
  }

  private read(): Set<string> {
    try {
      const parsed: unknown = JSON.parse(this.storage.getItem(LockedSheets.KEY) || '[]');
      return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []);
    } catch { return new Set(); }
  }
}
