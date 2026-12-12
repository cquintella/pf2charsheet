import React from 'react';
import { SessionState } from '../utils/conditions';
import { useI18n } from '../i18n/I18nContext';
import { LevelSquares } from './LevelSquares';
import { HitPoints } from './HitPoints';
import { Shield, Sparkles, Skull, AlertTriangle, Swords } from 'lucide-react';

interface SessionCombatPanelProps {
  session: SessionState;
  maxHp: number;
  equippedShield?: { name: string; acBonus: number } | null;
  onChange: (next: SessionState) => void;
  onCurrentHpChange: (value: number) => void;
  onTempHpChange: (value: number) => void;
}

const VALUE_CONDITIONS: readonly (keyof Omit<SessionState['conditions'], 'offGuard'>)[] = [
  'frightened',
  'sickened',
  'clumsy',
  'drained',
  'enfeebled',
  'slowed',
  'stupefied',
];

export const SessionCombatPanel: React.FC<SessionCombatPanelProps> = ({ session, maxHp, equippedShield, onChange, onCurrentHpChange, onTempHpChange }) => {
  const { t } = useI18n();
  const hasShield = Boolean(equippedShield);
  const shieldActive = hasShield && session.shieldRaised;

  return (
    <div className="bg-surface border border-border-strong rounded-2xl p-4 shadow-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border-subtle">
        <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
          <Swords className="w-4 h-4 text-status-danger" />
          <span>{t('session.title')}</span>
        </h3>

        <button
          type="button"
          disabled={!hasShield}
          title={hasShield ? `${equippedShield!.name} (+${equippedShield!.acBonus} ${t('common.ac')})` : t('session.needEquippedShield')}
          onClick={() => onChange({ ...session, shieldRaised: !session.shieldRaised })}
          aria-pressed={shieldActive}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
            shieldActive
              ? 'bg-status-info-bg text-status-info border-status-info-border'
              : 'bg-elevated hover:bg-control text-text-secondary border-border-strong'
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          <span>
            {shieldActive ? t('session.shieldRaised') : t('session.raiseShield')}
            {equippedShield ? ` (+${equippedShield.acBonus} ${t('common.ac')})` : ''}
          </span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* Coluna Esquerda: Hit Points + Hero/Focus Points embaixo */}
        <div className="lg:col-span-6 space-y-3">
          <HitPoints
            t={t}
            currentHp={session.currentHp ?? maxHp}
            maxHp={maxHp}
            tempHp={session.tempHp}
            allowCurrentHpWhileLocked
            onCurrentHpChange={onCurrentHpChange}
            onTempHpChange={onTempHpChange}
            onFullHeal={() => onChange({ ...session, currentHp: maxHp, dying: 0 })}
          />

          {/* Cápsula: Hero Points & Focus Points (embaixo de Hit Points) */}
          <div className="bg-inset border border-border-subtle rounded-xl p-3 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2.5">
            <div className="bg-surface border border-border-subtle rounded-xl p-2.5 space-y-1">
              <span className="text-xs font-bold uppercase text-text-muted flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-accent-text" />
                {t('session.heroPoints')}
              </span>
              <LevelSquares
                label={t('session.heroPoints')}
                value={session.heroPoints}
                max={3}
                onChange={value => onChange({ ...session, heroPoints: value })}
              />
            </div>

            <div className="bg-surface border border-border-subtle rounded-xl p-2.5 space-y-1">
              <span className="text-xs font-bold uppercase text-text-muted block truncate">{t('session.focusPoints')}</span>
              <LevelSquares
                label={t('session.focusPoints')}
                value={session.focusPoints}
                max={Math.min(3, Math.max(1, session.maxFocusPoints || 3)) as 1 | 2 | 3}
                onChange={value => onChange({ ...session, focusPoints: value })}
              />
            </div>
          </div>

          {/* Cápsula: Dying & Wounded (embaixo de Hero Points e Focus Points) */}
          <div className="bg-inset border border-border-subtle rounded-xl p-3 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2.5">
            <div className="bg-surface border border-border-subtle rounded-xl p-2.5 space-y-1">
              <span className="text-xs font-bold uppercase text-text-muted flex items-center gap-1">
                <Skull className="w-3.5 h-3.5 text-status-danger" />
                {t('session.dying')}
              </span>
              <LevelSquares
                label={t('session.dying')}
                value={session.dying}
                max={4}
                onChange={value => onChange({ ...session, dying: value })}
              />
            </div>

            <div className="bg-surface border border-border-subtle rounded-xl p-2.5 space-y-1">
              <span className="text-xs font-bold uppercase text-text-muted flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-status-warn" />
                {t('session.wounded')}
              </span>
              <LevelSquares
                label={t('session.wounded')}
                value={session.wounded}
                max={3}
                onChange={value => onChange({ ...session, wounded: value })}
              />
            </div>
          </div>
        </div>

        {/* Coluna Direita: Conditions */}
        <div className="lg:col-span-6 bg-inset border border-border-subtle rounded-xl p-3 space-y-2">
          <div className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="text-xs font-bold uppercase text-text-muted">{t('session.conditions')}</span>
              <span className="text-xs text-text-muted">{t('session.clearLevelHint')}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChange({ ...session, conditions: { ...session.conditions, offGuard: !session.conditions.offGuard } })}
                aria-pressed={session.conditions.offGuard}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors text-left ${
                  session.conditions.offGuard
                    ? 'bg-status-danger-bg text-status-danger border-status-danger-border'
                    : 'bg-surface text-text-secondary border-border-subtle hover:border-border-strong'
                }`}
              >
                {t('session.condition.offGuard')}
              </button>

              {VALUE_CONDITIONS.map(key => {
                const value = session.conditions[key];
                const label = t(`session.condition.${key}`);

                return (
                  <div
                    key={key}
                    className={`flex flex-wrap items-center justify-between gap-x-2 rounded-lg px-2.5 py-1 text-xs border ${
                      value > 0
                        ? 'bg-status-warn-bg text-status-warn border-status-warn-border font-bold'
                        : 'bg-surface text-text-secondary border-border-subtle'
                    }`}
                  >
                    <span>{label}</span>
                    <LevelSquares
                      label={label}
                      value={value}
                      max={4}
                      onChange={level => onChange({ ...session, conditions: { ...session.conditions, [key]: level } })}
                    />
                  </div>
                );
              })}
            </div>
              </div>
        </div>
      </div>
    </div>
  );
};
