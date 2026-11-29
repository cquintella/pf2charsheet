const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadTsUtil } = require('./helpers.cjs');

const { spellSlotsForClass, advanceSpellSlots, repairLegacyAutomaticSlots } = loadTsUtil('spellcasting');
const slots = (classSlug, level) => ({ ...spellSlotsForClass(classSlug, level) });

// Expected rows: Archives of Nethys, Remaster Spells per Day tables (Wizard ID=12, Cleric ID=33,
// Bard ID=32, Druid ID=34, Witch ID=38, Sorcerer ID=62, Oracle ID=61).
test('prepared-pattern casters open a rank with 2 slots and reach 3 on the next level', () => {
  for (const classSlug of ['wizard', 'cleric', 'bard', 'druid', 'witch']) {
    assert.deepEqual(slots(classSlug, 1), { 1: 2 }, classSlug);
    assert.deepEqual(slots(classSlug, 2), { 1: 3 }, classSlug);
    assert.deepEqual(slots(classSlug, 3), { 1: 3, 2: 2 }, classSlug);
    assert.deepEqual(slots(classSlug, 4), { 1: 3, 2: 3 }, classSlug);
    assert.deepEqual(slots(classSlug, 18), { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3 }, classSlug);
    assert.deepEqual(slots(classSlug, 19), { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3, 10: 1 }, classSlug);
    assert.deepEqual(slots(classSlug, 20), slots(classSlug, 19), classSlug);
  }
});

test('sorcerer and oracle open a rank with 3 slots and reach 4 on the next level', () => {
  for (const classSlug of ['sorcerer', 'oracle']) {
    assert.deepEqual(slots(classSlug, 1), { 1: 3 }, classSlug);
    assert.deepEqual(slots(classSlug, 2), { 1: 4 }, classSlug);
    assert.deepEqual(slots(classSlug, 3), { 1: 4, 2: 3 }, classSlug);
    assert.deepEqual(slots(classSlug, 4), { 1: 4, 2: 4 }, classSlug);
    assert.deepEqual(slots(classSlug, 19), { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4, 7: 4, 8: 4, 9: 4, 10: 1 }, classSlug);
  }
});

test('level up raises automatic slots and keeps manual edits', () => {
  assert.deepEqual({ ...advanceSpellSlots({ 1: 2 }, 1, 2, 'wizard') }, { 1: 3 });
  assert.deepEqual({ ...advanceSpellSlots({ 1: 5 }, 1, 2, 'wizard') }, { 1: 5 });
  assert.deepEqual({ ...advanceSpellSlots({ 1: 3, 2: 2 }, 3, 2, 'wizard') }, { 1: 3 });
});

test('tables saved by the old one-level-late formula are repaired, edited tables are kept', () => {
  // Old output for a level 4 wizard was { 1: 3, 2: 2 }.
  assert.deepEqual({ ...repairLegacyAutomaticSlots({ 1: 3, 2: 2 }, 4, 'wizard') }, { 1: 3, 2: 3 });
  // Old output for every full caster, including sorcerer, at level 2 was { 1: 2 }.
  assert.deepEqual({ ...repairLegacyAutomaticSlots({ 1: 2 }, 2, 'sorcerer') }, { 1: 4 });
  assert.deepEqual({ ...repairLegacyAutomaticSlots({ 1: 3, 2: 1 }, 4, 'wizard') }, { 1: 3, 2: 1 });
  assert.deepEqual({ ...repairLegacyAutomaticSlots({ 1: 1 }, 2, 'psychic') }, { 1: 1 });
});
