import { CharacterService } from '../application/CharacterService';
import { HttpCharacterRepository } from '../infrastructure/HttpCharacterRepository';

export const characters: CharacterService = new CharacterService(new HttpCharacterRepository());
