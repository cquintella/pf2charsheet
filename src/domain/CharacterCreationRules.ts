import type { AttributeKey, CharacterABCState } from '../types/pf2e';

const ALL_ATTRIBUTES: AttributeKey[] = ['str','dex','con','int','wis','cha'];
export type AttributeSourceKey = 'creator.source.ancestryAlt' | 'creator.source.ancestry' | 'creator.source.voluntaryFlaw' | 'creator.source.voluntaryBoost' | 'creator.source.backgroundSpecific' | 'creator.source.backgroundFree' | 'creator.source.classKey' | 'creator.source.freeBoosts' | 'creator.source.extraAttributes';
export interface AttributeScore { mod: number; score: number; sources: {labelKey: AttributeSourceKey; type: 'boost' | 'flaw'}[]; }
export interface InitialStatistics { maxHp: number; ac: number; perception: number; fortitude: number; reflex: number; will: number; speed: number; }

export class CharacterCreationRules {
  attributes(charState: CharacterABCState, parsedAncestryFlaws: {options: AttributeKey[]}[]): Record<AttributeKey, AttributeScore> {
    const scores: Record<AttributeKey, {
      mod: number;
      score: number;
      sources: { labelKey: AttributeSourceKey; type: 'boost' | 'flaw' }[]
    }> = {
      str: { mod: 0, score: 10, sources: [] },
      dex: { mod: 0, score: 10, sources: [] },
      con: { mod: 0, score: 10, sources: [] },
      int: { mod: 0, score: 10, sources: [] },
      wis: { mod: 0, score: 10, sources: [] },
      cha: { mod: 0, score: 10, sources: [] }
    };

    // A: Ancestry
    if (charState.ancestry) {
      if (charState.useAlternativeBoosts) {
        // Alternative: 2 free boosts chosen in ancestryBoostChoices slots 'alt0' and 'alt1'
        const b0 = charState.ancestryBoostChoices['alt0'];
        const b1 = charState.ancestryBoostChoices['alt1'];
        if (b0) scores[b0].sources.push({ labelKey: 'creator.source.ancestryAlt', type: 'boost' });
        if (b1) scores[b1].sources.push({ labelKey: 'creator.source.ancestryAlt', type: 'boost' });
      } else {
        // Standard boosts
        Object.entries(charState.ancestryBoostChoices).forEach(([slot, attr]) => {
          if (attr && !slot.startsWith('alt')) {
            scores[attr].sources.push({ labelKey: 'creator.source.ancestry', type: 'boost' });
          }
        });
        // Standard flaws
        parsedAncestryFlaws.forEach(f => {
          if (f.options.length === 1) {
            scores[f.options[0]].sources.push({ labelKey: 'creator.source.ancestry', type: 'flaw' });
          }
        });
      }

      // Voluntary flaw: -1 to one attribute, +1 to another
      if (charState.useVoluntaryFlaw) {
        if (charState.voluntaryFlaw) {
          scores[charState.voluntaryFlaw].sources.push({ labelKey: 'creator.source.voluntaryFlaw', type: 'flaw' });
        }
        if (charState.voluntaryBoost) {
          scores[charState.voluntaryBoost].sources.push({ labelKey: 'creator.source.voluntaryBoost', type: 'boost' });
        }
      }
    }

    // B: Background
    if (charState.background) {
      if (charState.backgroundBoostChoice1) {
        scores[charState.backgroundBoostChoice1].sources.push({ labelKey: 'creator.source.backgroundSpecific', type: 'boost' });
      }
      if (charState.backgroundBoostChoice2) {
        scores[charState.backgroundBoostChoice2].sources.push({ labelKey: 'creator.source.backgroundFree', type: 'boost' });
      }
    }

    // C: Class
    if (charState.selectedClass && charState.classKeyAttributeChoice) {
      scores[charState.classKeyAttributeChoice].sources.push({ labelKey: 'creator.source.classKey', type: 'boost' });
    }

    // Free 4 Boosts
    charState.level1FreeBoosts.forEach(attr => {
      scores[attr].sources.push({ labelKey: 'creator.source.freeBoosts', type: 'boost' });
    });

    // House Rule: Extra attribute boosts
    ALL_ATTRIBUTES.forEach(attr => {
      const extra = charState.extraAttributeBoosts?.[attr] || 0;
      for (let i = 0; i < extra; i++) {
        scores[attr].sources.push({ labelKey: 'creator.source.extraAttributes', type: 'boost' });
      }
    });

    // Compute final modifier and score
    ALL_ATTRIBUTES.forEach(attr => {
      let mod = 0;
      scores[attr].sources.forEach(src => {
        if (src.type === 'boost') mod += 1;
        else if (src.type === 'flaw') mod -= 1;
      });
      scores[attr].mod = mod;
      scores[attr].score = 10 + (mod * 2);
    });

    return scores;
  }

  initialStatistics(charState: CharacterABCState, calculatedAttributes: Record<AttributeKey, AttributeScore>): InitialStatistics {
    const ancestryHp = charState.ancestry?.hp || 0;
    const classHp = charState.selectedClass?.hp || 0;
    const conMod = calculatedAttributes.con.mod;
    const dexMod = calculatedAttributes.dex.mod;
    const wisMod = calculatedAttributes.wis.mod;

    const maxHp = ancestryHp + classHp + conMod;
    // Remaster AC: 10 + Dex + Trained (2 + Level 1 = 3)
    const baseAc = 10 + dexMod + 3;
    // Perception: Wis mod + perception rank (1=trained: 2+1=3, 2=expert: 4+1=5)
    const perceptionProfRank = charState.selectedClass?.perception || 1;
    const perceptionBonus = wisMod + (perceptionProfRank * 2) + 1;

    // Saving throws
    const fortRank = charState.selectedClass?.fortitude || 1;
    const fortBonus = conMod + (fortRank * 2) + 1;

    const refRank = charState.selectedClass?.reflex || 1;
    const refBonus = dexMod + (refRank * 2) + 1;

    const willRank = charState.selectedClass?.will || 1;
    const willBonus = wisMod + (willRank * 2) + 1;

    const speed = charState.ancestry?.speed || 25;

    return {
      maxHp: Math.max(1, maxHp),
      ac: baseAc,
      perception: perceptionBonus,
      fortitude: fortBonus,
      reflex: refBonus,
      will: willBonus,
      speed
    };
  }
}
