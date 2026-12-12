import React, { useEffect, useMemo, useState } from 'react';
import {
  AttributeKey,
  CharacterSpellcastingState,
  ClassItem,
  FeatSelectionRecord,
  ProficiencyRank,
  SpellItem,
  Spellbook,
} from '../types/pf2e';
import { fetchFeatById, fetchSpellById, fetchSpellbookById, fetchSpellbooks, fetchSpells } from '../services/api';
import { cleanDescriptionHtml, getProficiencyBonus } from '../utils/formatters';
import { parseConsciousMindCantrips } from '../utils/psychic';
import { spellSlotsForClass } from '../utils/spellcasting';
import { ProficiencySelector } from './ProficiencySelector';
import { SpellDetailModal } from './SpellDetailModal';
import { useI18n } from '../i18n/I18nContext';
import { attributeShort, signed } from '../i18n/gameTerms';
import { BookOpen, RotateCcw, Sparkles, Star, Zap } from 'lucide-react';
import { SPELL_RANKS, SpellSlotLedger } from '../domain/SpellSlotLedger';
import { PreparedSpellSlots } from './PreparedSpellSlots';

const CLASS_SPELLCASTING_DEFAULTS: Record<string, { tradition: string; ability: AttributeKey }> = {
  wizard: { tradition: 'arcane', ability: 'int' },
  cleric: { tradition: 'divine', ability: 'wis' },
  druid: { tradition: 'primal', ability: 'wis' },
  bard: { tradition: 'occult', ability: 'cha' },
  sorcerer: { tradition: 'arcane', ability: 'cha' },
  witch: { tradition: 'arcane', ability: 'int' },
  oracle: { tradition: 'divine', ability: 'cha' },
  psychic: { tradition: 'occult', ability: 'cha' },
  magus: { tradition: 'arcane', ability: 'int' },
  summoner: { tradition: 'arcane', ability: 'cha' },
  animist: { tradition: 'divine', ability: 'wis' },
  necromancer: { tradition: 'occult', ability: 'int' },
};

const PREPARED_CASTERS = new Set(['animist', 'cleric', 'druid', 'magus', 'necromancer', 'witch', 'wizard']);
type BookSpellGroup = number | 'focus' | 'ritual';

interface LoadedSpellbook {
  id: string;
  spells: SpellItem[] | null;
}

export function deriveDefaultSpellcasting(
  selectedClass: ClassItem | null,
  level: number
): CharacterSpellcastingState {
  let isCaster = false;
  let defaultAbility: AttributeKey = 'int';
  let defaultTradition = '';

  if (selectedClass) {
    const slug = (selectedClass.slug || selectedClass.name || '').toLowerCase().trim();
    const mapped = CLASS_SPELLCASTING_DEFAULTS[slug];
    if (mapped) {
      isCaster = true;
      defaultTradition = mapped.tradition;
      defaultAbility = mapped.ability;
    }
  }

  const proficiency: ProficiencyRank = isCaster
    ? (level >= 19 ? 4 : level >= 15 ? 3 : level >= 7 ? 2 : 1)
    : 0;

  return {
    tradition: defaultTradition,
    ability: defaultAbility,
    proficiency,
    slotsMax: isCaster ? spellSlotsForClass(selectedClass?.slug || selectedClass?.name || '', level) : {},
    slotsUsed: {},
    signatureSpells: [],
  };
}

