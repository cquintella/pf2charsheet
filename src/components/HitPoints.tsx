import { Component, type ReactNode } from 'react';
import { Heart } from 'lucide-react';
import type { TranslateFn } from '../i18n/Translator';
import { CurrentHpInput } from './CurrentHpInput';

interface HitPointsProps {
  currentHp: number;
  maxHp: number;
  tempHp: number;
  t: TranslateFn;
  className?: string;
  allowCurrentHpWhileLocked?: boolean;
  onCurrentHpChange: (value: number) => void;
  onMaxHpChange?: (value: number) => void;
  onTempHpChange: (value: number) => void;
  onFullHeal?: () => void;
  children?: ReactNode;
}

const COLUMN_CLASS = 'flex min-w-0 flex-col gap-1';
const LABEL_CLASS = 'flex min-h-[2em] flex-1 items-end justify-center leading-tight';
const FIELD_CLASS = 'h-9 w-full min-w-0 rounded-lg border border-border-strong px-1 text-center text-sm font-bold tabular-nums text-text-primary';
const INPUT_CLASS = `${FIELD_CLASS} block bg-surface`;
const VALUE_CLASS = `${FIELD_CLASS} items-center justify-center bg-elevated`;

export class HitPoints extends Component<HitPointsProps> {
  render(): ReactNode {
    const {
      currentHp, maxHp, tempHp, t, className = '', allowCurrentHpWhileLocked = false,
      onCurrentHpChange, onMaxHpChange, onTempHpChange, onFullHeal, children,
    } = this.props;
    const capacity = Math.max(1, maxHp);
    const realHp = Math.min(capacity, Math.max(0, currentHp));
    const ratio = realHp / capacity;
    const tempRatio = Math.min(1 - ratio, Math.max(0, tempHp) / capacity);
    const fill = ratio < 0.25 ? 'bg-red-500' : ratio <= 0.5 ? 'bg-amber-500' : 'bg-emerald-500';

    return (
      <div className={`min-w-0 space-y-2 rounded-xl border border-border-strong bg-inset p-3 ${className}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-bold uppercase text-text-secondary">
            <Heart className="size-4 shrink-0 text-status-danger" aria-hidden="true" />
            {t('sheet.hitPoints')}
          </span>
          {onFullHeal && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[0.7rem] font-bold tabular-nums text-text-muted">{t('session.totalHp')} {currentHp + tempHp}</span>
              <button
                type="button"
                onClick={onFullHeal}
                className="rounded-lg border border-status-success-border bg-status-success-bg px-2 py-0.5 text-[0.7rem] font-semibold text-status-success print:hidden"
              >
                {t('session.fullHeal')}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-center text-[0.7rem] font-bold text-text-muted">
          <label className={COLUMN_CLASS}>
            <span className={LABEL_CLASS}>{t('session.currentHp')}</span>
            <CurrentHpInput
              value={currentHp}
              max={onMaxHpChange ? undefined : maxHp}
              lockExempt={allowCurrentHpWhileLocked}
              className={`${INPUT_CLASS} print:hidden`}
              onChange={onCurrentHpChange}
            />
            <span className={`${VALUE_CLASS} hidden print:flex`}>{currentHp}</span>
          </label>
          <div className={COLUMN_CLASS}>
            <span className={LABEL_CLASS}>{t('session.maxHp')}</span>
            {onMaxHpChange ? (
              <input
                type="number"
                aria-label={t('session.maxHp')}
                min={1}
                value={maxHp}
                onChange={event => onMaxHpChange(Math.max(1, Math.floor(Number(event.currentTarget.value) || 1)))}
                className={`${INPUT_CLASS} print:hidden`}
              />
            ) : (
              <span className={`${VALUE_CLASS} flex`}>{maxHp}</span>
            )}
            {onMaxHpChange && <span className={`${VALUE_CLASS} hidden print:flex`}>{maxHp}</span>}
          </div>
          <label className={COLUMN_CLASS}>
            <span className={LABEL_CLASS}>{t('session.tempHp')}</span>
            <input
              type="number"
              min={0}
              value={tempHp}
              onChange={event => onTempHpChange(Math.max(0, Math.floor(Number(event.currentTarget.value) || 0)))}
              className={`${INPUT_CLASS} print:hidden`}
            />
            <span className={`${VALUE_CLASS} hidden print:flex`}>{tempHp}</span>
          </label>
        </div>

        <div
          role="meter"
          aria-label={t('session.currentHp')}
          aria-valuemin={0}
          aria-valuemax={capacity}
          aria-valuenow={realHp}
          className={`flex h-[8px] w-full overflow-hidden rounded-full ${ratio < 0.25 ? 'bg-red-500/20' : 'bg-canvas'}`}
        >
          <div className={`h-full transition-[width,background-color] ${fill}`} style={{ width: `${ratio * 100}%` }} />
          {tempRatio > 0 && <div className="h-full bg-sky-400 transition-[width]" style={{ width: `${tempRatio * 100}%` }} />}
        </div>
        {children}
      </div>
    );
  }
}
