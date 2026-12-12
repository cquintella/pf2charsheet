import type { CharacterSpellcastingState, PreparedSpellSlot, SpellItem } from '../types/pf2e';

export const SPELL_RANKS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export class SpellSlotLedger {
  constructor(private readonly state: CharacterSpellcastingState) {}

  capacity(rank: number): number {
    return this.count(this.state.slotsMax[rank]);
  }

  used(rank: number): number {
    const prepared = this.state.preparedSlots?.[rank];
    const used = prepared ? prepared.filter(slot => slot.spent).length : this.count(this.state.slotsUsed?.[rank]);
    return Math.min(this.capacity(rank), used);
  }

  prepared(rank: number): PreparedSpellSlot[] {
    const stored = this.state.preparedSlots?.[rank];
    const used = this.used(rank);
    return Array.from({ length: this.capacity(rank) }, (_, index) => (
      stored?.[index] ?? { spent: !stored && index < used }
    ));
  }

  resize(slotsMax: Record<number, number>): CharacterSpellcastingState {
    const slotsUsed: Record<number, number> = {};
    const preparedSlots: Record<number, PreparedSpellSlot[]> = {};

    for (const rank of SPELL_RANKS) {
      const capacity = this.count(slotsMax[rank]);
      if (!capacity) continue;
      const stored = this.state.preparedSlots?.[rank];
      if (stored) {
        // Retain expenditure before unspent preparations when capacity drops.
        const slots = stored.length <= capacity ? stored : [
          ...stored.filter(slot => slot.spent),
          ...stored.filter(slot => !slot.spent),
        ].slice(0, capacity);
        preparedSlots[rank] = slots;
        const used = slots.filter(slot => slot.spent).length;
        if (used) slotsUsed[rank] = used;
      } else {
        const used = Math.min(capacity, this.count(this.state.slotsUsed?.[rank]));
        if (used) slotsUsed[rank] = used;
      }
    }

    return { ...this.state, slotsMax, slotsUsed, preparedSlots: this.state.preparedSlots ? preparedSlots : undefined };
  }

  prepare(rank: number, index: number, spell?: SpellItem): CharacterSpellcastingState {
    const slots = this.prepared(rank);
    if (!slots[index] || slots[index].spent || (spell && (spell.rank < 1 || spell.rank > rank))) return this.state;
    slots[index] = { spent: false, spell: spell && { id: spell.id, name: spell.name } };
    return this.updatePrepared(rank, slots);
  }

  expend(rank: number, spellId: string): CharacterSpellcastingState {
    const slots = this.prepared(rank);
    const index = slots.findIndex(slot => !slot.spent && slot.spell?.id === spellId);
    if (index < 0) return this.state;
    slots[index] = { ...slots[index], spent: true };
    return this.updatePrepared(rank, slots);
  }

  restore(rank: number, index: number): CharacterSpellcastingState {
    const slots = this.prepared(rank);
    if (!slots[index]?.spent) return this.state;
    slots[index] = { ...slots[index], spent: false };
    return this.updatePrepared(rank, slots);
  }

  restoreAll(): CharacterSpellcastingState {
    const prepared = this.state.preparedSlots;
    const preparedSlots = prepared && Object.fromEntries(Object.entries(prepared).map(([rank, slots]) => [
      rank,
      slots.map(slot => ({ ...slot, spent: false })),
    ]));
    return { ...this.state, slotsUsed: {}, preparedSlots };
  }

  adjust(rank: number, delta: 1 | -1): CharacterSpellcastingState {
    const current = this.used(rank);
    const next = Math.max(0, Math.min(this.capacity(rank), current + delta));
    if (next === current) return this.state;
    if (this.state.preparedSlots?.[rank]) {
      const slots = this.prepared(rank);
      const index = delta === 1 ? slots.findIndex(slot => !slot.spent) : slots.map(slot => slot.spent).lastIndexOf(true);
      slots[index] = { ...slots[index], spent: delta === 1 };
      return this.updatePrepared(rank, slots);
    }
    return { ...this.state, slotsUsed: { ...this.state.slotsUsed, [rank]: next } };
  }

  private updatePrepared(rank: number, slots: PreparedSpellSlot[]): CharacterSpellcastingState {
    return {
      ...this.state,
      slotsUsed: { ...this.state.slotsUsed, [rank]: slots.filter(slot => slot.spent).length },
      preparedSlots: { ...this.state.preparedSlots, [rank]: slots },
    };
  }

  private count(value?: number): number {
    return typeof value === 'number' && Number.isFinite(value) ? Math.min(99, Math.max(0, Math.floor(value))) : 0;
  }
}
