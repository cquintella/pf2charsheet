import type { CharacterRepository, CharacterSave, CharacterSaveResult } from '../application/CharacterService';
import type { SavedCharacterRecord } from '../types/pf2e';

export class HttpCharacterRepository implements CharacterRepository {
  async list(): Promise<SavedCharacterRecord[]> {
    const response: Response = await fetch('/api/characters');
    if (!response.ok) throw new Error('Failed to list characters');
    return response.json() as Promise<SavedCharacterRecord[]>;
  }
  async save(character: CharacterSave): Promise<CharacterSaveResult> {
    const response: Response = await fetch('/api/characters', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(character),
    });
    if (!response.ok) {
      const body: { error?: string } = await response.json() as { error?: string };
      throw new Error(body.error || 'Failed to save character');
    }
    return response.json() as Promise<CharacterSaveResult>;
  }
  async remove(id: string): Promise<{ success: boolean }> {
    const response: Response = await fetch(`/api/characters/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!response.ok) throw new Error('Failed to delete character');
    return response.json() as Promise<{ success: boolean }>;
  }
}
