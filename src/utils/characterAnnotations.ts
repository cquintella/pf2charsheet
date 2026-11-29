import type { ClassItem, FeatItem } from '../types/pf2e';
import { cleanSnippetText } from './formatters';

/** Seeds class reminders from catalog text while preserving player annotations. */
export class CharacterAnnotations {
  constructor(private readonly loadFeat: (id: string) => Promise<FeatItem>) {}

  async withDruidAnathema(existing: string, selectedClass: ClassItem | null): Promise<string> {
    if ((selectedClass?.slug || selectedClass?.name || '').toLowerCase() !== 'druid') return existing;
    const system: { items?: Record<string, { name?: string; uuid?: string }> } = JSON.parse(selectedClass?.system_json || '{}');
    const feature = Object.values(system.items || {}).find(item => item.name === 'Anathema (Druid)');
    if (!feature?.uuid) throw new Error('Druid anathema reference missing from catalog');
    if (existing.split('\n').some(line => line.trim() === feature.name)) return existing;
    const id: string = feature.uuid.slice(feature.uuid.lastIndexOf('.') + 1);
    const feat: FeatItem = await this.loadFeat(id);
    const text: string = cleanSnippetText(feat.description.replace(/<\/p>/gi, '</p>\n\n').replace(/<li>/gi, '\n- '));
    const note: string = `${feat.name}\n${text}`;
    return existing ? `${existing}\n\n${note}` : note;
  }
}