interface Props {
  spellcasting: CharacterSpellcastingState;
  attributes: Record<AttributeKey, number>;
  level: number;
  isPsychic?: boolean;
  spellcastingClass?: string;
  /** Selected conscious mind feat id for Psychic characters. */
  consciousMindId?: string;
  /** Learned feats with the `amp` trait up to the active level. */
  ampFeats?: FeatSelectionRecord[];
  focusPoints?: number;
  maxFocusPoints?: number;
  /** Focus spells granted by the selected druid orders. */
  orderSpellIds?: string[];
  onSpendFocusPoint?: () => void;
  /** The class fixes the spellcasting attribute (e.g. psychic subconscious mind). */
  abilityLocked?: boolean;
  /** Status penalty from conditions (frightened, sickened, stupefied); zero or negative. */
  conditionPenalty?: number;
  locked: boolean;
  onChange: (next: CharacterSpellcastingState) => void;
  onSlotsChange: (update: (ledger: SpellSlotLedger, previous: CharacterSpellcastingState) => CharacterSpellcastingState) => void;
}

export const SpellsSheetTab: React.FC<Props> = ({
  spellcasting,
  attributes,
  level,
  isPsychic = false,
  spellcastingClass = '',
  consciousMindId = '',
  ampFeats = [],
  focusPoints = 0,
  maxFocusPoints = 0,
  orderSpellIds = [],
  onSpendFocusPoint,
  abilityLocked = false,
  conditionPenalty = 0,
  locked,
  onChange,
  onSlotsChange,
}) => {
  const { t } = useI18n();
  const [spellbooks, setSpellbooks] = useState<Spellbook[] | null>(null);
  const [spellbookListError, setSpellbookListError] = useState(false);
  const [loadedSpellbook, setLoadedSpellbook] = useState<LoadedSpellbook | null>(null);
  const [selectedBookSpell, setSelectedBookSpell] = useState<SpellItem | null>(null);
  const [psiCantripNames, setPsiCantripNames] = useState<string[]>([]);
  const [psiCantripSpells, setPsiCantripSpells] = useState<Record<string, SpellItem>>({});
  const [selectedPsiSpell, setSelectedPsiSpell] = useState<SpellItem | null>(null);
  const [orderSpells, setOrderSpells] = useState<SpellItem[]>([]);
  const [selectedOrderSpell, setSelectedOrderSpell] = useState<SpellItem | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all(orderSpellIds.map(id => fetchSpellById(id).catch(() => null)))
      .then(spells => { if (active) setOrderSpells(spells.filter((spell): spell is SpellItem => spell !== null)); });
    return () => { active = false; };
  }, [orderSpellIds.join(',')]);

  useEffect(() => {
    let active = true;
    fetchSpellbooks()
      .then((list) => { if (active) setSpellbooks(list); })
      .catch(() => { if (active) setSpellbookListError(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const id = spellcasting.spellbookId;
    setSelectedBookSpell(null);
    if (!id) {
      setLoadedSpellbook(null);
      return;
    }
    let active = true;
    fetchSpellbookById(id)
      .then((sb) => {
        if (!active) return;
        const items = (sb.spells || []).filter((s): s is SpellItem => typeof s !== 'string');
        setLoadedSpellbook({ id, spells: items });
      })
      .catch(() => { if (active) setLoadedSpellbook({ id, spells: null }); });
    return () => { active = false; };
  }, [spellcasting.spellbookId]);

  useEffect(() => {
    let active = true;
    if (!isPsychic || !consciousMindId) {
      setPsiCantripNames([]);
      setPsiCantripSpells({});
      return;
    }
    fetchFeatById(consciousMindId)
      .then(async (mindFeat) => {
        if (!active) return;
        const { standardCantrips, uniqueCantrips } = parseConsciousMindCantrips(mindFeat.description, level);
        const names = [...standardCantrips, ...uniqueCantrips];
        setPsiCantripNames(names);

        const resolved: Record<string, SpellItem> = {};
        await Promise.all(
          names.map(async (name) => {
            try {
              const res = await fetchSpells({
                search: name,
                rank: '0',
                tradition: 'all',
                category: 'all',
                defense: 'all',
                actions: 'all',
                trait: 'all',
                rarity: 'all',
                limit: 10,
                offset: 0,
              });
              const match = res.spells.find((sp) => sp.name.toLowerCase() === name.toLowerCase()) || res.spells[0];
              if (match) resolved[name] = match;
            } catch { /* ignore */ }
          })
        );
        if (active) setPsiCantripSpells(resolved);
      })
      .catch(() => {
        if (active) {
          setPsiCantripNames([]);
          setPsiCantripSpells({});
        }
      });
    return () => { active = false; };
  }, [isPsychic, consciousMindId, level]);

  const abilityMod = attributes[spellcasting.ability] || 0;
  const profBonus = getProficiencyBonus(spellcasting.proficiency, level);
  const spellAttack = abilityMod + profBonus + conditionPenalty;
  const spellDc = 10 + spellAttack;

  const toggleSignature = (spellName: string) => {
    const exists = spellcasting.signatureSpells.includes(spellName);
    const next = exists
      ? spellcasting.signatureSpells.filter((s) => s !== spellName)
      : [...spellcasting.signatureSpells, spellName];
    onChange({ ...spellcasting, signatureSpells: next });
  };

  const setSlotMax = (rank: number, value: number) => {
    const clean = Math.max(0, Math.min(99, Math.floor(value) || 0));
    onSlotsChange((ledger, previous) => ledger.resize({ ...previous.slotsMax, [rank]: clean }));
  };

  const ledger = new SpellSlotLedger(spellcasting);
  const isPreparedCaster = PREPARED_CASTERS.has(spellcastingClass.toLowerCase().trim());

  const spellbookId = spellcasting.spellbookId;
  const linkedSpellbook = spellbookId && loadedSpellbook?.id === spellbookId ? loadedSpellbook : null;
  const spellGroups = useMemo(() => {
    const groups = new Map<BookSpellGroup, SpellItem[]>();
    for (const spell of linkedSpellbook?.spells ?? []) {
      let group: BookSpellGroup = spell.rank;
      if (spell.rank === 0 || spell.category === 'cantrip' || spell.traits?.includes('"cantrip"')) group = 0;
      else if (spell.category === 'focus' || spell.traits?.includes('"focus"')) group = 'focus';
      else if (spell.category === 'ritual' || spell.traits?.includes('"ritual"')) group = 'ritual';
      const spells = groups.get(group);
      if (spells) spells.push(spell);
      else groups.set(group, [spell]);
    }
    return groups;
  }, [linkedSpellbook]);
  const totalMax = SPELL_RANKS.reduce((total, rank) => total + ledger.capacity(rank), 0);
  const totalUsed = SPELL_RANKS.reduce((total, rank) => total + ledger.used(rank), 0);
  const canPrepare = isPreparedCaster ? SPELL_RANKS.flatMap(rank => spellGroups.get(rank) ?? []) : [];
  const preparedBySpell = new Map<string, Map<number, { total: number; available: number }>>();
  if (isPreparedCaster) {
    for (const rank of SPELL_RANKS) {
      for (const slot of ledger.prepared(rank)) {
        if (!slot.spell) continue;
        const byRank = preparedBySpell.get(slot.spell.id) ?? new Map<number, { total: number; available: number }>();
        const count = byRank.get(rank) ?? { total: 0, available: 0 };
        byRank.set(rank, { total: count.total + 1, available: count.available + Number(!slot.spent) });
        preparedBySpell.set(slot.spell.id, byRank);
      }
    }
  }

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-xl border border-border-strong bg-inset p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="block w-full max-w-sm space-y-1">
            <span className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-text-secondary">
              <BookOpen className="size-4 text-accent-text" aria-hidden="true" />
              {t('sheet.spells.linkedSpellbook')}
            </span>
            <select
              value={spellbookId || ''}
              disabled={locked}
              onChange={event => onChange({ ...spellcasting, spellbookId: event.currentTarget.value || undefined })}
              className="w-full rounded-lg border border-border-strong bg-control px-2.5 py-1.5 text-xs font-semibold text-text-primary"
            >
              <option value="">{t('sheet.spells.noSpellbook')}</option>
              {spellbookId && !spellbooks?.some(book => book.id === spellbookId) && (
                <option value={spellbookId}>{t('sheet.spells.savedSpellbook')}</option>
              )}
              {spellbooks?.map(book => <option key={book.id} value={book.id}>{book.name}</option>)}
            </select>
          </label>
          <span role="status" className="text-xs font-bold tabular-nums text-text-secondary">
            {t('sheet.spells.slotsUsed', { used: totalUsed, max: totalMax })}
          </span>
        </div>

        {spellbookListError && <p role="alert" className="text-xs text-status-danger">{t('sheet.spells.spellbookListError')}</p>}
        {spellbooks?.length === 0 && !spellbookId && <p className="text-xs text-text-muted">{t('spellbook.createHint')}</p>}
        {spellbookId && !linkedSpellbook && <p role="status" className="text-xs text-text-muted">{t('common.loading')}</p>}
        {linkedSpellbook?.spells === null && <p role="alert" className="text-xs text-status-danger">{t('spellbook.loadError')}</p>}
        {linkedSpellbook?.spells?.length === 0 && <p className="text-xs text-text-muted">{t('spellbook.empty')}</p>}

        {isPreparedCaster && (
          <PreparedSpellSlots
            ledger={ledger}
            spells={canPrepare}
            locked={locked}
            t={t}
            onPrepare={(rank, index, spell) => onSlotsChange(current => current.prepare(rank, index, spell))}
            onRestore={(rank, index) => onSlotsChange(current => current.restore(rank, index))}
          />
        )}

        {([0, ...SPELL_RANKS, 'focus', 'ritual'] as const).map(group => {
          const spells = spellGroups.get(group);
          if (!spells) return null;
          const rank = typeof group === 'number' && group > 0 ? group : null;
          const max = rank === null ? 0 : ledger.capacity(rank);
          const used = rank === null ? 0 : ledger.used(rank);
          const heading = rank !== null ? t('sheet.spells.rankLabel', { rank })
            : group === 0 ? t('sheet.spells.cantrips')
            : t(`spell.category.${group === 'focus' ? 'focus' : 'ritual'}`);
          const canSpend = rank !== null ? used < max : group === 'focus' && focusPoints > 0 && Boolean(onSpendFocusPoint);
          const onSpend = rank === null ? onSpendFocusPoint : () => onSlotsChange(current => current.adjust(rank, 1));

          return (
            <div key={group} className="space-y-1.5 border-t border-border-subtle pt-2">
              <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs">
                <h4 className="font-bold uppercase text-text-secondary">{heading}</h4>
                {rank !== null && <span className="tabular-nums text-text-muted">{t('sheet.spells.slotsUsed', { used, max })}</span>}
                {group === 'focus' && <span className="tabular-nums text-text-muted">{t('sheet.spells.focusPoolLabel', { current: focusPoints, max: maxFocusPoints })}</span>}
                {group === 0 && <span className="text-text-muted">{t('sheet.spells.noSlotCost')}</span>}
              </div>
              <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
                {spells.map(spell => {
                  const signature = spellcasting.signatureSpells.includes(spell.name);
                  const preparations = preparedBySpell.get(spell.id);
                  return (
                    <div key={spell.id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-xs">
                      <button
                        type="button"
                        data-lock-exempt
                        onClick={() => setSelectedBookSpell(spell)}
                        className="min-w-0 flex-1 text-left font-semibold text-text-primary hover:text-accent-text hover:underline"
                      >
                        {spell.name}
                      </button>
                      {rank !== null && (
                        <button
                          type="button"
                          onClick={() => toggleSignature(spell.name)}
                          aria-pressed={signature}
                          aria-label={t('sheet.spells.markSignature')}
                          title={t('sheet.spells.markSignature')}
                          className={`shrink-0 rounded p-1 ${signature ? 'bg-accent/15 text-accent-text' : 'text-text-muted hover:text-text-primary'}`}
                        >
                          <Star className={`size-3.5 ${signature ? 'fill-current' : ''}`} aria-hidden="true" />
                        </button>
                      )}
                      {rank !== null && isPreparedCaster && (preparations ? Array.from(preparations, ([slotRank, count]) => (
                        <button
                          key={slotRank}
                          type="button"
                          data-lock-exempt
                          onClick={() => onSlotsChange(current => current.expend(slotRank, spell.id))}
                          disabled={count.available === 0}
                          className="rounded-lg border border-accent/40 bg-accent/15 px-2 py-1 text-[0.75rem] font-bold text-accent-text enabled:hover:bg-accent/25 disabled:border-border-subtle disabled:bg-inset disabled:text-text-muted"
                        >
                          {t('sheet.spells.usePreparedRank', { rank: slotRank, available: count.available, total: count.total })}
                        </button>
                      )) : <span className="text-[0.75rem] text-text-muted">{t('sheet.spells.notPrepared')}</span>)}
                      {((rank !== null && !isPreparedCaster) || group === 'focus') && (
                        <button
                          type="button"
                          data-lock-exempt
                          onClick={onSpend}
                          disabled={!canSpend}
                          className="rounded-lg border border-accent/40 bg-accent/15 px-2 py-1 text-[0.75rem] font-bold text-accent-text enabled:hover:bg-accent/25 disabled:border-border-subtle disabled:bg-inset disabled:text-text-muted"
                        >
                          {canSpend ? t('sheet.spells.recordCast') : t(rank === null ? 'sheet.spells.noFocusAvailable' : 'sheet.spells.noSlotsAvailable')}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>

      {/* Spell Attack, Spell DC & Config */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-3 bg-inset border border-border-strong rounded-xl p-3.5 flex flex-col justify-between">
          <span className="text-xs uppercase font-bold text-text-secondary">{t('sheet.spells.attack')}</span>
          <span className="text-2xl font-black text-accent-text tabular-nums mt-1">{signed(spellAttack)}</span>
          <span className="text-xs text-text-muted tabular-nums">
            {attributeShort(t, spellcasting.ability)} ({signed(abilityMod)}) + {profBonus}{conditionPenalty !== 0 ? ` ${signed(conditionPenalty)}` : ''}
          </span>
        </div>

        <div className="lg:col-span-3 bg-inset border border-border-strong rounded-xl p-3.5 flex flex-col justify-between">
          <span className="text-xs uppercase font-bold text-text-secondary">{t('sheet.spells.dc')}</span>
          <span className="text-2xl font-black text-white tabular-nums mt-1">{spellDc}</span>
          <span className="text-xs text-text-muted tabular-nums">
            10 + {attributeShort(t, spellcasting.ability)} ({signed(abilityMod)}) + {profBonus}{conditionPenalty !== 0 ? ` ${signed(conditionPenalty)}` : ''}
          </span>
        </div>

        <div className="lg:col-span-6 bg-inset border border-border-strong rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          <div>
            <label className="text-xs uppercase font-bold text-text-secondary block mb-1">
              {t('sheet.spells.tradition')}
            </label>
            <select
              value={spellcasting.tradition}
              onChange={(e) => onChange({ ...spellcasting, tradition: e.target.value })}
              className="w-full bg-control border border-border-strong rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white"
            >
              <option value="">—</option>
              <option value="arcane">{t('tradition.arcane')}</option>
              <option value="divine">{t('tradition.divine')}</option>
              <option value="occult">{t('tradition.occult')}</option>
              <option value="primal">{t('tradition.primal')}</option>
            </select>
          </div>

          <div>
            <label className="text-xs uppercase font-bold text-text-secondary block mb-1">
              {t('sheet.spells.ability')}
            </label>
            <select
              value={spellcasting.ability}
              disabled={abilityLocked}
              onChange={(e) => onChange({ ...spellcasting, ability: e.target.value as AttributeKey })}
              className="w-full bg-control border border-border-strong rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white"
            >
              {(['int', 'wis', 'cha'] as const).map((attr) => (
                <option key={attr} value={attr}>
                  {attributeShort(t, attr)} ({signed(attributes[attr] || 0)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="text-xs uppercase font-bold text-text-secondary block mb-1">
              {t('sheet.spells.proficiency')}
            </span>
            <ProficiencySelector
              label={t('sheet.spells.proficiency')}
              value={spellcasting.proficiency}
              onChange={(proficiency) => onChange({ ...spellcasting, proficiency })}
            />
          </div>
        </div>
      </div>

      {/* Spell Slots (Ranks 1–10) */}
      <div className="bg-inset border border-border-strong rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-black uppercase text-text-secondary tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-accent-text" />
            <span>{t('sheet.spells.slots')}</span>
          </h4>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={locked}
              onClick={() => onSlotsChange(current => current.resize(spellSlotsForClass(spellcastingClass, level)))}
              className="px-2.5 py-1 rounded-lg bg-elevated hover:bg-control border border-border-strong text-xs font-bold text-accent-text transition-colors"
            >
              {t('sheet.spells.autoSlots', { level })}
            </button>
            <button
              type="button"
              data-lock-exempt
              onClick={() => onSlotsChange(current => current.restoreAll())}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-elevated hover:bg-control border border-border-strong text-xs font-bold text-text-secondary hover:text-white transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t('sheet.spells.restoreSlots')}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {SPELL_RANKS.map(rank => {
            const max = ledger.capacity(rank);
            const used = ledger.used(rank);
            const remaining = Math.max(0, max - used);
            return (
              <div key={rank} className="bg-surface border border-border-subtle rounded-xl p-2.5 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-1">
                  <span className="font-bold text-white">{t('sheet.spells.rankLabel', { rank })}</span>
                  <span className={`font-black tabular-nums ${remaining > 0 ? 'text-accent-text' : 'text-text-muted'}`}>
                    {t('sheet.spells.slotsUsed', { used, max })}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <label className="text-xs text-text-muted flex items-center gap-1">
                    <span>{t('sheet.spells.max')}</span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      disabled={locked}
                      value={max}
                      onChange={(e) => setSlotMax(rank, Number(e.target.value))}
                      className="w-11 bg-inset border border-border-strong rounded px-1.5 py-0.5 text-xs text-white text-center tabular-nums"
                    />
                  </label>
                  {!isPreparedCaster && <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-lock-exempt
                      disabled={remaining <= 0}
                      onClick={() => onSlotsChange(current => current.adjust(rank, 1))}
                      className="w-6 h-6 rounded bg-control hover:bg-control-hover disabled:opacity-40 text-white font-bold"
                      title="-1"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      data-lock-exempt
                      disabled={used <= 0}
                      onClick={() => onSlotsChange(current => current.adjust(rank, -1))}
                      className="w-6 h-6 rounded bg-control hover:bg-control-hover disabled:opacity-40 text-white font-bold"
                      title="+1"
                    >
                      +
                    </button>
                  </div>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <section className="space-y-2 rounded-xl border border-border-strong bg-inset p-4">
        <h4 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-text-secondary">
          <Star className="size-4 text-accent-text" aria-hidden="true" />
          {t('sheet.spells.signatureSpells')}
        </h4>
        {spellcasting.signatureSpells.length === 0 ? (
          <p className="text-xs italic text-text-muted">{t('sheet.spells.noSignature')}</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {spellcasting.signatureSpells.map(name => (
              <button
                key={name}
                type="button"
                onClick={() => toggleSignature(name)}
                className="flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/15 px-2.5 py-1 text-xs font-bold text-accent-text hover:bg-accent/25"
              >
                <Star className="size-3 fill-current" aria-hidden="true" />
                {name}
              </button>
            ))}
          </div>
        )}
      </section>

      {orderSpells.length > 0 && (
        <div className="bg-inset border border-border-strong rounded-xl p-4 space-y-3">
          <h4 className="text-xs font-black uppercase text-text-secondary tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-accent-text" />
            <span>{t('sheet.spells.orderSpells')}</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
            {orderSpells.map(spell => (
              <button key={spell.id} type="button" data-lock-exempt onClick={() => setSelectedOrderSpell(spell)}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-surface border border-border-subtle hover:border-accent/60 text-left text-xs transition-colors">
                <span className="font-semibold text-white truncate">{spell.name}</span>
                <span className="text-[11px] font-bold text-accent-text uppercase shrink-0">{t('sheet.spells.rankLabel', { rank: spell.rank })}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Psychic Psi Cantrips & Amps */}
      {isPsychic && (
        <div className="bg-inset border border-border-strong rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="text-xs font-black uppercase text-text-secondary tracking-wider flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-accent-text" />
              <span>{t('sheet.spells.psiCantripsAndAmps')}</span>
            </h4>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-surface border border-border-subtle text-xs font-bold text-text-secondary tabular-nums">
                {t('sheet.spells.focusPoolLabel', { current: focusPoints, max: maxFocusPoints })}
              </span>
              {onSpendFocusPoint && (
                <button
                  type="button"
                  disabled={focusPoints <= 0}
                  onClick={onSpendFocusPoint}
                  className="flex items-center gap-1 px-3 py-1 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed text-accent-contrast text-xs font-bold transition-colors"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{t('sheet.spells.ampButton')}</span>
                </button>
              )}
            </div>
          </div>

          {psiCantripNames.length === 0 ? (
            <p className="text-xs text-text-muted italic">{t('sheet.spells.noPsiCantrips')}</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
              {psiCantripNames.map((name) => {
                const spell = psiCantripSpells[name];
                return (
                  <button
                    key={name}
                    type="button"
                    disabled={!spell}
                    data-lock-exempt
                    onClick={() => spell && setSelectedPsiSpell(spell)}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-surface border border-border-subtle hover:border-accent/60 disabled:opacity-70 text-left text-xs transition-colors"
                  >
                    <span className="font-semibold text-white truncate">{name}</span>
                    <span className="text-[11px] font-bold text-accent-text uppercase shrink-0">Psi</span>
                  </button>
                );
              })}
            </div>
          )}

          {ampFeats.length > 0 && (
            <div className="pt-2 border-t border-border-subtle space-y-2">
              <span className="text-xs font-bold uppercase text-text-muted block">
                {t('sheet.spells.ampFeats')}
              </span>
              <div className="space-y-1.5">
                {ampFeats.map((feat) => (
                  <details key={`${feat.level}-${feat.featId}`} className="rounded-lg bg-surface border border-border-subtle px-3 py-2">
                    <summary className="cursor-pointer text-xs font-bold text-white flex items-center justify-between">
                      <span>{feat.featName}</span>
                      <span className="text-accent-text">Lv {feat.level}</span>
                    </summary>
                    {feat.description && (
                      <div
                        className="pf-prose text-xs text-text-secondary mt-2"
                        dangerouslySetInnerHTML={{ __html: cleanDescriptionHtml(feat.description, { actorLevel: level }) }}
                      />
                    )}
                  </details>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {selectedBookSpell && (
        <SpellDetailModal spell={selectedBookSpell} characterLevel={level} onClose={() => setSelectedBookSpell(null)} />
      )}
      {selectedPsiSpell && (
        <SpellDetailModal
          spell={selectedPsiSpell}
          characterLevel={level}
          onClose={() => setSelectedPsiSpell(null)}
        />
      )}
      {selectedOrderSpell && (
        <SpellDetailModal spell={selectedOrderSpell} characterLevel={level} onClose={() => setSelectedOrderSpell(null)} />
      )}
    </div>
  );
};
