const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { CATALOG, loadTsUtil, skipNoCatalog } = require('./helpers.cjs');

const { spellSlotsForClass, advanceSpellSlots, repairLegacyAutomaticSlots } = loadTsUtil('spellcasting');
const { SpellSlotLedger } = loadTsUtil('../domain/SpellSlotLedger');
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

test('each prepared copy is spent independently at its actual slot rank', { skip: skipNoCatalog }, () => {
  const catalog = new DatabaseSync(CATALOG, { readOnly: true });
  try {
    const spells = catalog.prepare("SELECT id, name, rank FROM spells WHERE rank = 1 AND category = 'spell' ORDER BY id LIMIT 2").all();
    const [first, second] = spells;
    const state = { slotsMax: slots('druid', 4), slotsUsed: {} };
    const firstCopy = new SpellSlotLedger(state).prepare(2, 0, first);
    const secondCopy = new SpellSlotLedger(firstCopy).prepare(2, 1, first);
    const prepared = new SpellSlotLedger(secondCopy).prepare(2, 2, second);

    const spentOnce = new SpellSlotLedger(prepared).expend(2, first.id);
    assert.equal(new SpellSlotLedger(spentOnce).prepared(2)[0].spent, true);
    assert.equal(new SpellSlotLedger(spentOnce).prepared(2)[1].spent, false);
    const spentTwice = new SpellSlotLedger(spentOnce).expend(2, first.id);
    assert.equal(new SpellSlotLedger(spentTwice).expend(2, first.id), spentTwice);
    assert.equal(new SpellSlotLedger(spentTwice).prepare(2, 0, second), spentTwice);
    assert.equal(new SpellSlotLedger(spentTwice).used(1), 0);
    assert.equal(new SpellSlotLedger(spentTwice).used(2), 2);
    assert.equal(new SpellSlotLedger(spentTwice).prepared(2)[2].spent, false);

    const restored = new SpellSlotLedger(spentTwice).restoreAll();
    assert.equal(new SpellSlotLedger(restored).used(2), 0);
    assert.equal(new SpellSlotLedger(restored).prepared(2)[0].spell.id, first.id);
  } finally {
    catalog.close();
  }
});

test('default capacities preserve prior usage and a lower level drops unavailable ranks', () => {
  const initial = { slotsMax: slots('druid', 4), slotsUsed: { 1: 1, 2: 1 } };
  const defaults = new SpellSlotLedger(initial).resize(slots('druid', 4));
  assert.deepEqual({ ...defaults.slotsUsed }, initial.slotsUsed);
  assert.equal(new SpellSlotLedger(defaults).prepared(2)[0].spent, true);
  assert.equal(new SpellSlotLedger(defaults).prepared(2)[0].spell, undefined);

  const maximum = advanceSpellSlots(defaults.slotsMax, 4, 2, 'druid');
  const lowerLevel = new SpellSlotLedger(defaults).resize(maximum);
  assert.deepEqual({ ...lowerLevel.slotsUsed }, { 1: 1 });
  assert.equal(new SpellSlotLedger(lowerLevel).used(2), 0);
});
