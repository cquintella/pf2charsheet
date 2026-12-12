import type { AncestryItem, AttributeKey, ProficiencyRank, LevelProgressionData, FeatSelectionRecord } from '../types/pf2e';
const ALL_ATTRIBUTES: AttributeKey[] = ['str','dex','con','int','wis','cha'];

// Feat slot definition by level
export interface LevelSlotDefinition {
  id: string;
  titleKey: 'sheet.slot.ancestry' | 'sheet.slot.class' | 'sheet.slot.skill' | 'sheet.slot.general' | 'sheet.slot.archetype' | 'sheet.slot.orderFeat' | 'sheet.slot.versatileHeritage';
  level: number;
  category: 'ancestry' | 'class' | 'skill' | 'general' | 'archetype';
  maxLevel?: number;
}

export class CharacterProgressionRules {
featSlots(
  level: number,
  className: string = '',
  freeArchetype: boolean = false,
  classSystemJson?: string,
  levelFeats?: Record<string, FeatSelectionRecord>,
  hasBonusGeneralFeat: boolean = false
): LevelSlotDefinition[] {
  const slots: Omit<LevelSlotDefinition, 'level'>[] = [];

  let parsedClassFeatLevels: number[] | null = null;
  let parsedSkillFeatLevels: number[] | null = null;
  if (classSystemJson) {
    try {
      const sys = JSON.parse(classSystemJson) as {
        classFeatLevels?: { value?: number[] };
        skillFeatLevels?: { value?: number[] };
      };
      if (Array.isArray(sys.classFeatLevels?.value)) parsedClassFeatLevels = sys.classFeatLevels.value;
      if (Array.isArray(sys.skillFeatLevels?.value)) parsedSkillFeatLevels = sys.skillFeatLevels.value;
    } catch { /* fallback to name heuristic */ }
  }

  // Ancestry Feats at 1, 5, 9, 13, 17
  if ([1, 5, 9, 13, 17].includes(level)) {
    slots.push({
      id: `ancestry_${level}`,
      titleKey: 'sheet.slot.ancestry',
      category: 'ancestry'
    });
  }

  // Class Feats (from class system_json or fallback heuristic)
  const isFighterOrCombatant = ['guerreiro', 'fighter', 'gunslinger'].some(c => className.toLowerCase().includes(c));
  const hasClassFeat = parsedClassFeatLevels
    ? parsedClassFeatLevels.includes(level)
    : (level === 1 && isFighterOrCombatant) || (level > 1 && level % 2 === 0);
  if (hasClassFeat) {
    slots.push({
      id: `class_${level}`,
      titleKey: 'sheet.slot.class',
      category: 'class'
    });
  }

  // Druidic Order Level 1 granted feat
  if (level === 1 && levelFeats?.order_1) {
    slots.push({
      id: 'order_1',
      titleKey: 'sheet.slot.orderFeat',
      category: 'class',
      maxLevel: 1
    });
  }

  // Skill Feats (from class system_json or fallback heuristic)
  const isRogueOrInvestigator = ['ladino', 'rogue', 'investigador', 'investigator'].some(c => className.toLowerCase().includes(c));
  const hasSkillFeat = parsedSkillFeatLevels
    ? parsedSkillFeatLevels.includes(level)
    : (level > 1 && level % 2 === 0) || (isRogueOrInvestigator && level > 1);
  if (hasSkillFeat) {
    slots.push({
      id: `skill_${level}`,
      titleKey: 'sheet.slot.skill',
      category: 'skill'
    });
  }

  // General Feats at odd levels: 3, 7, 11, 15, 19
  if ([3, 7, 11, 15, 19].includes(level)) {
    slots.push({
      id: `general_${level}`,
      titleKey: 'sheet.slot.general',
      category: 'general'
    });
  }

  // Versatile Human Heritage grants a bonus Level 1 General Feat
  if (level === 1 && hasBonusGeneralFeat) {
    slots.push({
      id: 'versatile_heritage_1',
      titleKey: 'sheet.slot.versatileHeritage',
      category: 'general',
      maxLevel: 1
    });
  }

  if (freeArchetype && level >= 2 && level % 2 === 0) {
    slots.push({ id: `archetype_${level}`, titleKey: 'sheet.slot.archetype', category: 'archetype' });
  }

  return slots.map(slot => ({ ...slot, level }));
}

ancestryLanguages(ancestry: AncestryItem | null): { fixed: string[]; extraCount: number } {
  if (!ancestry) return { fixed: [], extraCount: 0 };
  let fixed: string[] = [];
  let extraCount = 0;
  try {
    const raw = JSON.parse(ancestry.languages || '{}') as { value?: unknown[]; custom?: string };
    if (Array.isArray(raw.value)) {
      fixed = raw.value
        .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
        .map(item => item.trim().replace(/^[a-z]/, c => c.toUpperCase()));
    }
    if (typeof raw.custom === 'string' && raw.custom.trim()) {
      fixed.push(...raw.custom.split(',').map(s => s.trim()).filter(Boolean));
    }
  } catch { /* ignore */ }
  try {
    const sys = JSON.parse(ancestry.system_json || '{}') as { additionalLanguages?: { count?: number } };
    if (typeof sys.additionalLanguages?.count === 'number' && sys.additionalLanguages.count > 0) {
      extraCount = sys.additionalLanguages.count;
    }
  } catch { /* ignore */ }
  return { fixed, extraCount };
}

maxSkillRank(level: number): ProficiencyRank {
  if (level >= 15) return 4;
  if (level >= 7) return 3;
  if (level >= 3) return 2;
  return 1;
}

attributesAtLevel(
  baseAttributes: Record<AttributeKey, number>,
  levelData: Record<number, LevelProgressionData>,
  targetLevel: number
): { mods: Record<AttributeKey, number>; partial: Record<AttributeKey, boolean> } {
  const mods: Record<AttributeKey, number> = { ...baseAttributes };
  const partial: Record<AttributeKey, boolean> = {
    str: false,
    dex: false,
    con: false,
    int: false,
    wis: false,
    cha: false,
  };

  for (let lvl = 1; lvl <= targetLevel; lvl++) {
    if ([5, 10, 15, 20].includes(lvl)) {
      for (const attr of levelData[lvl]?.attributeBoosts || []) {
        if (mods[attr] < 4) {
          mods[attr] += 1;
        } else if (!partial[attr]) {
          partial[attr] = true;
        } else {
          mods[attr] += 1;
          partial[attr] = false;
        }
      }
    }
    for (const attr of ALL_ATTRIBUTES) {
      const override = levelData[lvl]?.attributeOverrides?.[attr];
      if (typeof override === 'number' && Number.isInteger(override)) {
        mods[attr] = override;
        partial[attr] = false;
      }
    }
  }

  return { mods, partial };
}

}
