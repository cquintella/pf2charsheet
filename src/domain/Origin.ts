import type { AttributeKey, SkillKey, Rarity } from '../types/pf2e';

export type OriginKind = 'ancestry' | 'heritage' | 'background';
export interface OriginRecord {
  id: string; name: string; slug: string; description: string; system_json: string;
  rarity: Rarity; source: string; img: string; customized: number;
}
export interface OriginInput {
  name: string; description: string; rarity: Rarity; source: string; img: string; systemJson: string;
  hp: number; speed: number; size: string; additionalLanguages: number;
  boosts: AttributeKey[][]; flaws: AttributeKey[]; languages: string[]; skills: SkillKey[]; ancestrySlug: string;
}

export class OriginDraft {
  constructor(private readonly record?: OriginRecord) {}
  input(): OriginInput {
    const system = JSON.parse(this.record?.system_json || '{}') as {
      hp?: number; speed?: number; size?: string; additionalLanguages?: { count?: number };
      boosts?: Record<string, { value?: AttributeKey[] }>; flaws?: Record<string, { value?: AttributeKey[] }>;
      languages?: { value?: string[] }; trainedSkills?: { value?: SkillKey[] }; ancestry?: { slug?: string };
    };
    return {
      name: this.record?.name || '', description: this.record?.description || '',
      rarity: this.record?.rarity || 'common', source: this.record?.source || '', img: this.record?.img || '',
      systemJson: this.record?.system_json || '{}', hp: system.hp ?? 8, speed: system.speed ?? 25,
      size: system.size || 'med', additionalLanguages: system.additionalLanguages?.count || 0,
      boosts: [0,1,2].map(index => system.boosts?.[String(index)]?.value || []),
      flaws: Object.values(system.flaws || {}).flatMap(slot => slot.value || []),
      languages: system.languages?.value || [], skills: system.trainedSkills?.value || [],
      ancestrySlug: system.ancestry?.slug || '',
    };
  }
}
