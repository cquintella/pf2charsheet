import { Component, type ReactNode } from 'react';
import { Shield } from 'lucide-react';
import { attributeShort, proficiencyName, signed } from '../i18n/gameTerms';
import type { TranslateFn } from '../i18n/Translator';
import type { ProficiencyRank } from '../types/pf2e';

const SAVING_THROWS = [
  { key: 'fortitude', attribute: 'con' },
  { key: 'reflex', attribute: 'dex' },
  { key: 'will', attribute: 'wis' },
] as const;

type SavingThrow = typeof SAVING_THROWS[number]['key'];

type SavingThrowsProps = {
  bonuses: Record<SavingThrow, number>;
  className: string;
  t: TranslateFn;
  onRoll: (label: string, modifier: number) => void;
} & (
  | { ranks: Record<SavingThrow, ProficiencyRank>; onBonusChange?: never }
  | { ranks?: never; onBonusChange: (key: SavingThrow, bonus: number) => void }
);

export class SavingThrows extends Component<SavingThrowsProps> {
  render(): ReactNode {
    const { bonuses, className, ranks, t, onBonusChange, onRoll } = this.props;

    return (
      <div className={`bg-inset border border-border-strong rounded-xl p-3 flex flex-col justify-start gap-2 ${className}`}>
        <span className="text-xs uppercase font-bold text-text-secondary tracking-wider flex items-center justify-center gap-1.5">
          <Shield className="size-3.5 text-accent-text" aria-hidden="true" />
          {t('creator.savingThrows')}
        </span>
        <div className="grid grid-cols-3 gap-2">
          {SAVING_THROWS.map(({ key, attribute }) => {
            const label = t(`sheet.${key}`);
            const bonus = bonuses[key];

            return (
              <div key={key} className="min-w-0 rounded-lg border border-border-subtle bg-surface px-1.5 py-1.5 text-center">
                <button
                  type="button"
                  data-lock-exempt
                  onClick={() => onRoll(label, bonus)}
                  className="mx-auto flex w-full flex-col items-center gap-1 rounded text-[0.7rem] font-bold uppercase text-text-secondary hover:text-accent-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <img src={`./saves/save-${key}.png`} alt="" width={64} height={64} draggable={false} className="h-auto w-16 max-w-full select-none" />
                  {label}
                </button>
                {onBonusChange ? (
                  <input
                    type="number"
                    aria-label={label}
                    value={bonus}
                    onChange={event => onBonusChange(key, Math.floor(Number(event.currentTarget.value) || 0))}
                    className="mt-1 w-16 max-w-full rounded border border-border-strong bg-inset px-1 py-0.5 text-center text-xs font-black tabular-nums text-text-primary"
                  />
                ) : (
                  <span className="block text-sm font-black text-white">{signed(bonus)}</span>
                )}
                {ranks && <span className="block text-[0.7rem] text-text-muted">{attributeShort(t, attribute)} · {proficiencyName(t, ranks[key])}</span>}
              </div>
            );
          })}
        </div>
      </div>
    );
  }
}
