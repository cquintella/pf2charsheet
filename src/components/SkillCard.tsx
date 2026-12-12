import { Component, type ReactNode } from 'react';
import { proficiencyName, proficiencyShort, signed } from '../i18n/gameTerms';
import type { TranslateFn } from '../i18n/Translator';
import type { ProficiencyRank, SkillKey } from '../types/pf2e';

type SkillCardProps = {
  skill: SkillKey | 'lore';
  label: string;
  t: TranslateFn;
  onRoll?: () => void;
  details?: ReactNode;
  labelControl?: ReactNode;
} & (
  | { rank: ProficiencyRank; bonus: number; controls?: never }
  | { rank?: never; bonus?: never; controls: ReactNode }
);

export class SkillCard extends Component<SkillCardProps> {
  render(): ReactNode {
    const { skill, label, t, onRoll, details, labelControl, rank, bonus, controls } = this.props;
    const rollLabel = t('dice.rollCheck', { skill: label });

    return (
      <div className="flex items-center justify-between gap-1 rounded-xl border border-border-subtle bg-inset px-3 py-2 text-xs">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            data-lock-exempt
            disabled={!onRoll}
            onClick={onRoll}
            aria-label={rollLabel}
            title={onRoll ? rollLabel : undefined}
            className="size-[3.75rem] shrink-0 rounded-full enabled:hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
          >
            <img src={`./skills/skill-${skill}.png`} alt="" draggable={false} className="size-full select-none" />
          </button>
          <div className="min-w-0 flex-1">
            {labelControl ?? (onRoll ? (
              <button
                type="button"
                data-lock-exempt
                onClick={onRoll}
                className="block max-w-full truncate text-left font-bold text-text-primary hover:text-accent-text hover:underline"
              >
                {label}
              </button>
            ) : (
              <span className="block truncate font-bold text-text-primary">{label}</span>
            ))}
            {details && <span className="text-xs uppercase tabular-nums text-text-muted">{details}</span>}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {rank === undefined ? controls : (
            <>
              <span
                title={proficiencyName(t, rank)}
                className={`rounded border px-1.5 py-0.5 text-xs font-bold ${rank > 0
                  ? 'border-accent/40 bg-accent/15 text-accent-text'
                  : 'border-border-subtle bg-elevated text-text-muted'}`}
              >
                {proficiencyShort(t, rank)}
              </span>
              <span className="min-w-[32px] text-right text-sm font-bold tabular-nums text-accent-text">{signed(bonus)}</span>
            </>
          )}
        </div>
      </div>
    );
  }
}
