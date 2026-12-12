import { Component, type ReactNode } from 'react';
import { SPELL_RANKS, type SpellSlotLedger } from '../domain/SpellSlotLedger';
import type { TranslateFn } from '../i18n/Translator';
import type { SpellItem } from '../types/pf2e';

interface PreparedSpellSlotsProps {
  ledger: SpellSlotLedger;
  spells: SpellItem[];
  locked: boolean;
  t: TranslateFn;
  onPrepare: (rank: number, index: number, spell?: SpellItem) => void;
  onRestore: (rank: number, index: number) => void;
}

export class PreparedSpellSlots extends Component<PreparedSpellSlotsProps> {
  render(): ReactNode {
    const { ledger, spells, locked, t, onPrepare, onRestore } = this.props;
    const ranks = SPELL_RANKS.filter(rank => ledger.capacity(rank) > 0);
    if (!ranks.length) return null;

    return (
      <div className="space-y-2 border-t border-border-subtle pt-2">
        <h4 className="text-xs font-bold uppercase text-text-secondary">{t('sheet.spells.preparedSlots')}</h4>
        <div className="grid gap-2 lg:grid-cols-2">
          {ranks.map(rank => {
            const options = spells.filter(spell => spell.rank <= rank);
            return (
              <div key={rank} className="min-w-0 space-y-1.5 rounded-lg border border-border-subtle bg-surface p-2">
                <h5 className="text-xs font-bold text-text-secondary">{t('sheet.spells.rankLabel', { rank })}</h5>
                {ledger.prepared(rank).map((slot, index) => (
                  <div key={index} className="flex items-center gap-2 text-xs">
                    <select
                      aria-label={t('sheet.spells.prepareSlot', { rank, slot: index + 1 })}
                      value={slot.spell?.id ?? ''}
                      disabled={locked || slot.spent || options.length === 0}
                      onChange={event => onPrepare(rank, index, options.find(spell => spell.id === event.currentTarget.value))}
                      className="min-w-0 flex-1 rounded border border-border-strong bg-control px-2 py-1 text-text-primary disabled:opacity-70"
                    >
                      <option value="">{t(slot.spent ? 'sheet.spells.previousUse' : 'sheet.spells.emptySlot')}</option>
                      {slot.spell && !options.some(spell => spell.id === slot.spell?.id) && (
                        <option value={slot.spell.id} disabled>{slot.spell.name}</option>
                      )}
                      {options.map(spell => <option key={spell.id} value={spell.id}>{spell.name}</option>)}
                    </select>
                    {slot.spent && (
                      <button type="button" data-lock-exempt onClick={() => onRestore(rank, index)} className="shrink-0 rounded px-1.5 py-1 font-semibold text-accent-text hover:bg-accent/15">
                        {t('sheet.spells.undoUse')}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    );
  }
}
