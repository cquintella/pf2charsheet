import type { SavedCharacterRecord } from '../types/pf2e';

export interface CharacterSave {
  id?: string;
  name: string;
  level: number;
  ancestry?: string;
  heritage?: string;
  background?: string;
  class?: string;
  subclass?: string;
  data: Record<string, unknown>;
}
export interface CharacterSaveResult { success: boolean; id: string; }
export interface CharacterRepository {
  list(): Promise<SavedCharacterRecord[]>;
  save(character: CharacterSave): Promise<CharacterSaveResult>;
  remove(id: string): Promise<{ success: boolean }>;
}

export class CharacterService {
  constructor(private readonly repository: CharacterRepository) {}
  list(): Promise<SavedCharacterRecord[]> { return this.repository.list(); }
  save(character: CharacterSave): Promise<CharacterSaveResult> {
    if (!character.name.trim() || !Number.isInteger(character.level) || character.level < 1 || character.level > 20) {
      throw new Error('A character requires a name and a level between 1 and 20');
    }
    return this.repository.save(character);
  }
  remove(id: string): Promise<{ success: boolean }> {
    if (!id) throw new Error('A character ID is required');
    return this.repository.remove(id);
  }
}
