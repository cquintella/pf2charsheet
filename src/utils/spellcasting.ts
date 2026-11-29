import { psychicSlotsForLevel } from './psychic';

// Pathfinder 2e Remaster "Spells per Day" tables (Archives of Nethys: Player Core / Player Core 2).
// A new rank opens on an odd level with `opening` slots and reaches `full` on the next even level.
// TODO: animist slots are split between animist and apparition spellcasting; verify the 2/3 pattern beyond level 4.
const PREPARED_PATTERN_CLASSES = new Set(['animist', 'bard', 'cleric', 'druid', 'witch', 'wizard']);
const SPONTANEOUS_PATTERN_CLASSES = new Set(['oracle', 'sorcerer']);

function fullCasterSlotsForLevel(level: number, opening: number, full: number): Record<number, number> {
  const slots: Record<number, number> = {};
  for (let rank = 1; rank <= Math.min(9, Math.ceil(level / 2)); rank++) {
    slots[rank] = level >= rank * 2 ? full : opening;
  }
  if (level >= 19) slots[10] = 1;
  return slots;
}

/** Wizard, cleric, druid, bard and witch: 2 slots when a rank opens, 3 from the next level. */
export function standardSlotsForLevel(level: number): Record<number, number> {
  return fullCasterSlotsForLevel(level, 2, 3);
}

/** Sorcerer and oracle: 3 slots when a rank opens, 4 from the next level. */
export function spontaneousSlotsForLevel(level: number): Record<number, number> {
  return fullCasterSlotsForLevel(level, 3, 4);
}

/** Magus and summoner have one slot at level 1, then bounded two-rank progression. */
export function boundedSlotsForLevel(level: number): Record<number, number> {
  if (level <= 0) return {};
  if (level === 1) return { 1: 1 };
  if (level === 2) return { 1: 2 };
  if (level === 3) return { 1: 2, 2: 1 };
  if (level === 4) return { 1: 2, 2: 2 };
  const highestRank = Math.min(9, Math.ceil(level / 2));
  return { [highestRank - 1]: 2, [highestRank]: 2 };
}

export function spellSlotsForClass(classSlug: string, level: number): Record<number, number> {
  const slug = classSlug.toLowerCase().trim();
  if (slug === 'psychic' || slug === 'necromancer') return psychicSlotsForLevel(level);
  if (slug === 'magus' || slug === 'summoner') return boundedSlotsForLevel(level);
  if (SPONTANEOUS_PATTERN_CLASSES.has(slug)) return spontaneousSlotsForLevel(level);
  if (PREPARED_PATTERN_CLASSES.has(slug)) return standardSlotsForLevel(level);
  return {};
}

/**
 * Before the Remaster table fix the app generated full-caster slots one level late
 * (a rank only reached 3 slots on the odd level after it opened, for every full caster).
 * A saved table identical to that output was never edited by the player, so it is
 * replaced by the correct one; any other table is kept as a manual edit.
 */
export function repairLegacyAutomaticSlots(
  existing: Record<number, number>,
  level: number,
  classSlug: string,
): Record<number, number> {
  const slug = classSlug.toLowerCase().trim();
  if (!PREPARED_PATTERN_CLASSES.has(slug) && !SPONTANEOUS_PATTERN_CLASSES.has(slug)) return existing;
  const legacy: Record<number, number> = {};
  for (let rank = 1; rank <= Math.min(10, Math.ceil(level / 2)); rank++) {
    legacy[rank] = rank === 10 ? (level >= 19 ? 1 : 0) : level >= rank * 2 + 1 ? 3 : 2;
  }
  const existingRanks = Object.keys(existing);
  const isLegacy = existingRanks.length === Object.keys(legacy).length
    && existingRanks.every(rank => existing[Number(rank)] === legacy[Number(rank)]);
  return isLegacy ? spellSlotsForClass(slug, level) : existing;
}

/** Update automatic slots on level changes, retaining values the player edited. */
export function advanceSpellSlots(
  existing: Record<number, number>,
  previousLevel: number,
  nextLevel: number,
  classSlug: string,
): Record<number, number> {
  const previous = spellSlotsForClass(classSlug, previousLevel);
  const next = spellSlotsForClass(classSlug, nextLevel);
  const result = { ...existing };
  for (const [rankText, amount] of Object.entries(next)) {
    const rank = Number(rankText);
    if (existing[rank] === undefined || existing[rank] === previous[rank]) result[rank] = amount;
  }
  for (const rankText of Object.keys(previous)) {
    const rank = Number(rankText);
    if (next[rank] === undefined && existing[rank] === previous[rank]) delete result[rank];
  }
  return result;
}
