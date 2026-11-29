import { CombatActivities } from './CombatActivities';
import React, { useState, useEffect, useMemo, useRef, useLayoutEffect } from 'react';
import { 
  AncestryItem, 
  HeritageItem,
  BackgroundItem,  
  ClassItem, 
  AttributeKey, 
  SkillKey,
  ProficiencyRank,
  LoreSkillEntry,
  CharacterSpellcastingState,
  HpProgressionMode,
  FeatItem,
  FeatSelectionRecord,
  LevelProgressionData,
  SavedCharacterRecord,
  CharacterInventory,
  CharacterStrike,
  CharacterCompanion,
  VisionType
} from '../types/pf2e';
import { 
  fetchAncestries, 
  fetchBackgrounds, 
  fetchClasses, 
  fetchCharacters, 
  fetchFeatById,
  fetchFeats,
  saveCharacter 
} from '../services/api';
import { 
  ALL_ATTRIBUTES, 
  ALL_SKILLS, 
  SKILL_INFO, 
  getProficiencyBonus,
  resolvePf2eIcon,
  cleanDescriptionHtml
} from '../utils/formatters';
import { APPEARANCE_FIELDS, CharacterAppearance, CharacterDetails } from '../utils/characterDetails';
import { calculateWeaponStrike } from '../utils/strikeCalculation';
import { calculateArmorClass } from '../utils/armor';
import { applyFeatSkillEffects, evaluatePrerequisites, extractFeatSkillGrants, RuleContext } from '../utils/featRules';
import { ProgressionChoiceCatalog, ProgressionChoiceResolution } from '../utils/progressionChoices';
import { ProficiencySelector } from './ProficiencySelector';
import { StrikesView } from './StrikesView';
import { InventoryView } from './InventoryView';
import { FeatPickerModal } from './FeatPickerModal';
import { ThemeName } from './SettingsModal';
import { ConfirmDialog } from './ConfirmDialog';
import { DiceRollerModal } from './DiceRollerModal';
import { IconButton } from './IconButton';
import { SessionCombatPanel } from './SessionCombatPanel';
import { CompanionView } from './CompanionView';
import { PortraitPickerModal } from './PortraitPickerModal';
import { PsychicMindSelector } from './PsychicMindSelector';
import { resolvePortraitSrc } from '../utils/portrait';
import { exportCharacterToFillablePdf } from '../utils/pf2ePdfExport';
import { DEFAULT_SESSION_STATE, SessionState, computeConditionPenalties } from '../utils/conditions';
import { computeInitialSkillBudget, deriveDefaultLoreSkills } from '../utils/skills';
import { SpellsSheetTab, deriveDefaultSpellcasting } from './SpellsSheetTab';
import { PSYCHIC_MIND_ATTRIBUTES } from '../utils/psychic';
import { advanceSpellSlots, repairLegacyAutomaticSlots, spellSlotsForClass } from '../utils/spellcasting';
import { useI18n } from '../i18n/I18nContext';
import { TranslateFn } from '../i18n/Translator';
import { attributeName, attributeShort, skillName, proficiencyWithBonus, proficiencyShort, proficiencyName, signed } from '../i18n/gameTerms';
import { 
  Shield, 
  Heart, 
  Award, 
  BookOpen, 
  User, 
  Check, 
  Plus, 
  Save, 
  Trash2, 
  Layers, 
  CheckCircle2, 
  Star,
  Zap,
  Footprints,
  Eye,
  BicepsFlexed,
  Brain,
  ArrowUpCircle,
  ArrowDownCircle,
  FileDown,
  Camera,
  Dices,
  Download,
  Upload
} from 'lucide-react';
import { exportCharacterJson, parseImportedCharacterJson } from '../utils/characterJson';
import { getHeritageExtraTraits, hasVersatileHumanGeneralFeat, resolveVisionWithHeritage } from '../utils/heritage';

export interface SheetGuard { dirty: boolean; save: () => Promise<boolean>; }

interface LevelProgressionViewProps {
  theme: ThemeName;
  onThemeChange: (theme: ThemeName) => void;
  hpMode?: HpProgressionMode;
  defaultFreeArchetype?: boolean;
  pdfTemplate?: 'standard' | 'master';
  onGuardChange?: (guard: SheetGuard | null) => void;
  activeCharId?: string | null;
  onNavigateToCreator?: () => void;
  onCharacterSelected?: (char: SavedCharacterRecord) => void;
  onCharactersChanged?: () => void;
  onDeleteCharacter?: (char: SavedCharacterRecord) => void;
  initialSheetTab?: 'combat' | 'skills' | 'feats' | 'spells' | 'progression' | 'inventory' | 'companion' | 'annotations';
  onInitialSheetTabConsumed?: () => void;
  onOpenCharModal?: () => void;
}

// Feat slot definition by level
interface LevelSlotDefinition {
  id: string;
  title: string;
  category: 'ancestry' | 'class' | 'skill' | 'general' | 'archetype';
  maxLevel?: number;
}

function getFeatSlotsForLevel(
  t: TranslateFn,
  level: number,
  className: string = '',
  freeArchetype: boolean = false,
  classSystemJson?: string,
  levelFeats?: Record<string, FeatSelectionRecord>,
  hasBonusGeneralFeat: boolean = false
): LevelSlotDefinition[] {
  const slots: LevelSlotDefinition[] = [];

  let parsedClassFeatLevels: number[] | null = null;
  let parsedSkillFeatLevels: number[] | null = null;
  if (classSystemJson) {
    try {
      const sys = JSON.parse(classSystemJson) as {
        classFeatLevels?: { value?: number[] };
        skillFeatLevels?: { value?: number[] };
      };
      if (Array.isArray(sys.classFeatLevels?.value)) parsedClassFeatLevels = sys.classFeatLevels.value;
      if (Array.isArray(sys.skillFeatLevels?.value)) parsedSkillFeatLevels = sys.skillFeatLevels.value;
    } catch { /* fallback to name heuristic */ }
  }

  // Ancestry Feats at 1, 5, 9, 13, 17
  if ([1, 5, 9, 13, 17].includes(level)) {
    slots.push({
      id: `ancestry_${level}`,
      title: t('sheet.slot.ancestry', { level }),
      category: 'ancestry'
    });
  }

  // Class Feats (from class system_json or fallback heuristic)
  const isFighterOrCombatant = ['guerreiro', 'fighter', 'gunslinger'].some(c => className.toLowerCase().includes(c));
  const hasClassFeat = parsedClassFeatLevels
    ? parsedClassFeatLevels.includes(level)
    : (level === 1 && isFighterOrCombatant) || (level > 1 && level % 2 === 0);
  if (hasClassFeat) {
    slots.push({
      id: `class_${level}`,
      title: t('sheet.slot.class', { level }),
      category: 'class'
    });
  }

  // Druidic Order Level 1 granted feat
  if (level === 1 && levelFeats?.order_1) {
    slots.push({
      id: 'order_1',
      title: t('sheet.slot.orderFeat'),
      category: 'class',
      maxLevel: 1
    });
  }

  // Skill Feats (from class system_json or fallback heuristic)
  const isRogueOrInvestigator = ['ladino', 'rogue', 'investigador', 'investigator'].some(c => className.toLowerCase().includes(c));
  const hasSkillFeat = parsedSkillFeatLevels
    ? parsedSkillFeatLevels.includes(level)
    : (level > 1 && level % 2 === 0) || (isRogueOrInvestigator && level > 1);
  if (hasSkillFeat) {
    slots.push({
      id: `skill_${level}`,
      title: t('sheet.slot.skill', { level }),
      category: 'skill'
    });
  }

  // General Feats at odd levels: 3, 7, 11, 15, 19
  if ([3, 7, 11, 15, 19].includes(level)) {
    slots.push({
      id: `general_${level}`,
      title: t('sheet.slot.general', { level }),
      category: 'general'
    });
  }

  // Versatile Human Heritage grants a bonus Level 1 General Feat
  if (level === 1 && hasBonusGeneralFeat) {
    slots.push({
      id: 'versatile_heritage_1',
      title: t('sheet.slot.versatileHeritage'),
      category: 'general',
      maxLevel: 1
    });
  }

  if (freeArchetype && level >= 2 && level % 2 === 0) {
    slots.push({ id: `archetype_${level}`, title: t('sheet.slot.archetype', { level }), category: 'archetype' });
  }

  return slots;
}

function parseAncestryLanguageInfo(ancestry: AncestryItem | null): { fixed: string[]; extraCount: number } {
  if (!ancestry) return { fixed: [], extraCount: 0 };
  let fixed: string[] = [];
  let extraCount = 0;
  try {
    const raw = JSON.parse(ancestry.languages || '{}') as { value?: unknown[]; custom?: string };
    if (Array.isArray(raw.value)) {
      fixed = raw.value
        .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
        .map(item => item.trim().replace(/^[a-z]/, c => c.toUpperCase()));
    }
    if (typeof raw.custom === 'string' && raw.custom.trim()) {
      fixed.push(...raw.custom.split(',').map(s => s.trim()).filter(Boolean));
    }
  } catch { /* ignore */ }
  try {
    const sys = JSON.parse(ancestry.system_json || '{}') as { additionalLanguages?: { count?: number } };
    if (typeof sys.additionalLanguages?.count === 'number' && sys.additionalLanguages.count > 0) {
      extraCount = sys.additionalLanguages.count;
    }
  } catch { /* ignore */ }
  return { fixed, extraCount };
}

function maxSkillRankForLevel(level: number): ProficiencyRank {
  if (level >= 15) return 4;
  if (level >= 7) return 3;
  if (level >= 3) return 2;
  return 1;
}

function computeAttributesAtLevel(
  baseAttributes: Record<AttributeKey, number>,
  levelData: Record<number, LevelProgressionData>,
  targetLevel: number
): { mods: Record<AttributeKey, number>; partial: Record<AttributeKey, boolean> } {
  const mods: Record<AttributeKey, number> = { ...baseAttributes };
  const partial: Record<AttributeKey, boolean> = {
    str: false,
    dex: false,
    con: false,
    int: false,
    wis: false,
    cha: false,
  };

  for (let lvl = 1; lvl <= targetLevel; lvl++) {
    if ([5, 10, 15, 20].includes(lvl)) {
      for (const attr of levelData[lvl]?.attributeBoosts || []) {
        if (mods[attr] < 4) {
          mods[attr] += 1;
        } else if (!partial[attr]) {
          partial[attr] = true;
        } else {
          mods[attr] += 1;
          partial[attr] = false;
        }
      }
    }
    for (const attr of ALL_ATTRIBUTES) {
      const override = levelData[lvl]?.attributeOverrides?.[attr];
      if (typeof override === 'number' && Number.isInteger(override)) {
        mods[attr] = override;
        partial[attr] = false;
      }
    }
  }

  return { mods, partial };
}

export const LevelProgressionView: React.FC<LevelProgressionViewProps> = ({ 
  activeCharId,
  theme,
  onThemeChange,
  hpMode = 'full',
  defaultFreeArchetype = false,
  pdfTemplate = 'standard',
  onGuardChange,
  onNavigateToCreator,
  onCharacterSelected,
  onCharactersChanged,
  onDeleteCharacter,
  onOpenCharModal,
  initialSheetTab,
  onInitialSheetTabConsumed
}) => {
  const { t } = useI18n();
  // Compendium lists
  const [ancestries, setAncestries] = useState<AncestryItem[]>([]);
  const [, setBackgrounds] = useState<BackgroundItem[]>([]);
  const [, setClasses] = useState<ClassItem[]>([]);
  const [savedCharacters, setSavedCharacters] = useState<SavedCharacterRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Selected character base setup
  const [charId, setCharId] = useState<string>('char_' + Date.now().toString(36));
  const [strikes, setStrikes] = useState<CharacterStrike[]>([]);
  const [inventory, setInventory] = useState<CharacterInventory>({ items: [], coins: { pp: 0, gp: 0, sp: 0, cp: 0 } });
  const [session, setSession] = useState<SessionState>(DEFAULT_SESSION_STATE);
  const [companions, setCompanions] = useState<CharacterCompanion[]>([]);
  const [visionOverride, setVisionOverride] = useState<VisionType | ''>('');
  const [visionRange, setVisionRange] = useState('');
  const [senses, setSenses] = useState('');
  const [annotations, setAnnotations] = useState<string>('');
  const [skillAnnotations, setSkillAnnotations] = useState<string>('');
  const [languages, setLanguages] = useState('');
  const [newLanguage, setNewLanguage] = useState('');
  const [appearance, setAppearance] = useState<CharacterAppearance>(() => CharacterDetails.parseAppearance(null));
  const [xp, setXp] = useState(0);
  const [portrait, setPortrait] = useState<string | undefined>(undefined);
  const [isPortraitPickerOpen, setIsPortraitPickerOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<'combat' | 'skills' | 'feats' | 'spells' | 'progression' | 'inventory' | 'companion' | 'annotations'>(initialSheetTab ?? 'combat');
  useEffect(() => {
    if (initialSheetTab) {
      setSheetTab(initialSheetTab);
      onInitialSheetTabConsumed?.();
    }
  }, [initialSheetTab, onInitialSheetTabConsumed]);
  const [freeArchetype, setFreeArchetype] = useState(false);
  const effectiveFreeArchetype = freeArchetype || defaultFreeArchetype;
  const [charName, setCharName] = useState<string>(() => t('sheet.defaultCharacterName'));
  const [selectedAncestry, setSelectedAncestry] = useState<AncestryItem | null>(null);
  const [selectedHeritage, setSelectedHeritage] = useState<HeritageItem | null>(null);
  const [selectedBackground, setSelectedBackground] = useState<BackgroundItem | null>(null);
  const [selectedClass, setSelectedClass] = useState<ClassItem | null>(null);
  const [subclass, setSubclass] = useState('');
  const [psychicConsciousMind, setPsychicConsciousMind] = useState('');
  const [checkRoll, setCheckRoll] = useState<{ label: string; formula: string } | null>(null);
  const rollCheck = (label: string, modifier: number) => {
    const formula = modifier >= 0 ? `1d20+${modifier}` : `1d20${modifier}`;
    setCheckRoll({ label, formula });
  };
  const [choiceCatalog, setChoiceCatalog] = useState<ProgressionChoiceCatalog | null>(null);
  const [choiceCatalogError, setChoiceCatalogError] = useState(false);
  const [choiceCatalogAttempt, setChoiceCatalogAttempt] = useState(0);

  // Current Level being inspected / active level (1 to 20)
  const [currentLevel, setCurrentLevel] = useState<number>(1);
  const [inspectLevel, setInspectLevel] = useState<number>(1);

  // Base Level 1 Modifiers (STR, DEX, CON, INT, WIS, CHA)
  const [baseAttributes, setBaseAttributes] = useState<Record<AttributeKey, number>>({
    str: 4,
    dex: 2,
    con: 2,
    int: 0,
    wis: 1,
    cha: 0
  });

  // Level 1 Initial Trained Skills
  const [initialTrainedSkills, setInitialTrainedSkills] = useState<Set<SkillKey>>(
    new Set(['athletics', 'acrobatics', 'intimidation', 'survival'])
  );
  const [loreSkills, setLoreSkills] = useState<LoreSkillEntry[]>([]);
  const [newLoreName, setNewLoreName] = useState('');
  const [spellcasting, setSpellcasting] = useState<CharacterSpellcastingState>(() => deriveDefaultSpellcasting(null, 1));

  // Level data store: 1 to 20
  const [levelData, setLevelData] = useState<Record<number, LevelProgressionData>>(() => {
    const init: Record<number, LevelProgressionData> = {};
    for (let i = 1; i <= 20; i++) {
      init[i] = {
        level: i,
        attributeBoosts: [],
        skillIncreases: [],
        feats: {}
      };
    }
    return init;
  });

  // Sheet View Mode: 'consolidated' (unified view of all feats, skills, stats) or 'planner' (level-by-level evolution)
  // Modal Feat Picker State
  const [activeSlotModal, setActiveSlotModal] = useState<{
    slotId: string;
    slotTitle: string;
    slotCategory: string;
    maxLevel: number;
    level: number;
    ancestryTrait?: string | null;
    ancestryName?: string | null;
  } | null>(null);

  // Notification / Save status
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErrorMsg, setSaveErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const savedSnapshot = useRef<string | null>(null);
  const originalCharState = useRef<Record<string, unknown>>({});
  const needsBaseline = useRef(true);
  const importInputRef = useRef<HTMLInputElement>(null);

  // Load compendia and characters on mount
  useEffect(() => {
    async function loadAll() {
      setLoading(true);
      try {
        const [a, b, c, chars] = await Promise.all([
          fetchAncestries(),
          fetchBackgrounds(),
          fetchClasses(),
          fetchCharacters()
        ]);
        setAncestries(a);
        setBackgrounds(b);
        setClasses(c);

        if (chars.length > 0) {
          setSavedCharacters(chars);
          const initialTarget = (activeCharId && chars.find(c => c.id === activeCharId)) || chars[0];
          loadSavedCharacterRecord(initialTarget);
          onCharacterSelected?.(initialTarget);
        } else if (a.length && b.length && c.length) {
          // Auto-seed default iconic character (Valeros) so database has an active character ready
          const defaultAncestry = a.find(item => item.name.toLowerCase().includes('humano') || item.slug === 'human') || a[0];
          const defaultBackground = b.find(item => item.name.toLowerCase().includes('guerreiro') || item.slug === 'warrior') || b[0];
          const defaultClass = c.find(item => item.name.toLowerCase().includes('guerreiro') || item.slug === 'fighter') || c[0];

          if (defaultAncestry) setSelectedAncestry(defaultAncestry);
          if (defaultBackground) setSelectedBackground(defaultBackground);
          if (defaultClass) setSelectedClass(defaultClass);

          const initLevels: Record<number, any> = {};
          for (let i = 1; i <= 20; i++) {
            initLevels[i] = { level: i, attributeBoosts: [], skillIncreases: [], feats: {} };
          }

          const defaultValeros = {
            id: 'char_valeros',
            name: t('sheet.defaultCharacterName'),
            level: 1,
            ancestry: defaultAncestry?.name || 'Human',
            heritage: '',
            background: defaultBackground?.name || '',
            class: defaultClass?.name || 'Fighter',
            subclass: '',
            data: {
              charState: {
                name: t('sheet.defaultCharacterName'),
                level: 1,
                ancestry: defaultAncestry,
                background: defaultBackground,
                selectedClass: defaultClass
              },
              calculatedAttributes: {
                str: { mod: 4, score: 18 },
                dex: { mod: 2, score: 14 },
                con: { mod: 2, score: 14 },
                int: { mod: 0, score: 10 },
                wis: { mod: 1, score: 12 },
                cha: { mod: 0, score: 10 }
              },
              progressionLevels: initLevels,
              initialTrainedSkills: ['athletics', 'acrobatics', 'intimidation', 'survival'],
              combatStats: {
                ac: 15,
                perception: 4,
                fortitude: 5,
                reflex: 5,
                will: 4,
                speed: 25
              },
              hpStats: {
                ancestryHp: 8,
                classHp: 10,
                conMod: 2,
                perLevelHp: 12,
                totalHp: 20
              }
            }
          };

          await saveCharacter(defaultValeros);
          const refreshed = await fetchCharacters();
          setSavedCharacters(refreshed);
          if (refreshed.length > 0) {
            loadSavedCharacterRecord(refreshed[0]);
          }
        }
      } catch (err) {
        console.error('Erro ao inicializar progressão:', err);
      } finally {
        setLoading(false);
      }
    }
    loadAll();
  }, []);

  // Sync with activeCharId from parent if it changes
  useEffect(() => {
    if (activeCharId && savedCharacters.length > 0) {
      const match = savedCharacters.find(c => c.id === activeCharId);
      if (match && match.id !== charId) {
        loadSavedCharacterRecord(match);
      }
    }
  }, [activeCharId, savedCharacters, charId]);

  // Load saved character record (full reset to prevent cross-character data leakage)
  const loadSavedCharacterRecord = (rec: SavedCharacterRecord) => {
    try {
      needsBaseline.current = true;
      setCharId(rec.id);
      setCharName(rec.name);
      setCurrentLevel(rec.level || 1);
      setInspectLevel(rec.level || 1);

      const emptyLevels: Record<number, LevelProgressionData> = {};
      for (let i = 1; i <= 20; i++) {
        emptyLevels[i] = { level: i, attributeBoosts: [], skillIncreases: [], feats: {} };
      }
      const emptyBase: Record<AttributeKey, number> = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };

      const parsed = JSON.parse(rec.data_json || '{}');
      setPortrait(typeof parsed.portrait === 'string' && parsed.portrait.trim() !== '' ? parsed.portrait : undefined);
      setCompanions(Array.isArray(parsed.companions) ? parsed.companions : []);
      setVisionOverride(typeof parsed.visionOverride === 'string' ? (parsed.visionOverride as VisionType | '') : '');
      setVisionRange(typeof parsed.visionRange === 'string' ? parsed.visionRange : '');
      setSenses(typeof parsed.senses === 'string' ? parsed.senses : '');
      setAnnotations(typeof parsed.annotations === 'string' ? parsed.annotations : '');
      setSkillAnnotations(typeof parsed.skillAnnotations === 'string' ? parsed.skillAnnotations : '');
      const cs = parsed.charState || {};
      const savedLangs = typeof parsed.languages === 'string' ? parsed.languages.trim() : '';
      setLanguages(savedLangs || parseAncestryLanguageInfo(cs.ancestry || null).fixed.join(', '));
      setNewLanguage('');
      setAppearance(CharacterDetails.parseAppearance(parsed.appearance));
      setXp(CharacterDetails.parseXp(parsed.xp));
      setFreeArchetype(parsed.freeArchetype === true);
      setStrikes(Array.isArray(parsed.strikes) ? parsed.strikes : []);
      setInventory({ items: Array.isArray(parsed.inventory?.items) ? parsed.inventory.items : [], coins: { pp: 0, gp: 0, sp: 0, cp: 0, ...parsed.inventory?.coins } });
      const psychic = (cs.selectedClass?.slug || cs.selectedClass?.name || '').toLowerCase() === 'psychic';
      const loadedSession = parsed.session ? { ...DEFAULT_SESSION_STATE, ...parsed.session, conditions: { ...DEFAULT_SESSION_STATE.conditions, ...parsed.session?.conditions } } : { ...DEFAULT_SESSION_STATE };
      if (psychic && !loadedSession.maxFocusPoints) {
        loadedSession.maxFocusPoints = 2;
        if (!parsed.session) loadedSession.focusPoints = 2;
      }
      setSession(loadedSession);
      originalCharState.current = cs;
      setSelectedAncestry(cs.ancestry || null);
      setSelectedHeritage(cs.heritage || null);
      setSelectedBackground(cs.background || null);
      setSelectedClass(cs.selectedClass || null);
      setSubclass(rec.subclass || '');
      setPsychicConsciousMind(typeof cs.psychicConsciousMind === 'string' ? cs.psychicConsciousMind : '');
      setActiveSlotModal(null);

      const ca = parsed.calculatedAttributes || {};
      const newBase: Record<AttributeKey, number> = { ...emptyBase };
      ALL_ATTRIBUTES.forEach(attr => {
        if (parsed.baseAttributes?.[attr] !== undefined) {
          newBase[attr] = parsed.baseAttributes[attr];
        } else if (ca[attr]?.mod !== undefined) {
          newBase[attr] = ca[attr].mod;
        }
      });
      setBaseAttributes(newBase);

      setLevelData(parsed.progressionLevels ? { ...emptyLevels, ...parsed.progressionLevels } : emptyLevels);
      const savedSkills = Array.isArray(parsed.initialTrainedSkills) ? parsed.initialTrainedSkills : [];
      const recoveredSkills = savedSkills.length ? savedSkills : [
        ...computeInitialSkillBudget(cs.background || null, cs.selectedClass || null, newBase.int).autoTrained,
        ...(Array.isArray(cs.selectedSkills) ? cs.selectedSkills : []),
      ];
      setInitialTrainedSkills(new Set(recoveredSkills.filter((skill: unknown): skill is SkillKey => typeof skill === 'string' && ALL_SKILLS.includes(skill as SkillKey))));
      const defaultLore = deriveDefaultLoreSkills(cs.background || null, cs.selectedClass || null);
      const savedLore = Array.isArray(parsed.loreSkills) ? parsed.loreSkills as LoreSkillEntry[] : null;
      setLoreSkills(savedLore && savedLore.length > 0 ? savedLore : defaultLore);
      const loadedSpellcasting = parsed.spellcasting || deriveDefaultSpellcasting(cs.selectedClass || null, rec.level || 1);
      if (psychic) {
        if (!parsed.spellcasting && (cs.classKeyAttributeChoice === 'int' || cs.classKeyAttributeChoice === 'cha')) loadedSpellcasting.ability = cs.classKeyAttributeChoice;
      }
      const spellcastingClass: string = cs.selectedClass?.slug || cs.selectedClass?.name || '';
      loadedSpellcasting.slotsMax = {
        ...spellSlotsForClass(spellcastingClass, rec.level || 1),
        ...repairLegacyAutomaticSlots(loadedSpellcasting.slotsMax || {}, rec.level || 1, spellcastingClass),
      };
      setSpellcasting(loadedSpellcasting);
    } catch (e) {
      console.error('Erro ao carregar registro salvo:', e);
    }
  };

  const choiceKindsPresent = new Set(
    Object.values(levelData).flatMap(data =>
      Object.values(data.feats || {}).map(feat => ProgressionChoiceCatalog.definition(feat)?.kind).filter(Boolean)
    )
  );
  const needsOracleCatalog = choiceKindsPresent.has('mystery');
  const needsPatronCatalog = choiceKindsPresent.has('patron');
  const needsBloodlineCatalog = choiceKindsPresent.has('bloodline');
  const needsMindCatalog = choiceKindsPresent.has('consciousMind');
  const needsMuseCatalog = choiceKindsPresent.has('muse');
  const needsSwashbucklerCatalog = choiceKindsPresent.has('swashbucklerStyle');
  const needsSkillFeatCatalog = choiceKindsPresent.has('skillFeat');
  const needsInstinctCatalog = choiceKindsPresent.has('instinct');
  const needsCauseCatalog = choiceKindsPresent.has('cause');
  const needsWayCatalog = choiceKindsPresent.has('way');
  const needsInnovationCatalog = choiceKindsPresent.has('innovation');
  const needsImplementCatalog = choiceKindsPresent.has('implement');
  const needsKineticGateCatalog = choiceKindsPresent.has('kineticGate');
  const needsChoiceCatalog = (selectedClass?.slug || selectedClass?.name || '').toLowerCase() === 'druid'
    || choiceKindsPresent.size > 0;

  useEffect(() => {
    const requiredTraits = Object.values(levelData).flatMap(data => Object.values(data.feats || {}).map(feat => ProgressionChoiceCatalog.definition(feat)?.trait)).filter((trait): trait is string => !!trait);
    const hasMissingTagOptions = (needsPatronCatalog && !choiceCatalog?.tagOptions.patron?.length)
      || (needsBloodlineCatalog && !choiceCatalog?.tagOptions.bloodline?.length)
      || (needsMindCatalog && !choiceCatalog?.tagOptions.consciousMind?.length)
      || (needsMuseCatalog && !choiceCatalog?.tagOptions.muse?.length)
      || (needsSwashbucklerCatalog && !choiceCatalog?.tagOptions.swashbucklerStyle?.length)
      || (needsInstinctCatalog && !choiceCatalog?.tagOptions.instinct?.length)
      || (needsCauseCatalog && !choiceCatalog?.tagOptions.cause?.length)
      || (needsWayCatalog && !choiceCatalog?.tagOptions.way?.length)
      || (needsInnovationCatalog && !choiceCatalog?.tagOptions.innovation?.length)
      || (needsImplementCatalog && !choiceCatalog?.tagOptions.implement?.length)
      || (needsKineticGateCatalog && !choiceCatalog?.tagOptions.kineticGate?.length)
      || (needsSkillFeatCatalog && !choiceCatalog?.skillFeats.length);
    if (!needsChoiceCatalog || (choiceCatalog && (!needsOracleCatalog || choiceCatalog.mysteries.length > 0) && !hasMissingTagOptions && requiredTraits.every(trait => choiceCatalog.loadedTraits.includes(trait)))) return;
    let cancelled = false;
    setChoiceCatalogError(false);
    const filters = { search: '', level: 'all', action_type: 'all', actions: 'all', rarity: 'all', trait: 'druid', limit: 200, offset: 0 };
    const classTrait = (selectedClass?.slug || selectedClass?.name || '').toLowerCase();
    const extraTraits = new Set(Object.values(levelData).flatMap(data => Object.values(data.feats || {}).map(feat => ProgressionChoiceCatalog.definition(feat)?.trait)).filter((trait): trait is string => !!trait && trait !== 'druid'));
    const emptyFeats = Promise.resolve({ feats: [] as FeatItem[], total: 0 });
    Promise.all([
      fetchFeats({ ...filters, category: 'classfeature', level: '1' }),
      fetchFeats({ ...filters, category: 'class', max_level: '2' }),
      classTrait ? fetchFeats({ ...filters, trait: classTrait, category: 'class', level: '1' }) : emptyFeats,
      needsOracleCatalog ? fetchFeats({ ...filters, trait: 'oracle', category: 'classfeature', level: '1' }) : emptyFeats,
      needsPatronCatalog ? fetchFeats({ ...filters, trait: 'witch', category: 'classfeature', level: '1' }) : emptyFeats,
      needsBloodlineCatalog ? fetchFeats({ ...filters, trait: 'sorcerer', category: 'classfeature', level: '1' }) : emptyFeats,
      needsMindCatalog ? fetchFeats({ ...filters, trait: 'psychic', category: 'classfeature', level: '1' }) : emptyFeats,
      needsMuseCatalog ? fetchFeats({ ...filters, trait: 'bard', category: 'classfeature', level: '1' }) : emptyFeats,
      needsSwashbucklerCatalog ? fetchFeats({ ...filters, trait: 'swashbuckler', category: 'classfeature', level: '1' }) : emptyFeats,
      needsInstinctCatalog ? fetchFeats({ ...filters, trait: 'barbarian', category: 'classfeature', level: '1' }) : emptyFeats,
      needsCauseCatalog ? fetchFeats({ ...filters, trait: 'champion', category: 'classfeature', level: '1' }) : emptyFeats,
      needsWayCatalog ? fetchFeats({ ...filters, trait: 'gunslinger', category: 'classfeature', level: '1' }) : emptyFeats,
      needsInnovationCatalog ? fetchFeats({ ...filters, trait: 'inventor', category: 'classfeature', level: '1' }) : emptyFeats,
      needsImplementCatalog ? fetchFeats({ ...filters, trait: 'thaumaturge', category: 'classfeature', level: '1' }) : emptyFeats,
      needsKineticGateCatalog ? fetchFeats({ ...filters, trait: 'kineticist', category: 'classfeature', level: '1' }) : emptyFeats,
      needsSkillFeatCatalog ? fetchFeats({ ...filters, trait: 'all', category: 'skill', level: 'all', limit: 500 }) : emptyFeats,
      ...[...extraTraits].map(trait => fetchFeats({ ...filters, trait, category: 'class', max_level: '2' })),
    ]).then(async ([features, feats, classFeats, oracleFeatures, witchFeatures, sorcererFeatures, psychicFeatures, bardFeatures, swashbucklerFeatures, barbarianFeatures, championFeatures, gunslingerFeatures, inventorFeatures, thaumaturgeFeatures, kineticistFeatures, skillFeatResult, ...extraFeats]) => {
      if ([features, feats, classFeats, oracleFeatures, witchFeatures, sorcererFeatures, psychicFeatures, bardFeatures, swashbucklerFeatures, barbarianFeatures, championFeatures, gunslingerFeatures, inventorFeatures, thaumaturgeFeatures, kineticistFeatures, skillFeatResult, ...extraFeats].some(result => result.total > result.feats.length)) {
        throw new Error('Incomplete choice catalog');
      }
      const orders = features.feats.filter(ProgressionChoiceCatalog.isOrder);
      const mysteries = oracleFeatures.feats.filter(ProgressionChoiceCatalog.isMystery).sort((a, b) => a.name.localeCompare(b.name));
      const grantsById = new Map(feats.feats.map(feat => [feat.id, feat]));
      const missingIds = new Set([
        ...orders.map(order => ProgressionChoiceCatalog.orderGrantId(order)),
        ...mysteries.map(mystery => ProgressionChoiceCatalog.mysteryCurseId(mystery)),
        ...(needsOracleCatalog ? [ProgressionChoiceCatalog.oracularCurseId] : []),
        ...(needsSwashbucklerCatalog ? [ProgressionChoiceCatalog.panacheId, ProgressionChoiceCatalog.stylishCombatantId] : []),
        ...(needsSkillFeatCatalog ? [ProgressionChoiceCatalog.surpriseAttackId] : []),
        ...(needsInnovationCatalog ? [ProgressionChoiceCatalog.inventorSkillFeatId] : []),
      ].filter((id): id is string => !!id && !grantsById.has(id)));
      const fetchedGrants = await Promise.all([...missingIds].map(fetchFeatById));
      fetchedGrants.forEach(feat => grantsById.set(feat.id, feat));
      if (cancelled) return;
      const byTag = (items: FeatItem[], tag: string) =>
        items.filter(item => ProgressionChoiceCatalog.hasOtherTag(item, tag)).sort((a, b) => a.name.localeCompare(b.name));
      setChoiceCatalog(new ProgressionChoiceCatalog(
        orders.map(item => ({
          item, grant: grantsById.get(ProgressionChoiceCatalog.orderGrantId(item) || ''),
        })),
        [...new Map([...feats.feats, ...classFeats.feats, ...extraFeats.flatMap(result => result.feats)].map(feat => [feat.id, feat])).values()],
        classTrait,
        ['druid', ...extraTraits],
        mysteries.map(item => ({
          item, curse: grantsById.get(ProgressionChoiceCatalog.mysteryCurseId(item) || ''),
        })),
        grantsById.get(ProgressionChoiceCatalog.oracularCurseId),
        {
          patron: byTag(witchFeatures.feats, 'witch-patron'),
          bloodline: byTag(sorcererFeatures.feats, 'sorcerer-bloodline'),
          consciousMind: byTag(psychicFeatures.feats, 'psychic-conscious-mind'),
          muse: byTag(bardFeatures.feats, 'bard-muse'),
          swashbucklerStyle: byTag(swashbucklerFeatures.feats, 'swashbuckler-style'),
          instinct: byTag(barbarianFeatures.feats, 'barbarian-instinct'),
          cause: byTag(championFeatures.feats, 'champion-cause'),
          way: byTag(gunslingerFeatures.feats, 'gunslinger-way'),
          innovation: byTag(inventorFeatures.feats, 'inventor-innovation'),
          implement: byTag(thaumaturgeFeatures.feats, 'thaumaturge-implement'),
          kineticGate: byTag(kineticistFeatures.feats, 'kineticist-kinetic-gate'),
        },
        [...skillFeatResult.feats].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)),
        Object.fromEntries(grantsById),
      ));
    }).catch(() => { if (!cancelled) setChoiceCatalogError(true); });
    return () => { cancelled = true; };
  }, [needsChoiceCatalog, needsOracleCatalog, needsPatronCatalog, needsBloodlineCatalog, needsMindCatalog, needsMuseCatalog, needsSwashbucklerCatalog, needsInstinctCatalog, needsCauseCatalog, needsWayCatalog, needsInnovationCatalog, needsImplementCatalog, needsKineticGateCatalog, needsSkillFeatCatalog, choiceCatalog, choiceCatalogAttempt, selectedClass, levelData]);

  const isDruid = (selectedClass?.slug || selectedClass?.name || '').toLowerCase() === 'druid';
  const initialFeat = levelData[1]?.feats?.order_1;
  const initialOrder = isDruid ? choiceCatalog?.initialOrder(subclass, initialFeat) : undefined;
  const initialOrderSkill = useMemo(() => {
    for (const rule of ProgressionChoiceCatalog.rules(initialOrder?.item.system_json)) {
      const entry = rule as { key?: string; mode?: string; path?: string; value?: unknown };
      const match = entry.key === 'ActiveEffectLike' && entry.mode === 'upgrade' && entry.value === 1 && typeof entry.path === 'string' ? /^system\.skills\.([a-z]+)\.rank$/.exec(entry.path) : null;
      if (match && ALL_SKILLS.includes(match[1] as SkillKey)) return match[1] as SkillKey;
    }
    return undefined;
  }, [initialOrder]);
  const matchingInitialOrders = choiceCatalog?.orders.filter(order => order.grant?.id === initialFeat?.featId) || [];
  const resolvedSubclass = initialOrder?.item.name || subclass;
  const choiceResolution = useMemo(() => {
    if (!choiceCatalog) return null;
    return new ProgressionChoiceResolution(choiceCatalog, levelData, initialOrder?.item.id, (level, excludedSlot, grants) => {
      const skills = Object.fromEntries(ALL_SKILLS.map(skill => [skill, initialTrainedSkills.has(skill) ? 1 : 0])) as Record<SkillKey, ProficiencyRank>;
      if (initialOrderSkill) skills[initialOrderSkill] = Math.max(skills[initialOrderSkill], 1) as ProficiencyRank;
      for (let current = 1; current <= level; current++) {
        Object.entries(levelData[current]?.feats || {}).forEach(([slot, feat]) => {
          if (slot !== `order_explorer_${current}` && (current !== level || slot !== excludedSlot)) applyFeatSkillEffects(feat, skills, level);
        });
        grants.filter(grant => grant.level === current).forEach(grant => applyFeatSkillEffects(grant.feat, skills, level));
        (levelData[current]?.skillIncreases || []).forEach(skill => {
          if (skills[skill] < maxSkillRankForLevel(current)) skills[skill] = (skills[skill] + 1) as ProficiencyRank;
        });
        Object.assign(skills, levelData[current]?.skillRankOverrides);
      }
      return { attributes: computeAttributesAtLevel(baseAttributes, levelData, level).mods, skills };
    }, isDruid);
  }, [choiceCatalog, levelData, initialOrder, initialOrderSkill, initialTrainedSkills, baseAttributes, isDruid]);
  const orderSpellIds = useMemo(() => {
    if (!isDruid) return [];
    const descriptions = [initialOrder?.item.description || ''];
    for (const choices of choiceResolution?.choices.values() || []) {
      for (const choice of choices) {
        if (choice.kind === 'order' && choice.selection) descriptions.push(choice.selection.description || '');
      }
    }
    const ids = descriptions.flatMap(description => Array.from(
      description.matchAll(/@UUID\[Compendium\.pf2e\.spells-srd\.Item\.([A-Za-z0-9]+)\]/g),
      match => match[1],
    ));
    return Array.from(new Set(ids));
  }, [isDruid, initialOrder, choiceResolution]);

  const levelsForSave = useMemo(() => {
    if (!choiceResolution) return levelData;
    return Object.fromEntries(Object.entries(levelData).map(([key, data]) => {
      const feats = { ...data.feats };
      const legacySlot = `order_explorer_${key}`;
      if (feats[legacySlot]) {
        const sources = Object.keys(feats).filter(slot => slot !== legacySlot &&
          ProgressionChoiceCatalog.definition(feats[slot])?.kind === 'order');
        if (sources.length === 1) {
          const [source] = sources;
          const order = choiceResolution.choices.get(choiceResolution.key(Number(key), source))?.[0];
          if (order?.selection) {
            feats[source] = { ...feats[source], choices: { ...feats[source].choices, [order.path]: order.selection.id } };
            delete feats[legacySlot];
          }
        }
      }
      return [key, { ...data, feats }];
    }));
  }, [choiceResolution, levelData]);

  // Older saved selections contain only a summary; recover their rules and description from the compendium.
  useEffect(() => {
    let cancelled = false;
    const missing = Array.from(new Set(Object.values(levelData).flatMap(level => Object.values(level.feats || {})).filter(feat => !feat.system_json || feat.description === undefined).map(feat => feat.featId)));
    if (missing.length === 0) return;
    Promise.all(missing.map(async id => {
      try { return await fetchFeatById(id); } catch { return null; }
    })).then(feats => {
      if (cancelled) return;
      const byId = new Map(feats.filter((feat): feat is FeatItem => feat !== null).map(feat => [feat.id, feat]));
      if (!byId.size) return;
      setLevelData(previous => Object.fromEntries(Object.entries(previous).map(([level, data]) => [level, {
        ...data,
        feats: Object.fromEntries(Object.entries(data.feats || {}).map(([slot, feat]) => {
          const source = byId.get(feat.featId);
          return [slot, source ? {
            ...feat,
            system_json: feat.system_json || source.system_json,
            prerequisites: feat.prerequisites ?? source.prerequisites,
            description: feat.description ?? source.description,
          } : feat];
        }))
      }])));
    });
    return () => { cancelled = true; };
  }, [charId, levelData]);

  // Resolved Active Ancestry for feat filtering
  const activeAncestry = useMemo(() => {
    if (selectedAncestry?.slug) return selectedAncestry;
    const nameToMatch = selectedAncestry?.name || savedCharacters.find(c => c.id === charId)?.ancestry || '';
    if (!nameToMatch) return null;
    const clean = nameToMatch.toLowerCase().trim();
    const found = ancestries.find(a => 
      a.slug.toLowerCase() === clean || 
      a.name.toLowerCase() === clean ||
      (clean === 'humano' && a.slug === 'human') ||
      (clean === 'elfo' && a.slug === 'elf') ||
      (clean === 'anão' && a.slug === 'dwarf') ||
      (clean === 'gnomo' && a.slug === 'gnome') ||
      (clean === 'halfling' && a.slug === 'halfling') ||
      (clean === 'goblin' && a.slug === 'goblin') ||
      (clean === 'centauro' && a.slug === 'centaur') ||
      (clean === 'orc' && a.slug === 'orc')
    );
    return found || null;
  }, [selectedAncestry, ancestries, savedCharacters, charId]);

  // Active Level for calculations (in progression tab uses inspectLevel; otherwise character's official level)
  const activeLevel = sheetTab === 'progression' ? inspectLevel : currentLevel;

  const [classProficiencyFeatures, setClassProficiencyFeatures] = useState<{ level: number; item: FeatItem }[]>([]);
  useEffect(() => {
    let cancelled = false;
    setClassProficiencyFeatures([]);
    try {
      const system = JSON.parse(selectedClass?.system_json || '{}') as { items?: Record<string, { level?: number; uuid?: string }> };
      const features = Object.values(system.items || {}).flatMap(feature => {
        const id = feature.uuid?.match(/^Compendium\.pf2e\.classfeatures\.Item\.([A-Za-z0-9]+)$/)?.[1];
        return id && typeof feature.level === 'number' ? [{ id, level: feature.level }] : [];
      });
      Promise.allSettled(features.map(async feature => ({ level: feature.level, item: await fetchFeatById(feature.id) })))
        .then(results => {
          if (cancelled) return;
          setClassProficiencyFeatures(results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []));
          results.forEach(result => { if (result.status === 'rejected') console.error('Failed to load class proficiency feature:', result.reason); });
        });
    } catch (error) { console.error('Failed to parse class features:', error); }
    return () => { cancelled = true; };
  }, [selectedClass]);

  const classProficiencies = useMemo(() => {
    const isRank = (value: unknown): value is ProficiencyRank => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 4;
    const parseRanks = (json: string | undefined): Record<string, unknown> => {
      try { return JSON.parse(json || '{}') as Record<string, unknown>; } catch { return {}; }
    };
    const baseAttacks = parseRanks(selectedClass?.attacks);
    const baseDefenses = parseRanks(selectedClass?.defenses);
    const ranks: Record<'perception' | 'fortitude' | 'reflex' | 'will' | 'spellcasting' | 'simple' | 'martial' | 'advanced' | 'unarmed' | 'unarmored' | 'light' | 'medium' | 'heavy', ProficiencyRank> = {
      perception: (selectedClass?.perception ?? 1) as ProficiencyRank,
      fortitude: (selectedClass?.fortitude ?? 1) as ProficiencyRank,
      reflex: (selectedClass?.reflex ?? 1) as ProficiencyRank,
      will: (selectedClass?.will ?? 1) as ProficiencyRank,
      spellcasting: 0,
      simple: isRank(baseAttacks.simple) ? baseAttacks.simple : 0,
      martial: isRank(baseAttacks.martial) ? baseAttacks.martial : 0,
      advanced: isRank(baseAttacks.advanced) ? baseAttacks.advanced : 0,
      unarmed: isRank(baseAttacks.unarmed) ? baseAttacks.unarmed : 0,
      unarmored: isRank(baseDefenses.unarmored) ? baseDefenses.unarmored : 0,
      light: isRank(baseDefenses.light) ? baseDefenses.light : 0,
      medium: isRank(baseDefenses.medium) ? baseDefenses.medium : 0,
      heavy: isRank(baseDefenses.heavy) ? baseDefenses.heavy : 0,
    };
    for (const feature of classProficiencyFeatures) {
      if (feature.level > activeLevel) continue;
      try {
        const system = JSON.parse(feature.item.system_json || '{}') as { subfeatures?: { proficiencies?: Record<string, { rank?: number }> } };
        for (const key of ['perception', 'fortitude', 'reflex', 'will', 'spellcasting', 'simple', 'martial', 'advanced', 'unarmed', 'unarmored', 'light', 'medium', 'heavy'] as const) {
          const rank = system.subfeatures?.proficiencies?.[key]?.rank;
          if (typeof rank === 'number' && Number.isInteger(rank) && rank >= 0 && rank <= 4) ranks[key] = Math.max(ranks[key], rank) as ProficiencyRank;
        }
      } catch { /* Ignore malformed feature data. */ }
    }
    for (let lvl = 1; lvl <= activeLevel; lvl++) {
      for (const feat of Object.values(levelData[lvl]?.feats || {})) {
        try {
          const system = JSON.parse(feat.system_json || '{}') as { subfeatures?: { proficiencies?: Record<string, { rank?: number }> } };
          const rank = system.subfeatures?.proficiencies?.spellcasting?.rank;
          if (typeof rank === 'number' && Number.isInteger(rank) && rank >= 0 && rank <= 4) ranks.spellcasting = Math.max(ranks.spellcasting, rank) as ProficiencyRank;
        } catch { /* Ignore malformed feat data. */ }
      }
    }
    return ranks;
  }, [selectedClass, classProficiencyFeatures, activeLevel, levelData]);

  const isPsychicClass = (selectedClass?.slug || selectedClass?.name || '').toLowerCase() === 'psychic';
  // Psychic spell attack/DC always use the key attribute of the chosen subconscious mind.
  const psychicKeyAttribute: AttributeKey | undefined = isPsychicClass ? PSYCHIC_MIND_ATTRIBUTES[subclass.trim().toLowerCase()] : undefined;
  const effectiveSpellcasting = useMemo(() => ({
    ...spellcasting,
    ability: psychicKeyAttribute ?? spellcasting.ability,
    proficiency: Math.max(spellcasting.proficiency, classProficiencies.spellcasting) as ProficiencyRank,
  }), [spellcasting, classProficiencies.spellcasting, psychicKeyAttribute]);

  // Focus pool size from Foundry rules (e.g. Psi Cantrips and Amps +2, Clarity of Focus +1), capped at 3.
  const derivedMaxFocusPoints = useMemo(() => {
    let total = 0;
    const addFocusRules = (systemJson: string | undefined) => {
      try {
        const system = JSON.parse(systemJson || '{}') as { rules?: Array<{ key?: string; path?: string; mode?: string; value?: unknown; predicate?: unknown }> };
        for (const rule of system.rules || []) {
          if (rule.key === 'ActiveEffectLike' && rule.path === 'system.resources.focus.max' && rule.mode === 'add' && rule.predicate === undefined && typeof rule.value === 'number') total += rule.value;
        }
      } catch { /* Ignore malformed rule data. */ }
    };
    classProficiencyFeatures.filter(feature => feature.level <= activeLevel).forEach(feature => addFocusRules(feature.item.system_json));
    for (let lvl = 1; lvl <= activeLevel; lvl++) Object.values(levelData[lvl]?.feats || {}).forEach(feat => addFocusRules(feat.system_json));
    return Math.max(0, Math.min(3, total));
  }, [classProficiencyFeatures, levelData, activeLevel]);
  const effectiveSession = useMemo(() => {
    if (derivedMaxFocusPoints === 0) return session;
    return { ...session, maxFocusPoints: derivedMaxFocusPoints, focusPoints: Math.min(session.focusPoints, derivedMaxFocusPoints) };
  }, [session, derivedMaxFocusPoints]);

  const initialSkillBudget = useMemo(
    () => {
      const base = computeInitialSkillBudget(selectedBackground, selectedClass, baseAttributes.int || 0);
      if (!initialOrderSkill) return base;
      return base.autoTrained.includes(initialOrderSkill)
        ? { ...base, freeBudget: base.freeBudget + 1 }
        : { ...base, autoTrained: [...base.autoTrained, initialOrderSkill] };
    },
    [selectedBackground, selectedClass, baseAttributes.int, initialOrderSkill]
  );

  // Attribute Boosts calculation per level up to activeLevel (with PF2e partial boosts >= +4)
  const { mods: currentAttributes, partial: partialAttributes } = useMemo(
    () => computeAttributesAtLevel(baseAttributes, levelData, activeLevel),
    [baseAttributes, activeLevel, levelData]
  );

  // Check if character has Toughness or Diehard feats (both recalculate and award bonus HP)
  const hpBonusInfo = useMemo(() => {
    let toughnessCount = 0;
    let diehardCount = 0;

    for (let l = 1; l <= activeLevel; l++) {
      const feats = levelData[l]?.feats || {};
      for (const f of Object.values(feats)) {
        const name = (f.featName || '').toLowerCase();
        if (name.includes('toughness') || name.includes('robustez')) {
          toughnessCount++;
        }
        if (name.includes('diehard') || name.includes('die hard') || name.includes('duro de matar')) {
          diehardCount++;
        }
      }
    }

    const hasToughness = toughnessCount > 0;
    const hasDiehard = diehardCount > 0;
    // Toughness awards +1 HP per level; Diehard only raises the dying threshold
    const bonusPerLevel = hasToughness ? 1 : 0;

    return {
      hasToughness,
      hasDiehard,
      bonusPerLevel
    };
  }, [activeLevel, levelData]);

  // Hit Points calculation per level
  const hpStats = useMemo(() => {
    const ancestryHp = selectedAncestry?.hp || 8;
    const baseClassHp = selectedClass?.hp || 10;
    const averageClassHp = Math.ceil((baseClassHp + 1) / 2);
    const conMod = currentAttributes.con || 0;

    const getLevelClassHp = (lvl: number): number => {
      if (lvl <= 1 || hpMode === 'full') return baseClassHp;
      if (hpMode === 'average') return averageClassHp;
      const rolled = levelData[lvl]?.hpRoll;
      return typeof rolled === 'number' && rolled >= 1 ? Math.min(baseClassHp, rolled) : averageClassHp;
    };

    let totalHp = ancestryHp;
    let activeClassHp = baseClassHp;
    for (let l = 1; l <= activeLevel; l++) {
      const lClassHp = getLevelClassHp(l);
      if (l === activeLevel) activeClassHp = lClassHp;
      totalHp += Math.max(1, lClassHp + conMod) + hpBonusInfo.bonusPerLevel;
    }

    const perLevelHp = Math.max(1, activeClassHp + conMod) + hpBonusInfo.bonusPerLevel;

    return {
      ancestryHp,
      baseClassHp,
      averageClassHp,
      classHp: activeClassHp,
      conMod,
      perLevelHp,
      totalHp
    };
  }, [selectedAncestry, selectedClass, currentAttributes.con, activeLevel, hpBonusInfo, hpMode, levelData]);

  // Skill ranks calculated up to activeLevel
  const skillRanks = useMemo(() => {
    const ranks: Record<SkillKey, ProficiencyRank> = {
      acrobatics: 0,
      arcana: 0,
      athletics: 0,
      crafting: 0,
      deception: 0,
      diplomacy: 0,
      intimidation: 0,
      medicine: 0,
      nature: 0,
      occultism: 0,
      performance: 0,
      religion: 0,
      society: 0,
      stealth: 0,
      survival: 0,
      thievery: 0
    };

    // Apply Level 1 Initial Trained Skills
    initialTrainedSkills.forEach(s => {
      ranks[s] = 1;
    });
    if (initialOrderSkill) ranks[initialOrderSkill] = 1;

    // Apply selected effects and increases in level order.
    for (let l = 1; l <= activeLevel; l++) {
      Object.entries(levelData[l]?.feats || {}).forEach(([slot, feat]) => {
        if (slot !== `order_explorer_${l}`) applyFeatSkillEffects(feat, ranks, activeLevel);
      });
      choiceResolution?.grants.filter(grant => grant.level === l).forEach(grant => applyFeatSkillEffects(grant.feat, ranks, activeLevel));
      const incs = levelData[l]?.skillIncreases || [];
      const levelCap = maxSkillRankForLevel(l);
      incs.forEach(s => {
        if (ranks[s] < levelCap) {
          ranks[s] = (ranks[s] + 1) as ProficiencyRank;
        }
      });
      Object.entries(levelData[l]?.skillRankOverrides || {}).forEach(([skill, rank]) => {
        if (rank !== undefined) ranks[skill as SkillKey] = rank;
      });
    }

    return ranks;
  }, [initialTrainedSkills, initialOrderSkill, activeLevel, levelData, choiceResolution]);

  // Combat Stats at activeLevel
  const combatStats = useMemo(() => {
    const dexMod = currentAttributes.dex || 0;
    const wisMod = currentAttributes.wis || 0;
    const conMod = currentAttributes.con || 0;

    const armorClass = calculateArmorClass(dexMod, activeLevel, classProficiencies, inventory.items);
    const ac = armorClass.value;

    // Perception: Class perception rank (default trained = 2 + Level) + Wis
    const percRank = classProficiencies.perception;
    const percBonus = wisMod + getProficiencyBonus(percRank as ProficiencyRank, activeLevel);

    // Saves
    const fortRank = classProficiencies.fortitude;
    const fortBonus = conMod + getProficiencyBonus(fortRank, activeLevel);

    const refRank = classProficiencies.reflex;
    const refBonus = dexMod + getProficiencyBonus(refRank, activeLevel);

    const willRank = classProficiencies.will;
    const willBonus = wisMod + getProficiencyBonus(willRank, activeLevel);

    const speed = selectedAncestry?.speed || 25;

    return {
      ac,
      armorClass,
      perception: percBonus,
      fortitude: fortBonus,
      reflex: refBonus,
      will: willBonus,
      speed
    };
  }, [currentAttributes, activeLevel, selectedClass, selectedAncestry, inventory.items, classProficiencies]);

  const equippedShield = useMemo(() => {
    const entry = inventory.items.find(
      (item) => item.equipped && item.item.item_type === 'shield'
    );
    if (!entry) return null;
    let acBonus = 2;
    try {
      const sys = JSON.parse(entry.item.system_json || '{}') as { acBonus?: number };
      if (typeof sys.acBonus === 'number' && sys.acBonus > 0) acBonus = sys.acBonus;
    } catch { /* default +2 */ }
    return { name: entry.item.name, acBonus };
  }, [inventory.items]);

  const conditionPenalties = useMemo(
    () => computeConditionPenalties(session, activeLevel, equippedShield?.acBonus ?? 0),
    [session, activeLevel, equippedShield]
  );

  const effectiveMaxHp = Math.max(1, hpStats.totalHp - conditionPenalties.maxHpReduction);
  const effectiveCombatStats = useMemo(() => ({
    ac: combatStats.ac + conditionPenalties.ac,
    perception: combatStats.perception + conditionPenalties.perception,
    fortitude: combatStats.fortitude + conditionPenalties.fortitude,
    reflex: combatStats.reflex + conditionPenalties.reflex,
    will: combatStats.will + conditionPenalties.will,
  }), [combatStats, conditionPenalties]);

  // Group all feat slots across all 20 levels into 4 unified categories
  const allSlotsGrouped = useMemo(() => {
    const groups: {
      archetype: { level: number; slot: LevelSlotDefinition; feat?: FeatSelectionRecord }[];
      class: { level: number; slot: LevelSlotDefinition; feat?: FeatSelectionRecord }[];
      ancestry: { level: number; slot: LevelSlotDefinition; feat?: FeatSelectionRecord }[];
      general: { level: number; slot: LevelSlotDefinition; feat?: FeatSelectionRecord }[];
      skill: { level: number; slot: LevelSlotDefinition; feat?: FeatSelectionRecord }[];
    } = {
      archetype: [],
      class: [],
      ancestry: [],
      general: [],
      skill: []
    };

    const className = selectedClass?.name || '';
    const bonusGeneral = hasVersatileHumanGeneralFeat(selectedHeritage);
    for (let lvl = 1; lvl <= 20; lvl++) {
      const slots = getFeatSlotsForLevel(t, lvl, className, effectiveFreeArchetype, selectedClass?.system_json, levelData[lvl]?.feats, bonusGeneral);
      slots.forEach(slot => {
        const feat = levelData[lvl]?.feats?.[slot.id];
        if (slot.category in groups) {
          groups[slot.category].push({ level: lvl, slot, feat });
        }
      });
    }

    for (const grant of choiceResolution?.grants || []) {
      if (!groups.class.some(entry => entry.feat?.featId === grant.feat.featId)) {
        groups.class.push({
          level: grant.level,
          slot: { id: `grant:${grant.slot}`, title: t('sheet.choiceGrants', { feat: grant.feat.featName }), category: 'class', maxLevel: grant.level },
          feat: grant.feat,
        });
      }
    }
    groups.class.sort((left, right) => left.level - right.level);
    return groups;
  }, [selectedClass, selectedHeritage, levelData, effectiveFreeArchetype, choiceResolution, t]);

  const pendingChoicesCount = useMemo(() => {
    let missing = 0;
    const className = selectedClass?.name || '';
    const bonusGeneral = hasVersatileHumanGeneralFeat(selectedHeritage);
    for (let lvl = 1; lvl <= currentLevel; lvl++) {
      const slots = getFeatSlotsForLevel(t, lvl, className, effectiveFreeArchetype, selectedClass?.system_json, levelData[lvl]?.feats, bonusGeneral);
      slots.forEach(slot => {
        const feat = levelData[lvl]?.feats?.[slot.id];
        if (!feat) { missing++; return; }
        const choices = choiceResolution?.choices.get(choiceResolution.key(lvl, slot.id));
        if (choices?.some(choice => !choice.selection) || (!choices && ProgressionChoiceCatalog.definition(feat))) missing++;
      });
      if ([5, 10, 15, 20].includes(lvl) && (levelData[lvl]?.attributeBoosts?.length || 0) < 4) missing++;
      if ([3, 5, 7, 9, 11, 13, 15, 17, 19].includes(lvl) && !(levelData[lvl]?.skillIncreases?.length)) missing++;
    }
    return missing;
  }, [selectedClass, selectedHeritage, currentLevel, levelData, effectiveFreeArchetype, choiceResolution, t]);

  // Handle toggling attribute boost at 5, 10, 15, 20
  const toggleAttributeBoost = (level: number, attr: AttributeKey) => {
    setLevelData(prev => {
      const current = prev[level]?.attributeBoosts || [];
      let updated: AttributeKey[];
      if (current.includes(attr)) {
        updated = current.filter(a => a !== attr);
      } else {
        if (current.length >= 4) return prev;
        updated = [...current, attr];
      }
      return {
        ...prev,
        [level]: {
          ...prev[level],
          attributeBoosts: updated
        }
      };
    });
  };

  const setSkillRank = (level: number, skill: SkillKey, rank: ProficiencyRank) => {
    setLevelData(previous => ({ ...previous, [level]: { ...previous[level], skillRankOverrides: { ...previous[level]?.skillRankOverrides, [skill]: rank } } }));
  };

  // Handle setting skill increase at a level
  const setLevelSkillIncrease = (level: number, skill: SkillKey) => {
    setLevelData(prev => {
      return {
        ...prev,
        [level]: {
          ...prev[level],
          skillIncreases: [skill]
        }
      };
    });
  };

  // Handle removing a skill increase
  const removeLevelSkillIncrease = (level: number) => {
    setLevelData(prev => ({
      ...prev,
      [level]: {
        ...prev[level],
        skillIncreases: []
      }
    }));
  };

  // Handle binding feat to slot
  const handleSelectFeatForSlot = (feat: FeatItem) => {
    if (!activeSlotModal) return;
    const { slotId, level } = activeSlotModal;

    setLevelData(prev => {
      const feats = { ...prev[level].feats };
      const previous = feats[slotId];
      if (previous?.featId === feat.id) return prev;
      if (previous && ProgressionChoiceCatalog.definition(previous)?.kind === 'order') delete feats[`order_explorer_${level}`];
      feats[slotId] = ProgressionChoiceCatalog.selection(feat);
      return { ...prev, [level]: { ...prev[level], feats } };
    });

    setActiveSlotModal(null);
  };

  const setProgressionChoice = (level: number, slot: string, path: string, itemId: string) => {
    setLevelData(previous => {
      const feats = { ...previous[level].feats };
      const feat = feats[slot];
      if (!feat) return previous;
      const choices = Object.fromEntries(Object.entries(feat.choices || {}).filter(([key]) => !key.startsWith(path + '/')));
      choices[path] = itemId;
      feats[slot] = { ...feat, choices };
      if (ProgressionChoiceCatalog.definition(feat)?.kind === 'order') delete feats[`order_explorer_${level}`];
      return { ...previous, [level]: { ...previous[level], feats } };
    });
  };

  const setFeatChoiceValue = (level: number, slot: string, key: string, value: string) => {
    setLevelData(previous => {
      const feats = { ...previous[level].feats };
      const feat = feats[slot];
      if (!feat) return previous;
      const choices = { ...feat.choices };
      if (value) choices[key] = value;
      else delete choices[key];
      feats[slot] = { ...feat, choices };
      return { ...previous, [level]: { ...previous[level], feats } };
    });
  };

  const setSkillReplacementChoice = (level: number, slot: string, originalSkill: SkillKey, replacementSkill: string) => {
    setFeatChoiceValue(level, slot, `skillReplacement:${originalSkill}`, replacementSkill);
  };

  const skillsBeforeSlot = (targetLevel: number, excludedSlot: string): Record<SkillKey, ProficiencyRank> => {
    const ranks = Object.fromEntries(ALL_SKILLS.map(skill => [skill, initialTrainedSkills.has(skill) ? 1 : 0])) as Record<SkillKey, ProficiencyRank>;
    if (initialOrderSkill) ranks[initialOrderSkill] = Math.max(ranks[initialOrderSkill], 1) as ProficiencyRank;
    for (let current = 1; current <= targetLevel; current++) {
      Object.entries(levelData[current]?.feats || {}).forEach(([slot, feat]) => {
        if (slot !== `order_explorer_${current}` && (current !== targetLevel || slot !== excludedSlot)) applyFeatSkillEffects(feat, ranks);
      });
      choiceResolution?.grants
        .filter(grant => grant.level === current && !(current === targetLevel && (grant.slot === excludedSlot || grant.slot.startsWith(`${excludedSlot}:`))))
        .forEach(grant => applyFeatSkillEffects(grant.feat, ranks));
      (levelData[current]?.skillIncreases || []).forEach(skill => {
        if (ranks[skill] < maxSkillRankForLevel(current)) ranks[skill] = (ranks[skill] + 1) as ProficiencyRank;
      });
      Object.assign(ranks, levelData[current]?.skillRankOverrides);
    }
    return ranks;
  };

  const orderContextAt = (level: number, slot?: string): Pick<RuleContext, 'orderNames' | 'incompleteOrders'> => ({
    orderNames: choiceCatalog?.orderNames(choiceResolution?.ordersAt(level, slot) || new Set()),
    incompleteOrders: (isDruid && !initialOrder) || choiceResolution?.hasPendingDedication(level, slot),
  });

  const renderProgressionChoices = (level: number, slot: string, feat: FeatSelectionRecord) => {
    const definition = ProgressionChoiceCatalog.definition(feat);
    const choices = choiceResolution?.choices.get(choiceResolution.key(level, slot));
    const ruleContext = orderContextAt(level, slot);
    const unmetOrders = ruleContext.orderNames ? evaluatePrerequisites(feat.prerequisites || '[]', {
      ...ruleContext,
      attributes: baseAttributes,
      skills: skillRanks,
      feats: choiceResolution?.featsAt(level, slot).map(source => source.feat) || [],
    }).filter(result => result.status === 'unmet' && (definition || /\border\b/i.test(result.text))) : [];
    const isFighterOrMonk = feat.featId === ProgressionChoiceCatalog.fighterDedicationId || feat.featName === 'Fighter Dedication'
      || feat.featId === ProgressionChoiceCatalog.monkDedicationId || feat.featName === 'Monk Dedication';
    const isRogue = feat.featId === ProgressionChoiceCatalog.rogueDedicationId || feat.featName === 'Rogue Dedication';
    const isSwashbuckler = feat.featId === ProgressionChoiceCatalog.swashbucklerDedicationId || feat.featName === 'Swashbuckler Dedication';
    const isThaumaturge = feat.featId === ProgressionChoiceCatalog.thaumaturgeDedicationId || feat.featName === 'Thaumaturge Dedication';
    const isAldoriDuelist = feat.featId === ProgressionChoiceCatalog.aldoriDuelistDedicationId || feat.featName === 'Aldori Duelist Dedication';
    const allowsReplacementSkill = [
      ProgressionChoiceCatalog.oracleDedicationId,
      ProgressionChoiceCatalog.druidDedicationId,
      ProgressionChoiceCatalog.witchDedicationId,
      ProgressionChoiceCatalog.sorcererDedicationId,
      ProgressionChoiceCatalog.psychicDedicationId,
      ProgressionChoiceCatalog.bardDedicationId,
      ProgressionChoiceCatalog.wizardDedicationId,
      ProgressionChoiceCatalog.clericDedicationId,
      ProgressionChoiceCatalog.barbarianDedicationId,
      ProgressionChoiceCatalog.championDedicationId,
      ProgressionChoiceCatalog.rangerDedicationId,
      ProgressionChoiceCatalog.kineticistDedicationId,
      ProgressionChoiceCatalog.guardianDedicationId,
      ProgressionChoiceCatalog.alchemistDedicationId,
    ].includes(feat.featId) || feat.featName === 'Gunslinger Dedication';
    const priorSkills = (allowsReplacementSkill || isFighterOrMonk || isRogue || isSwashbuckler || isThaumaturge || isAldoriDuelist) ? skillsBeforeSlot(level, slot) : null;
    const directOverlapSkills = priorSkills
      ? extractFeatSkillGrants(feat).map(entry => entry.skill).filter((skill, idx, arr) => arr.indexOf(skill) === idx && priorSkills[skill] >= 1)
      : [];
    if (!definition && !unmetOrders.length && !directOverlapSkills.length && !isFighterOrMonk && !isAldoriDuelist) return null;
    const choiceLabelKey = (kind: string) => {
      switch (kind) {
        case 'membership': return 'creator.druidicOrder';
        case 'mystery': return 'sheet.oracleMystery';
        case 'patron': return 'sheet.witchPatron';
        case 'bloodline': return 'sheet.sorcererBloodline';
        case 'consciousMind': return 'sheet.psychicConsciousMind';
        case 'muse': return 'sheet.bardMuse';
        case 'swashbucklerStyle': return 'sheet.swashbucklerStyle';
        case 'skillFeat': return 'sheet.rogueSkillFeat';
        case 'instinct': return 'sheet.barbarianInstinct';
        case 'cause': return 'sheet.championCause';
        case 'way': return 'sheet.gunslingerWay';
        case 'innovation': return 'sheet.inventorInnovation';
        case 'implement': return 'sheet.thaumaturgeImplement';
        case 'kineticGate': return 'sheet.kineticistElement';
        case 'order': return 'sheet.chooseExploredOrder';
        default: return 'sheet.chooseGrantedFeat';
      }
    };
    const renderFixedPairSkillSelect = (candidateSkills: SkillKey[]) => {
      if (!priorSkills) return null;
      const chosen = feat.choices?.skillChoice || '';
      const available = candidateSkills.filter(s => priorSkills[s] === 0);
      const options = available.length > 0 ? available : ALL_SKILLS.filter(s => priorSkills[s] === 0 || s === chosen);
      return (
        <label className="block text-text-secondary">
          {t(available.length > 0 ? 'sheet.chooseTrainedSkillFrom' : 'sheet.alreadyTrainedBothSkills', {
            skills: candidateSkills.map(s => skillName(t, s)).join(' / '),
          })}
          <select
            className="block w-full bg-control rounded-lg p-2 text-white mt-1"
            value={chosen}
            onChange={event => setFeatChoiceValue(level, slot, 'skillChoice', event.target.value)}
          >
            <option value="">{t('sheet.choicePlaceholder')}</option>
            {options.map(s => <option key={s} value={s}>{skillName(t, s)}</option>)}
          </select>
        </label>
      );
    };
    const renderOverlapSkillSelects = (skills: SkillKey[]) => skills.map(overlapSkill => {
      const chosen = feat.choices?.[`skillReplacement:${overlapSkill}`] || '';
      return (
        <label key={overlapSkill} className="block text-text-secondary">
          {t('sheet.alreadyTrainedSkill', { skill: skillName(t, overlapSkill) })}
          <select
            className="block w-full bg-control rounded-lg p-2 text-white mt-1"
            value={chosen}
            onChange={event => setSkillReplacementChoice(level, slot, overlapSkill, event.target.value)}
          >
            <option value="">{t('sheet.choicePlaceholder')}</option>
            {ALL_SKILLS.filter(s => (priorSkills?.[s] ?? 0) === 0 || s === chosen).map(s => (
              <option key={s} value={s}>{skillName(t, s)}</option>
            ))}
          </select>
        </label>
      );
    });
    return (
      <div className="space-y-2 text-xs">
        {unmetOrders.map(result => <p key={result.text} className="text-status-warn">{t('picker.unmet', { list: result.text })}</p>)}
        {definition && !choices && (choiceCatalogError ? (
          <button type="button" className="text-status-warn underline" onClick={() => setChoiceCatalogAttempt(attempt => attempt + 1)}>
            {t('sheet.choiceLoadError')}
          </button>
        ) : <p className="text-text-secondary">{t('sheet.choiceLoading')}</p>)}
        {choices?.some(choice => choice.kind === 'order') && isDruid && !initialOrder && choiceCatalog && (
          <label className="block text-text-secondary">
            {t('sheet.originalOrder')}
            <select className="block w-full bg-control rounded-lg p-2 text-white" value="" onChange={event => setSubclass(event.target.value)}>
              <option value="" disabled>{t('creator.selectDruidicOrder')}</option>
              {(matchingInitialOrders.length ? matchingInitialOrders : choiceCatalog.orders).map(({ item }) =>
                <option key={item.id} value={item.name}>{item.name}</option>
              )}
            </select>
          </label>
        )}
        {!definition && isFighterOrMonk && (
          <div className="space-y-1.5 rounded-lg bg-surface/70 border border-border-subtle p-2.5">
            {renderFixedPairSkillSelect(['acrobatics', 'athletics'])}
          </div>
        )}
        {!definition && isAldoriDuelist && priorSkills && (
          <div className="space-y-1.5 rounded-lg bg-surface/70 border border-border-subtle p-2.5">
            <label className="block text-text-secondary">
              {t('sheet.chooseTrainedOrExpertSkillFrom', { skills: `${skillName(t, 'acrobatics')} / ${skillName(t, 'athletics')}` })}
              <select
                className="block w-full bg-control rounded-lg p-2 text-white mt-1"
                value={feat.choices?.skillChoice || ''}
                onChange={event => setFeatChoiceValue(level, slot, 'skillChoice', event.target.value)}
              >
                <option value="">{t('sheet.choicePlaceholder')}</option>
                {(['acrobatics', 'athletics'] as const).map(s => (
                  <option key={s} value={s}>
                    {skillName(t, s)} ({proficiencyName(t, priorSkills[s] >= 1 ? 2 : 1)})
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {!definition && directOverlapSkills.length > 0 && (
          <div className="space-y-1.5 rounded-lg bg-surface/70 border border-border-subtle p-2.5">
            {renderOverlapSkillSelects(directOverlapSkills)}
          </div>
        )}
        {choices?.map(choice => {
          const grantedOverlapSkills = priorSkills
            ? [
                ...directOverlapSkills,
                ...(choice.grant ? extractFeatSkillGrants(ProgressionChoiceCatalog.selection(choice.grant)).map(entry => entry.skill) : []),
              ].filter((skill, idx, arr) => arr.indexOf(skill) === idx && priorSkills[skill] >= 1)
            : [];
          return (
          <div key={choice.path} className="space-y-1.5">
            <label className="block text-text-secondary">
              {t(choiceLabelKey(choice.kind))}
              <select
                className="block w-full bg-control rounded-lg p-2 text-white mt-1"
                value={choice.selection?.id || ''}
                disabled={!choice.options.length}
                onChange={event => setProgressionChoice(level, slot, choice.path, event.target.value)}
              >
                <option value="" disabled>{t(choice.options.length ? 'sheet.choicePlaceholder' : 'sheet.noEligibleChoices')}</option>
                {choice.options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            </label>
            {choice.kind === 'order' && choiceResolution?.hasPendingDedication(level, slot) &&
              <p className="text-status-warn">{t('sheet.confirmDedicationOrder')}</p>}
            {choice.grant && <p className="text-accent-text">{t('sheet.choiceGrants', { feat: choice.grant.name })}</p>}
            {choice.kind === 'mystery' && choice.selection && (
              <div className="space-y-1.5 rounded-lg bg-surface/70 border border-border-subtle p-2.5">
                <p className="text-text-secondary">
                  <strong className="text-text-primary">{t('sheet.oracleSpellcastingLabel')}:</strong>{' '}
                  {t('sheet.oracleSpellcastingSummary', {
                    attr: attributeShort(t, 'cha'),
                    dc: 10 + (currentAttributes.cha || 0) + getProficiencyBonus(Math.max(1, classProficiencies.spellcasting) as ProficiencyRank, activeLevel),
                    attack: signed((currentAttributes.cha || 0) + getProficiencyBonus(Math.max(1, classProficiencies.spellcasting) as ProficiencyRank, activeLevel)),
                  })}
                </p>
                {renderOverlapSkillSelects(grantedOverlapSkills)}
                {choice.extraGrants?.map(extra => (
                  <details key={extra.id} className="pt-1">
                    <summary className="cursor-pointer text-accent-text font-semibold">{extra.name}</summary>
                    <div
                      className="pf-prose text-xs text-text-secondary mt-1.5"
                      dangerouslySetInnerHTML={{ __html: cleanDescriptionHtml(extra.description, { actorLevel: activeLevel }) }}
                    />
                  </details>
                ))}
              </div>
            )}
            {choice.kind === 'swashbucklerStyle' && choice.selection && (() => {
              const styleSkillMap: Record<string, SkillKey> = {
                wit: 'diplomacy', battledancer: 'performance', gymnast: 'athletics',
                fencer: 'deception', braggart: 'intimidation', rascal: 'thievery',
              };
              const styleSkill = styleSkillMap[choice.selection.slug];
              const candidates: SkillKey[] = styleSkill && styleSkill !== 'acrobatics' ? ['acrobatics', styleSkill] : ['acrobatics'];
              return (
                <div className="space-y-1.5 rounded-lg bg-surface/70 border border-border-subtle p-2.5">
                  {renderFixedPairSkillSelect(candidates)}
                  {choice.extraGrants?.map(extra => (
                    <details key={extra.id} className="pt-1">
                      <summary className="cursor-pointer text-accent-text font-semibold">{extra.name}</summary>
                      <div
                        className="pf-prose text-xs text-text-secondary mt-1.5"
                        dangerouslySetInnerHTML={{ __html: cleanDescriptionHtml(extra.description, { actorLevel: activeLevel }) }}
                      />
                    </details>
                  ))}
                </div>
              );
            })()}
            {isRogue && priorSkills && (
              <div className="space-y-1.5 rounded-lg bg-surface/70 border border-border-subtle p-2.5">
                {renderFixedPairSkillSelect(['stealth', 'thievery'])}
                <label className="block text-text-secondary">
                  {t('sheet.rogueExtraSkill')}
                  <select
                    className="block w-full bg-control rounded-lg p-2 text-white mt-1"
                    value={feat.choices?.extraSkillChoice || ''}
                    onChange={event => setFeatChoiceValue(level, slot, 'extraSkillChoice', event.target.value)}
                  >
                    <option value="">{t('sheet.choicePlaceholder')}</option>
                    {ALL_SKILLS.filter(s => (priorSkills[s] === 0 && s !== feat.choices?.skillChoice) || s === feat.choices?.extraSkillChoice).map(s => (
                      <option key={s} value={s}>{skillName(t, s)}</option>
                    ))}
                  </select>
                </label>
                {choice.extraGrants?.map(extra => (
                  <details key={extra.id} className="pt-1">
                    <summary className="cursor-pointer text-accent-text font-semibold">{extra.name}</summary>
                    <div
                      className="pf-prose text-xs text-text-secondary mt-1.5"
                      dangerouslySetInnerHTML={{ __html: cleanDescriptionHtml(extra.description, { actorLevel: activeLevel }) }}
                    />
                  </details>
                ))}
              </div>
            )}
            {choice.kind === 'implement' && choice.selection && (
              <div className="space-y-1.5 rounded-lg bg-surface/70 border border-border-subtle p-2.5">
                {renderFixedPairSkillSelect(['arcana', 'nature', 'occultism', 'religion'])}
              </div>
            )}
            {choice.kind !== 'mystery' && choice.kind !== 'swashbucklerStyle' && choice.kind !== 'implement' && !isRogue && grantedOverlapSkills.length > 0 && (
              <div className="space-y-1.5 rounded-lg bg-surface/70 border border-border-subtle p-2.5">
                {renderOverlapSkillSelects(grantedOverlapSkills)}
              </div>
            )}
            {choice.unverified && <p className="text-status-warn">{t('sheet.choiceCheckPrerequisites')}</p>}
          </div>
          );
        })}
      </div>
    );
  };

  // Remove feat from slot
  const handleRemoveFeatFromSlot = (level: number, slotId: string) => {
    setLevelData(prev => {
      const updatedFeats = { ...prev[level].feats };
      if (updatedFeats[slotId] && ProgressionChoiceCatalog.definition(updatedFeats[slotId])?.kind === 'order') {
        delete updatedFeats[`order_explorer_${level}`];
      }
      delete updatedFeats[slotId];
      return {
        ...prev,
        [level]: {
          ...prev[level],
          feats: updatedFeats
        }
      };
    });
  };

  // Toggle Level 1 Initial Trained Skill
  const toggleInitialTrainedSkill = (s: SkillKey) => {
    setInitialTrainedSkills(prev => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  };

  const addLoreSkill = () => {
    const trimmed = newLoreName.trim();
    if (!trimmed) return;
    const exists = loreSkills.some(l => l.name.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      setNewLoreName('');
      return;
    }
    setLoreSkills(prev => [
      ...prev,
      { id: `lore_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, name: trimmed, rank: 1 }
    ]);
    setNewLoreName('');
  };

  const updateLoreRank = (id: string, rank: ProficiencyRank) => {
    setLoreSkills(prev => prev.map(l => (l.id === id ? { ...l, rank } : l)));
  };

  const removeLoreSkill = (id: string) => {
    setLoreSkills(prev => prev.filter(l => l.id !== id));
  };

  const rollHpForLevel = (lvl: number) => {
    const rolled = Math.floor(Math.random() * hpStats.baseClassHp) + 1;
    setLevelData(prev => ({
      ...prev,
      [lvl]: { ...prev[lvl], hpRoll: rolled }
    }));
  };

  const ancestryVision: VisionType = useMemo(() => {
    let base: VisionType = 'normal';
    try {
      const sys = JSON.parse(selectedAncestry?.system_json || '{}') as { vision?: string };
      if (sys.vision === 'low-light-vision' || sys.vision === 'darkvision' || sys.vision === 'greater-darkvision') {
        base = sys.vision;
      }
    } catch { /* ignore */ }
    return resolveVisionWithHeritage(base, selectedHeritage);
  }, [selectedAncestry, selectedHeritage]);
  const effectiveVision: VisionType = visionOverride || ancestryVision;

  const snapshot = (level: number = currentLevel) => JSON.stringify({
    charId, charName, level, portrait, companions, visionOverride, visionRange, senses, languages, annotations, skillAnnotations, appearance, xp, selectedAncestry, selectedHeritage, selectedBackground, selectedClass, subclass, psychicConsciousMind, baseAttributes,
    initialTrainedSkills: [...initialTrainedSkills].sort(), loreSkills, spellcasting, freeArchetype, inventory, strikes, session,
    levelData: Object.fromEntries(Object.entries(levelData).map(([key, data]) => [key, {
      ...data, feats: Object.fromEntries(Object.entries(data.feats || {}).map(([slot, feat]) => {
        const { system_json, prerequisites, ...selection } = feat;
        return [slot, selection];
      }))
    }]))
  });
  const currentSnapshot = snapshot();
  const isDirty = !loading && savedSnapshot.current !== null && savedSnapshot.current !== currentSnapshot;
  useLayoutEffect(() => {
    if (loading) return;
    if (needsBaseline.current) { savedSnapshot.current = currentSnapshot; needsBaseline.current = false; }
    onGuardChange?.({ dirty: savedSnapshot.current !== currentSnapshot, save: () => handleSaveProgress() });
  });
  useEffect(() => () => onGuardChange?.(null), [onGuardChange]);

  // Save Progress to SQLite
  const handleSaveProgress = async (overrideLvl?: number) => {
    setSaving(true);
    setSaveMsg(null);
    const targetLevel = overrideLvl || currentLevel;
    const savedState = snapshot(targetLevel);
    try {
      const payload = {
        id: charId,
        name: charName,
        level: targetLevel,
        ancestry: selectedAncestry?.name || '',
        heritage: selectedHeritage?.name || '',
        background: selectedBackground?.name || '',
        class: selectedClass?.name || '',
        subclass: resolvedSubclass,
        data: {
          charState: {
            ...originalCharState.current,
            name: charName,
            level: targetLevel,
            ancestry: selectedAncestry,
            heritage: selectedHeritage,
            background: selectedBackground,
            selectedClass: selectedClass,
            psychicConsciousMind
          },
          baseAttributes,
          calculatedAttributes: Object.fromEntries(
            ALL_ATTRIBUTES.map(attr => [attr, { mod: currentAttributes[attr], score: 10 + currentAttributes[attr] * 2 }])
          ),
          freeArchetype,
          portrait,
          companions,
          visionOverride,
          visionRange,
          senses,
          annotations,
          skillAnnotations,
          languages,
          appearance,
          xp,
          inventory,
          strikes,
          session,
          progressionLevels: levelsForSave,
          initialTrainedSkills: Array.from(initialTrainedSkills),
          loreSkills,
          spellcasting,
          combatStats,
          hpStats
        }
      };

      const res = await saveCharacter(payload);
      if (res.success) {
        savedSnapshot.current = savedState;
        setSaveMsg(t('sheet.savedOk'));
        const updated = await fetchCharacters();
        setSavedCharacters(updated);
        onCharactersChanged?.();
        setTimeout(() => setSaveMsg(null), 4000);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Erro ao salvar progressão:', err);
      const detail = err instanceof Error && err.message ? `\n(${err.message})` : '';
      setSaveErrorMsg(`${t('sheet.saveError')}${detail}`);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const pendingLevelSave = useRef<string | null>(null);
  useEffect(() => {
    if (!pendingLevelSave.current || loading) return;
    const msg = pendingLevelSave.current;
    pendingLevelSave.current = null;
    void handleSaveProgress().then((ok) => {
      if (ok) setSaveMsg(msg);
    });
  }, [currentLevel, levelData, loading]);

  // Passar de Nível (+1 Nível Oficial)
  const handleLevelUp = async () => {
    if (currentLevel >= 20) return;
    const nextLvl = currentLevel + 1;
    setSpellcasting(previous => ({ ...previous, slotsMax: advanceSpellSlots(previous.slotsMax, currentLevel, nextLvl, selectedClass?.slug || selectedClass?.name || '') }));
    pendingLevelSave.current = t('sheet.levelUpMsg', { name: charName, level: nextLvl });
    setCurrentLevel(nextLvl);
    setInspectLevel(nextLvl);
  };

  // Descer Nível (-1 Nível Oficial): remove escolhas do nível desfeito
  const handleLevelDown = async () => {
    if (currentLevel <= 1) return;
    const removedLevel = currentLevel;
    const prevLvl = currentLevel - 1;
    setSpellcasting(previous => ({ ...previous, slotsMax: advanceSpellSlots(previous.slotsMax, currentLevel, prevLvl, selectedClass?.slug || selectedClass?.name || '') }));
    pendingLevelSave.current = t('sheet.levelDownMsg', { name: charName, level: prevLvl });
    setLevelData(prev => ({
      ...prev,
      [removedLevel]: {
        level: removedLevel,
        attributeBoosts: [],
        skillIncreases: [],
        feats: {}
      }
    }));
    setCurrentLevel(prevLvl);
    setInspectLevel(prevLvl);
  };

  // Set Official Level to a target level
  const handleSetOfficialLevel = async (targetLvl: number) => {
    setSpellcasting(previous => ({ ...previous, slotsMax: advanceSpellSlots(previous.slotsMax, currentLevel, targetLvl, selectedClass?.slug || selectedClass?.name || '') }));
    pendingLevelSave.current = t('sheet.officialLevelMsg', { name: charName, level: targetLvl });
    setCurrentLevel(targetLvl);
    setInspectLevel(targetLvl);
  };

  // Render Grouped Feats for a Category in Consolidated View
  const renderGroupedFeatCategoryCard = (
    title: string,
    categoryKey: 'class' | 'ancestry' | 'general' | 'skill' | 'archetype',
    items: { level: number; slot: LevelSlotDefinition; feat?: FeatSelectionRecord }[],
    icon: React.ReactNode
  ) => {
    // Only display feats and slots up to the character's current official level
    const visibleItems = items.filter(it => it.level <= currentLevel);
    const filledCount = visibleItems.filter(it => it.feat).length;
    const totalSlots = visibleItems.length;

    return (
      <div className="bg-surface border border-border-strong rounded-2xl p-4 shadow-xl space-y-3 flex flex-col">
        <div className="flex items-center justify-between pb-2 border-b border-border-strong">
          <h4 className="text-xs font-black uppercase text-white tracking-wider flex items-center gap-1.5">
            {icon}
            <span>{title}</span>
          </h4>
          <span className="text-xs px-2 py-0.5 rounded-full bg-elevated text-accent-text font-bold border border-border-strong">
            {t('sheet.filledOf', { filled: filledCount, total: totalSlots })}
          </span>
        </div>

        <div className="space-y-3 flex-1">
          {visibleItems.length === 0 ? (
            <p className="text-xs text-text-muted italic p-3 text-center">{t('sheet.noFeatsUntil', { level: currentLevel })}</p>
          ) : (
            visibleItems.map(({ level, slot, feat }) => {
              const isAssigned = !!feat;

              if (isAssigned && feat) {
                const featIcon = resolvePf2eIcon(feat.featImg, '/assets/icons/default-icons/feat.svg');
                let featTraits: string[] = [];
                try { featTraits = JSON.parse(feat.traits || '[]'); } catch { featTraits = []; }
                const actionLabel =
                  feat.action_type === 'reaction' ? `↺ ${t('action.reaction')}` :
                  feat.action_type === 'free' ? `◇ ${t('action.freeShort')}` :
                  feat.action_type === 'passive' ? `⚙ ${t('action.passive')}` :
                  feat.actions === '1' ? '◆ 1' :
                  feat.actions === '2' ? '◆◆ 2' :
                  feat.actions === '3' ? '◆◆◆ 3' : null;

                return (
                  <article
                    key={`${level}_${slot.id}`}
                    className="p-3.5 rounded-xl bg-inset border border-border-strong space-y-2.5 text-xs"
                  >
                    <div className="flex items-start gap-3">
                      <img
                        src={featIcon}
                        alt=""
                        className="w-8 h-8 rounded-lg bg-elevated p-0.5 object-contain flex-shrink-0 border border-border-strong mt-0.5"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-start justify-between gap-2 flex-wrap">
                          <h5 className="font-bold text-sm text-text-primary leading-snug">
                            {feat.featName}
                          </h5>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {actionLabel && (
                              <span className="pf-action-icon text-xs">{actionLabel}</span>
                            )}
                            <span className="text-xs text-accent-text font-bold px-2 py-0.5 rounded bg-elevated border border-border-strong tabular-nums">
                              {t('common.levelShort', { level })}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {feat.category && (
                            <span className="text-xs font-semibold uppercase px-2 py-0.5 rounded-full bg-status-info-bg text-status-info border border-status-info-border">
                              {feat.category}
                            </span>
                          )}
                          {featTraits.map(trait => (
                            <span
                              key={trait}
                              className="text-xs font-medium uppercase px-2 py-0.5 rounded-full bg-elevated text-text-secondary border border-border-subtle"
                            >
                              {trait}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {renderProgressionChoices(level, slot.id, feat)}
                    {feat.description && (
                      <div
                        className="pf-prose text-xs text-text-secondary leading-relaxed pt-2 border-t border-border-subtle"
                        dangerouslySetInnerHTML={{ __html: cleanDescriptionHtml(feat.description, { actorLevel: activeLevel }) }}
                      />
                    )}
                  </article>
                );
              }

              // Slot is empty and available at current level
              return (
                <div
                  key={`${level}_${slot.id}`}
                  onClick={() => setActiveSlotModal({
                    slotId: slot.id,
                    slotTitle: slot.title,
                    slotCategory: slot.category,
                    maxLevel: level,
                    level,
                    ancestryTrait: slot.category === 'ancestry' ? (activeAncestry?.slug || 'human') : undefined,
                    ancestryName: slot.category === 'ancestry' ? (activeAncestry?.name || selectedAncestry?.name || t('common.ancestry')) : undefined
                  })}
                  className="p-2.5 rounded-xl border bg-surface hover:bg-elevated border-accent/50 hover:border-accent text-white shadow-sm flex items-center justify-between cursor-pointer transition-all"
                >
                  <div className="flex items-center space-x-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs bg-accent/20 text-accent-text">
                      <Plus className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold block truncate text-white">
                        {slot.title}
                      </span>
                      <span className="text-xs text-text-secondary block">
                        {t('sheet.availableForSelection', { level })}
                      </span>
                    </div>
                  </div>

                  <span className="text-xs font-bold px-2 py-0.5 rounded-lg flex-shrink-0 bg-accent text-black shadow">
                    {t('common.choose')}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  const handleExportPdf = async () => {
    try {
      let acProfRank: ProficiencyRank = 1;
      let acItemBonus = 0;
      try {
        const armor = inventory.items.find((entry) => entry.equipped && entry.item.item_type === 'armor');
        let category = 'unarmored';
        if (armor) {
          const armorSys = JSON.parse(armor.item.system_json || '{}') as { category?: string; acBonus?: number; runes?: { potency?: number } };
          if (armorSys.category) category = armorSys.category;
          acItemBonus = (typeof armorSys.acBonus === 'number' ? armorSys.acBonus : 0) + (typeof armorSys.runes?.potency === 'number' ? armorSys.runes.potency : 0);
        }
        if (category in classProficiencies) acProfRank = classProficiencies[category as keyof typeof classProficiencies];
      } catch { /* fallback to trained */ }

      await exportCharacterToFillablePdf({
        charName,
        level: activeLevel,
        ancestryName: selectedAncestry?.name || '',
        backgroundName: selectedBackground?.name || '',
        className: selectedClass?.name || '',
        portrait,
        vision: effectiveVision,
        senses: [visionRange, senses].filter(Boolean).join(', '),
        languages,
        attributes: currentAttributes,
        maxHp: effectiveMaxHp,
        ac: effectiveCombatStats.ac,
        acProfRank,
        acItemBonus,
        fortitude: {
          total: effectiveCombatStats.fortitude,
          profRank: classProficiencies.fortitude,
        },
        reflex: {
          total: effectiveCombatStats.reflex,
          profRank: classProficiencies.reflex,
        },
        will: {
          total: effectiveCombatStats.will,
          profRank: classProficiencies.will,
        },
        perception: {
          total: effectiveCombatStats.perception,
          profRank: classProficiencies.perception,
        },
        speed: combatStats.speed,
        skillRanks,
        strikes: strikes.map(strike => {
          const entry = inventory.items.find(item => item.id === strike.inventoryEntryId)
            || (!strike.inventoryEntryId ? inventory.items.find(item => item.item.item_type === 'weapon' && item.item.name === strike.weapon) : undefined);
          const weapon = entry ? calculateWeaponStrike(entry.item, strike.kind, currentAttributes.str, classProficiencies) : null;
          return weapon ? { ...strike, itemBonus: weapon.itemBonus, dice: weapon.dice,
            strengthDamage: weapon.strengthDamage, damageType: strike.damageTypeOverride && weapon.damageTypes.includes(strike.damageTypeOverride) ? strike.damageTypeOverride : weapon.damageType,
            traits: weapon.traits.join(', ') } : strike;
        }),
        levelData,
        grantedFeats: (choiceResolution?.grants || []).map(grant => ({ level: grant.level, name: grant.feat.featName, category: grant.feat.category })),
        backgroundFeats: (() => {
          try {
            const system = JSON.parse(selectedBackground?.system_json || '{}') as { items?: Record<string, { name?: string; uuid?: string }> };
            return Object.values(system.items || {}).filter(item => item.uuid?.includes('feats-srd.Item.') && typeof item.name === 'string').map(item => item.name as string);
          } catch { return []; }
        })(),
        classFeatures: (() => {
          try {
            const system = JSON.parse(selectedClass?.system_json || '{}') as { items?: Record<string, { name?: string; level?: number }> };
            return Object.values(system.items || {}).filter((feature): feature is { name: string; level: number } => typeof feature.name === 'string' && typeof feature.level === 'number').sort((a, b) => a.level - b.level);
          } catch { return []; }
        })(),
        inventory,
        session: effectiveSession,
        companions,
        spellcasting: effectiveSpellcasting,
      }, pdfTemplate);
    } catch (err) {
      console.error('Erro ao exportar PDF:', err);
      setSaveErrorMsg(t('sheet.exportPdfError'));
    }
  };

  const handleExportJson = () => {
    let acProfRank: ProficiencyRank = 1;
    let acItemBonus = 0;
    try {
      const armor = inventory.items.find((entry) => entry.equipped && entry.item.item_type === 'armor');
      let category = 'unarmored';
      if (armor) {
        const armorSys = JSON.parse(armor.item.system_json || '{}') as { category?: string; acBonus?: number; runes?: { potency?: number } };
        if (armorSys.category) category = armorSys.category;
        acItemBonus = (typeof armorSys.acBonus === 'number' ? armorSys.acBonus : 0) + (typeof armorSys.runes?.potency === 'number' ? armorSys.runes.potency : 0);
      }
      if (category in classProficiencies) acProfRank = classProficiencies[category as keyof typeof classProficiencies];
    } catch { /* fallback to trained */ }

    const consciousMindName = choiceResolution?.choices
      ? Array.from(choiceResolution.choices.values())
          .flat()
          .find((c) => c.kind === 'consciousMind')?.selection?.name
      : undefined;

    exportCharacterJson({
      name: charName,
      level: currentLevel,
      ancestry: selectedAncestry,
      heritage: selectedHeritage,
      background: selectedBackground,
      selectedClass,
      subclass: resolvedSubclass,
      consciousMindName,
      annotations,
      skillAnnotations,
      charState: {
        ...originalCharState.current,
        name: charName,
        level: currentLevel,
        ancestry: selectedAncestry,
        heritage: selectedHeritage,
        background: selectedBackground,
        selectedClass,
        psychicConsciousMind,
      },
      currentAttributes,
      appearance,
      xp,
      languages,
      hpStats: {
        ancestryHp: hpStats.ancestryHp,
        baseClassHp: hpStats.baseClassHp,
        bonusPerLevel: hpBonusInfo.bonusPerLevel,
      },
      speed: combatStats.speed,
      acTotal: effectiveCombatStats.ac,
      acProfRank,
      acItemBonus,
      shieldBonus: equippedShield?.acBonus,
      proficiencies: classProficiencies,
      skillRanks,
      loreSkills,
      levelData: levelsForSave,
      inventory,
      strikes,
      spellcasting: effectiveSpellcasting,
      focusPoints: effectiveSession.maxFocusPoints,
    });
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = await parseImportedCharacterJson(text);
      const res = await saveCharacter(imported);
      if (res.success) {
        const updated = await fetchCharacters();
        setSavedCharacters(updated);
        const match = updated.find(c => c.id === res.id);
        if (match) {
          loadSavedCharacterRecord(match);
          onCharacterSelected?.(match);
        }
        onCharactersChanged?.();
        setSaveMsg(t('sheet.importJsonOk', { name: imported.name }));
        setTimeout(() => setSaveMsg(null), 4000);
      }
    } catch (err) {
      console.error('Erro ao importar JSON:', err);
      setSaveErrorMsg(t('sheet.importJsonError'));
    }
  };

  return (
    <div className="space-y-3">
      {/* Top Banner & Character Switcher */}
      <div className="bg-surface border border-border-strong rounded-2xl p-5 shadow-xl space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-3 items-start gap-4">
          {/* Column 1 (2/3): Character Identity & Status (left-top aligned) */}
          <div className="lg:col-span-2 flex items-start space-x-3.5 min-w-0">
            <button
              type="button"
              onClick={() => setIsPortraitPickerOpen(true)}
              title={t('portrait.change')}
              aria-label={t('portrait.change')}
              className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-2xl overflow-hidden border border-border-strong hover:border-accent bg-inset flex items-center justify-center flex-shrink-0 transition-colors group print:border-border-subtle"
            >
              {portrait ? (
                <img
                  src={resolvePortraitSrc(portrait)}
                  alt={charName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-10 h-10 text-text-muted group-hover:text-accent-text transition-colors" />
              )}
              <span className="absolute inset-x-0 bottom-0 h-5 bg-black/65 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity print:hidden">
                <Camera className="w-3 h-3 text-white" />
              </span>
            </button>
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center space-x-2 flex-wrap">
                <input
                  type="text"
                  value={charName}
                  onChange={(e) => setCharName(e.target.value)}
                  className="text-xl font-black text-white bg-transparent border-b border-transparent hover:border-border-strong focus:border-accent focus:outline-none transition-colors max-w-sm truncate"
                  placeholder={t('sheet.characterNamePlaceholder')}
                />
                {inspectLevel !== currentLevel && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-accent text-black">
                    {t('sheet.inspecting', { level: inspectLevel })}
                  </span>
                )}
                {isDirty && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-status-warn-bg text-status-warn border border-status-warn-border">
                    {t('sheet.unsavedBadge')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap text-xs">
                <span className="px-2.5 py-0.5 rounded-full bg-inset border border-border-strong text-text-secondary font-semibold">
                  {selectedAncestry?.name || t('common.ancestry')}
                </span>
                {selectedHeritage && (
                  <span className="px-2.5 py-0.5 rounded-full bg-inset border border-border-strong text-accent-text font-semibold">
                    {selectedHeritage.name}
                  </span>
                )}
                <span className="px-2.5 py-0.5 rounded-full bg-inset border border-border-strong text-text-secondary font-semibold">
                  {selectedBackground?.name || t('common.background')}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-inset border border-border-strong text-status-info font-semibold">
                  {selectedClass?.name || t('common.class')}
                </span>
                <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-emerald-500 text-black flex items-center gap-1 shadow">
                  <Check className="w-3 h-3 stroke-[3]" />
                  <span>{t('common.level', { level: currentLevel })}</span>
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5">
                {APPEARANCE_FIELDS.map(field => (
                  <label key={field} className="bg-inset border border-border-subtle focus-within:border-accent rounded-lg px-2 py-1 flex flex-col">
                    <span className="text-xs uppercase font-bold text-text-muted tracking-wider leading-none mb-0.5">
                      {t(`sheet.appearance.${field}`)}
                    </span>
                    <input
                      type="text"
                      value={appearance[field]}
                      onChange={(e) => setAppearance(prev => ({ ...prev, [field]: e.target.value }))}
                      placeholder="—"
                      className="w-full bg-transparent text-xs font-semibold text-text-primary placeholder:text-text-muted focus:outline-none"
                    />
                  </label>
                ))}
                <label className="bg-inset border border-border-subtle focus-within:border-accent rounded-lg px-2 py-1 flex flex-col">
                  <span className="text-xs uppercase font-bold text-text-muted tracking-wider leading-none mb-0.5">{t('sheet.xp')}</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={xp || ''}
                    placeholder="0"
                    onChange={event => setXp(CharacterDetails.parseXp(event.currentTarget.valueAsNumber))}
                    className="w-full bg-transparent text-xs font-semibold text-text-primary placeholder:text-text-muted focus:outline-none"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Column 2 (1/3): Action buttons (Level Up, Level Down, Save, Export, Import, Delete) */}
          <div className="lg:col-span-1 flex items-start justify-start lg:justify-end gap-2 flex-wrap print:hidden">
            <IconButton
              onClick={handleLevelUp}
              disabled={currentLevel >= 20}
              variant="accent"
              label={t('sheet.levelUp')}
              icon={<ArrowUpCircle className="w-4 h-4 stroke-[2.5]" />}
            />
            {currentLevel > 1 && (
              <IconButton
                onClick={handleLevelDown}
                label={t('sheet.levelDown')}
                icon={<ArrowDownCircle className="w-4 h-4" />}
              />
            )}
            <IconButton
              onClick={() => handleSaveProgress()}
              disabled={saving}
              label={saving ? t('common.saving') : t('common.save')}
              icon={<Save className="w-4 h-4 text-accent-text" />}
            />
            <IconButton
              onClick={handleExportPdf}
              data-shortcut="export-pdf"
              label={t('sheet.exportPdf')}
              icon={<FileDown className="w-4 h-4 text-accent-text" />}
            />
            <IconButton
              onClick={handleExportJson}
              label={t('sheet.exportJson')}
              icon={<Download className="w-4 h-4 text-accent-text" />}
            />
            <IconButton
              onClick={() => importInputRef.current?.click()}
              label={t('sheet.importJson')}
              icon={<Upload className="w-4 h-4 text-accent-text" />}
            />
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportJson}
              className="hidden"
            />
            {onDeleteCharacter && (
              <IconButton
                onClick={() => {
                  const target = savedCharacters.find(c => c.id === charId) || {
                    id: charId,
                    name: charName,
                    level: currentLevel,
                    ancestry: selectedAncestry?.name || '',
                    heritage: '',
                    background: selectedBackground?.name || '',
                    class: selectedClass?.name || '',
                    subclass: '',
                    data_json: ''
                  };
                  onDeleteCharacter(target);
                }}
                label={t('sheet.deleteCharacter')}
                icon={<Trash2 className="w-4 h-4 text-status-danger" />}
              />
            )}
          </div>
          {/* Row 2 (3/3): Full-width notifications area */}
          {saveMsg && (
            <div className="lg:col-span-3 p-3 bg-status-success-bg/60 border border-status-success-border/60 rounded-xl text-xs text-status-success flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-status-success flex-shrink-0" />
              <span>{saveMsg}</span>
            </div>
          )}
        </div>

        {/* Live Combat Stats Summary: Defesas vs Percepção & Movimento */}
        <div className="space-y-3 pt-3 border-t border-border-strong tabular-nums">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
            {/* Hit Points */}
            <div className="lg:col-span-3 bg-inset border border-border-strong rounded-xl p-3 flex flex-col items-center justify-start text-center">
              <div className="w-full min-w-0">
                <span className="text-xs uppercase font-bold text-text-secondary flex items-center justify-center gap-1.5"><Heart className="w-4 h-4 text-status-danger flex-shrink-0" />{t('sheet.hitPoints')}</span>
                <span className="text-base font-black text-white">{session.currentHp ?? effectiveMaxHp}/{effectiveMaxHp} {t('common.hp')}</span>
                <span className="text-xs text-text-muted block">
                  {t('sheet.perLevel', { value: hpStats.perLevelHp })}
                  {hpBonusInfo.hasDiehard && <span className="text-status-warn ml-1 font-bold" title={t('sheet.diehardTitle')}>• {t('sheet.diehard')}</span>}
                  {hpBonusInfo.hasToughness && <span className="text-status-success ml-1 font-bold" title={t('sheet.toughnessTitle')}>• {t('sheet.toughness')}</span>}
                </span>
              </div>
            </div>

            {/* Armor Class */}
            <div className="lg:col-span-3 bg-inset border border-border-strong rounded-xl p-3 flex flex-col items-center justify-start text-center">
              <div className="w-full min-w-0">
                <span className="text-xs uppercase font-bold text-text-secondary flex items-center justify-center gap-1.5"><Shield className="w-4 h-4 text-status-info flex-shrink-0" />{t('sheet.armorClass')}</span>
                <span className="text-base font-black text-white">{effectiveCombatStats.ac} {t('common.ac')}</span>
                <span className="text-xs text-text-muted block">{combatStats.armorClass.armorName ?? t('armor.none')}</span>
                {combatStats.armorClass.warnings.length > 0 && <span className="text-xs text-status-warn block">{combatStats.armorClass.warnings.map(key => t(key)).join(' ')}</span>}
              </div>
            </div>

            {/* Saving Throws Capsule (Fortitude, Reflex, Will) */}
            <div className="sm:col-span-2 lg:col-span-6 bg-inset border border-border-strong rounded-xl p-3 flex flex-col justify-start gap-2">
              <span className="text-xs uppercase font-bold text-text-secondary tracking-wider flex items-center justify-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-accent-text" />
                <span>{t('creator.savingThrows')}</span>
              </span>
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-surface border border-border-subtle rounded-lg px-2.5 py-1.5 flex flex-col items-center justify-start text-center">
                  <div className="min-w-0 w-full">
                    <button
                      type="button"
                      onClick={() => rollCheck(t('sheet.fortitude'), effectiveCombatStats.fortitude)}
                      className="text-xs uppercase font-bold text-text-secondary hover:text-accent-text hover:underline flex items-center justify-center gap-1.5 w-full text-center cursor-pointer"
                    >
                      <BicepsFlexed className="w-4 h-4 text-status-warn flex-shrink-0" />{t('sheet.fortitude')}
                    </button>
                    <span className="text-sm font-black text-white">{signed(effectiveCombatStats.fortitude)}</span>
                    <span className="text-xs text-text-muted block">{attributeShort(t, 'con')} · {proficiencyName(t, classProficiencies.fortitude)}</span>
                  </div>
                </div>
                <div className="bg-surface border border-border-subtle rounded-lg px-2.5 py-1.5 flex flex-col items-center justify-start text-center">
                  <div className="min-w-0 w-full">
                    <button
                      type="button"
                      onClick={() => rollCheck(t('sheet.reflex'), effectiveCombatStats.reflex)}
                      className="text-xs uppercase font-bold text-text-secondary hover:text-accent-text hover:underline flex items-center justify-center gap-1.5 w-full text-center cursor-pointer"
                    >
                      <Footprints className="w-4 h-4 text-status-success flex-shrink-0" />{t('sheet.reflex')}
                    </button>
                    <span className="text-sm font-black text-white">{signed(effectiveCombatStats.reflex)}</span>
                    <span className="text-xs text-text-muted block">{attributeShort(t, 'dex')} · {proficiencyName(t, classProficiencies.reflex)}</span>
                  </div>
                </div>
                <div className="bg-surface border border-border-subtle rounded-lg px-2.5 py-1.5 flex flex-col items-center justify-start text-center">
                  <div className="min-w-0 w-full">
                    <button
                      type="button"
                      onClick={() => rollCheck(t('sheet.will'), effectiveCombatStats.will)}
                      className="text-xs uppercase font-bold text-text-secondary hover:text-accent-text hover:underline flex items-center justify-center gap-1.5 w-full text-center cursor-pointer"
                    >
                      <Brain className="w-4 h-4 text-status-purple flex-shrink-0" />{t('sheet.will')}
                    </button>
                    <span className="text-sm font-black text-white">{signed(effectiveCombatStats.will)}</span>
                    <span className="text-xs text-text-muted block">{attributeShort(t, 'wis')} · {proficiencyName(t, classProficiencies.will)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Percepção & Movimento, Visão & Sentidos, Idiomas */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-3 flex flex-col gap-2">
              <div className="bg-inset border border-border-strong rounded-xl px-3 py-2 flex flex-col items-center justify-start text-center min-w-0">
                <button
                  type="button"
                  onClick={() => rollCheck(t('sheet.perception'), effectiveCombatStats.perception)}
                  className="text-xs uppercase font-bold text-text-secondary hover:text-accent-text hover:underline flex items-center justify-center gap-1.5 w-full cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-status-purple flex-shrink-0" />{t('sheet.perception')}
                </button>
                <span className="text-base font-black text-white">{signed(effectiveCombatStats.perception)}</span>
                <span className="text-xs text-text-muted">{t('sheet.initiative')} · {proficiencyName(t, classProficiencies.perception)}</span>
              </div>

              <div className="bg-inset border border-border-strong rounded-xl px-3 py-2 flex flex-col items-center justify-start text-center min-w-0">
                <span className="text-xs uppercase font-bold text-text-secondary flex items-center justify-center gap-1.5 w-full">
                  <Footprints className="w-4 h-4 text-status-warn flex-shrink-0" />{t('creator.speed')}
                </span>
                <span className="text-base font-black text-white">{t('common.feet', { value: combatStats.speed })}</span>
                <span className="text-xs text-text-muted">{selectedAncestry?.name || t('common.ancestry')}</span>
              </div>
            </div>

            {/* Visão & Sentidos */}
            <div className="lg:col-span-5 bg-inset border border-border-strong rounded-xl p-3 flex items-start space-x-2.5">
              <Eye className="w-5 h-5 text-accent-text flex-shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <span className="text-xs uppercase font-bold text-text-secondary block">{t('sheet.vision')}</span>
                <div className="flex items-center gap-2">
                  <select
                    aria-label={t('sheet.vision')}
                    value={effectiveVision}
                    onChange={(e) => {
                      const val = e.target.value as VisionType;
                      setVisionOverride(val === ancestryVision ? '' : val);
                    }}
                    className="flex-1 min-w-0 bg-surface border border-border-strong rounded-lg px-2 py-1 text-xs font-bold text-white"
                  >
                    <option value="normal">{t('sheet.vision.normal')}</option>
                    <option value="low-light-vision">{t('sheet.vision.low-light-vision')}</option>
                    <option value="darkvision">{t('sheet.vision.darkvision')}</option>
                    <option value="greater-darkvision">{t('sheet.vision.greater-darkvision')}</option>
                  </select>
                  <input
                    type="text"
                    aria-label={t('sheet.visionRange')}
                    value={visionRange}
                    onChange={(e) => setVisionRange(e.target.value)}
                    placeholder={t('sheet.visionRangePlaceholder')}
                    className="w-24 bg-surface border border-border-strong rounded-lg px-2 py-1 text-xs text-text-primary placeholder:text-text-muted text-center"
                  />
                </div>
                <input
                  type="text"
                  value={senses}
                  onChange={(e) => setSenses(e.target.value)}
                  placeholder={t('sheet.sensesPlaceholder')}
                  className="w-full bg-surface border border-border-subtle rounded-lg px-2 py-1 text-xs text-text-primary placeholder:text-text-muted"
                />
              </div>
            </div>

            {/* Línguas conhecidas */}
            {(() => {
              const languageList = languages.split(',').map(item => item.trim()).filter(Boolean);
              const langInfo = parseAncestryLanguageInfo(selectedAncestry);
              const expectedLanguages = langInfo.fixed.length + langInfo.extraCount + Math.max(0, currentAttributes.int || 0);
              const addLanguage = () => {
                const trimmed = newLanguage.trim();
                if (!trimmed) return;
                if (!languageList.some(item => item.toLowerCase() === trimmed.toLowerCase())) {
                  setLanguages([...languageList, trimmed].join(', '));
                }
                setNewLanguage('');
              };
              const removeLanguage = (target: string) => {
                setLanguages(languageList.filter(item => item !== target).join(', '));
              };
              return (
                <div className="lg:col-span-4 bg-inset border border-border-strong rounded-xl p-3 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs uppercase font-bold text-text-secondary flex items-center gap-1.5">
                      <BookOpen className="w-4 h-4 text-accent-text flex-shrink-0" />
                      <span>{t('sheet.languages')}: {languageList.length}</span>
                    </span>
                    {expectedLanguages > 0 && (
                      <span className="text-xs text-text-muted tabular-nums">
                        {t('sheet.languagesExpected', { expected: expectedLanguages })}
                      </span>
                    )}
                  </div>
                  <div className="max-h-20 overflow-y-auto pr-1 space-y-1">
                    {languageList.length === 0 ? (
                      <p className="text-xs text-text-muted italic">{t('sheet.languagesPlaceholder')}</p>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {languageList.map(lang => (
                          <span key={lang} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface border border-border-subtle text-xs font-semibold text-text-primary">
                            <span>{lang}</span>
                            <button
                              type="button"
                              onClick={() => removeLanguage(lang)}
                              aria-label={`${t('common.remove')} ${lang}`}
                              className="text-text-muted hover:text-status-danger leading-none print:hidden"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 print:hidden">
                    <input
                      type="text"
                      aria-label={t('sheet.languages')}
                      value={newLanguage}
                      onChange={event => setNewLanguage(event.target.value)}
                      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addLanguage(); } }}
                      placeholder={t('sheet.languagesPlaceholder')}
                      className="flex-1 min-w-0 bg-surface border border-border-subtle rounded-lg px-2 py-1 text-xs text-text-primary placeholder:text-text-muted"
                    />
                    <button
                      type="button"
                      onClick={addLanguage}
                      disabled={!newLanguage.trim()}
                      aria-label={t('sheet.languages')}
                      className="px-2 py-1 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-40 text-black font-bold text-xs flex-shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Attribute Modifiers fixos junto aos dados do personagem */}
        <div className="pt-3 border-t border-border-subtle space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase text-text-secondary tracking-wider flex items-center gap-1.5">
              <Star className="w-3.5 h-3.5 text-accent-text" />
              <span>{t('sheet.consolidatedAttributes')}</span>
            </h4>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
            {ALL_ATTRIBUTES.map(attr => {
              const mod = currentAttributes[attr];
              return (
                <div key={attr} className="bg-inset border border-border-strong rounded-xl p-2">
                  <span className="text-xs uppercase font-bold text-text-secondary block">{attributeShort(t, attr)}</span>
                  <input
                    type="number"
                    aria-label={attributeName(t, attr)}
                    key={mod}
                    defaultValue={mod}
                    onBlur={event => {
                      const value = event.currentTarget.valueAsNumber;
                      if (!Number.isInteger(value)) {
                        event.currentTarget.value = String(mod);
                        return;
                      }
                      if (value === mod) return;
                      setLevelData(previous => ({
                        ...previous,
                        [activeLevel]: {
                          ...previous[activeLevel],
                          attributeOverrides: { ...previous[activeLevel]?.attributeOverrides, [attr]: value },
                        },
                      }));
                    }}
                    className="w-full bg-transparent text-center text-lg font-black text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-accent rounded"
                  />
                  {levelData[activeLevel]?.attributeOverrides?.[attr] !== undefined && (
                    <button
                      type="button"
                      className="block mx-auto text-xs text-accent-text underline print:hidden"
                      onClick={() => setLevelData(previous => {
                        const overrides = { ...previous[activeLevel].attributeOverrides };
                        delete overrides[attr];
                        return { ...previous, [activeLevel]: { ...previous[activeLevel], attributeOverrides: overrides } };
                      })}
                    >
                      {t('sheet.resetAttribute')}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sub-abas seletoras acopladas ao painel inferior */}
      <div>
        <div className="flex flex-wrap items-end gap-1 px-4 print:hidden" role="tablist">
          {(
            [
              { id: 'combat', label: t('sheet.tab.combat') },
              { id: 'skills', label: t('sheet.tab.skills') },
              { id: 'feats', label: t('sheet.tab.feats') },
              { id: 'spells', label: t('sheet.tab.spells') },
              { id: 'inventory', label: t('sheet.tab.inventory') },
              { id: 'companion', label: t('sheet.tab.companion'), badge: companions.length > 0 ? companions.length : undefined },
              { id: 'annotations', label: t('sheet.tab.annotations') },
              { id: 'progression', label: t('sheet.tab.progression'), badge: pendingChoicesCount > 0 ? pendingChoicesCount : undefined },
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={sheetTab === tab.id}
              onClick={() => setSheetTab(tab.id)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-t-xl border border-b-0 text-xs font-bold transition-all ${
                sheetTab === tab.id
                  ? 'bg-surface text-accent-text border-border-strong border-t-2 border-t-accent -mb-px pb-2.5 relative z-10'
                  : 'bg-inset/70 hover:bg-surface/70 text-text-secondary hover:text-text-primary border-transparent'
              }`}
            >
              <span>{tab.label}</span>
              {'badge' in tab && tab.badge !== undefined && (
                <span className={`px-1.5 py-0.5 rounded-full text-xs tabular-nums ${
                  sheetTab === tab.id
                    ? 'bg-accent/20 text-accent-text'
                    : 'bg-status-warn-bg text-status-warn border border-status-warn-border'
                }`}>
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="bg-surface border border-border-strong rounded-2xl p-4 shadow-xl">

      {sheetTab === 'combat' && (
        <div className="space-y-3">
          <SessionCombatPanel session={effectiveSession} maxHp={effectiveMaxHp} equippedShield={equippedShield} onChange={setSession} />

          <StrikesView
            strikes={strikes}
            inventory={inventory.items}
            attackRanks={classProficiencies}
            attributes={currentAttributes}
            level={activeLevel}
            athleticsRank={skillRanks.athletics}
            strAttackPenalty={conditionPenalties.strChecks}
            dexAttackPenalty={conditionPenalties.dexChecks}
            strDamagePenalty={conditionPenalties.strDamage}
            onChange={setStrikes}
          />
          <CombatActivities selectedClass={selectedClass} levels={levelData} grants={choiceResolution?.grants || []} level={activeLevel} t={t} />
        </div>
      )}

      {sheetTab === 'skills' && (
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
            <Award className="w-4 h-4 text-accent-text" />
            <span>{t('sheet.consolidatedSkills')}</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {ALL_SKILLS.map(s => {
              const info = SKILL_INFO[s];
              const rank = skillRanks[s];
              const attrMod = currentAttributes[info.attribute] || 0;
              const profBonus = getProficiencyBonus(rank, currentLevel);
              const condPenalty = info.attribute === 'str' ? conditionPenalties.strChecks : info.attribute === 'dex' ? conditionPenalties.dexChecks : info.attribute === 'con' ? conditionPenalties.allChecks : conditionPenalties.mentalChecks;
              const total = attrMod + profBonus + condPenalty;

              return (
                <div
                  key={s}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-inset border border-border-subtle text-xs"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => rollCheck(skillName(t, s), total)}
                      className="font-bold text-text-primary hover:text-accent-text hover:underline block truncate text-left cursor-pointer"
                    >
                      {skillName(t, s)}
                    </button>
                    <span className="text-xs text-text-muted uppercase tabular-nums">
                      {attributeShort(t, info.attribute)} ({signed(attrMod)})
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span
                      title={proficiencyName(t, rank)}
                      className={`px-1.5 py-0.5 rounded text-xs font-bold border ${
                        rank > 0
                          ? 'bg-accent/15 text-accent-text border-accent/40'
                          : 'bg-elevated text-text-muted border-border-subtle'
                      }`}
                    >
                      {proficiencyShort(t, rank)}
                    </span>
                    <span className="font-bold text-sm text-accent-text min-w-[32px] text-right tabular-nums">
                      {signed(total)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Specific Lore Skills (read-only view) */}
          <div className="pt-3 border-t border-border-strong space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-accent-text" />
              <span>{t('sheet.loreSkills')}</span>
            </h4>
            {loreSkills.length === 0 ? (
              <p className="text-xs text-text-muted italic">{t('sheet.noLoreSkills')}</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {loreSkills.map(lore => {
                  const intMod = currentAttributes.int || 0;
                  const profBonus = getProficiencyBonus(lore.rank, currentLevel);
                  const total = intMod + profBonus + conditionPenalties.mentalChecks;
                  return (
                    <div
                      key={lore.id}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-inset border border-border-subtle text-xs"
                    >
                      <div className="min-w-0">
                        {lore.id === 'lore_scout_terrain' ? <input aria-label={t('sheet.scoutTerrainLore')} placeholder={t('sheet.scoutTerrainLore')} value={lore.name} onChange={event => setLoreSkills(previous => previous.map(item => item.id === lore.id ? { ...item, name: event.target.value } : item))} className="w-full min-w-0 bg-control rounded px-2 py-1 text-text-primary" /> : (
                          <button
                            type="button"
                            onClick={() => rollCheck(lore.name, total)}
                            className="font-bold text-text-primary hover:text-accent-text hover:underline block truncate text-left cursor-pointer"
                          >
                            {lore.name}
                          </button>
                        )}
                        <span className="text-xs text-text-muted uppercase tabular-nums">
                          {attributeShort(t, 'int')} ({signed(intMod)})
                        </span>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span
                          title={proficiencyName(t, lore.rank)}
                          className={`px-1.5 py-0.5 rounded text-xs font-bold border ${
                            lore.rank > 0
                              ? 'bg-accent/15 text-accent-text border-accent/40'
                              : 'bg-elevated text-text-muted border-border-subtle'
                          }`}
                        >
                          {proficiencyShort(t, lore.rank)}
                        </span>
                        <span className="font-bold text-sm text-accent-text min-w-[32px] text-right tabular-nums">
                          {signed(total)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="mt-5 space-y-2">
            <label htmlFor="skill-annotations" className="block text-sm font-bold text-text-primary">{t('sheet.skillAnnotations')}</label>
            <textarea id="skill-annotations" value={skillAnnotations} onChange={event => setSkillAnnotations(event.target.value)} rows={6} className="w-full resize-y rounded-xl border border-border-strong bg-inset p-3 text-sm text-text-primary focus:border-accent focus:outline-none" />
            <p className="text-xs text-text-secondary">{t('sheet.annotationsSaveHint')}</p>
          </div>
        </div>
      )}

      {sheetTab === 'annotations' && (
        <div className="bg-surface border border-border-strong rounded-2xl p-5 space-y-3">
          <label htmlFor="character-annotations" className="block text-lg font-bold text-text-primary">{t('sheet.characterAnnotations')}</label>
          <textarea id="character-annotations" value={annotations} onChange={event => setAnnotations(event.target.value)} rows={16} className="w-full resize-y rounded-xl border border-border-strong bg-inset p-3 text-sm text-text-primary focus:border-accent focus:outline-none" />
          <p className="text-xs text-text-secondary">{t('sheet.annotationsSaveHint')}</p>
        </div>
      )}

      {sheetTab === 'spells' && (() => {
        const oracleEntry = Array.from(choiceResolution?.choices.values() || []).flat().find(choice => choice.kind === 'mystery');
        const hasOracleDedication = Object.entries(levelData)
          .filter(([lvl]) => Number(lvl) <= currentLevel)
          .some(([, data]) => Object.values(data.feats || {}).some(feat =>
            feat.featId === ProgressionChoiceCatalog.oracleDedicationId || feat.featName === 'Oracle Dedication'
          ));
        const oracleProfRank = Math.max(1, classProficiencies.spellcasting) as ProficiencyRank;
        const oracleAttack = (currentAttributes.cha || 0) + getProficiencyBonus(oracleProfRank, currentLevel);
        const oracleDc = 10 + oracleAttack;
        return (
        <div className="space-y-3">
        {(selectedClass?.slug || selectedClass?.name || '').toLowerCase() === 'psychic' && <PsychicMindSelector value={psychicConsciousMind} onChange={setPsychicConsciousMind} level={currentLevel} subconscious={subclass} />}
        {hasOracleDedication && (
          <div className="bg-elevated border border-border-strong rounded-xl p-4 space-y-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-white">{t('sheet.oracleSpellcastingLabel')}{oracleEntry?.selection ? ` — ${oracleEntry.selection.name}` : ''}</strong>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-accent/15 text-accent-text border border-accent/40 tabular-nums">
                {t('sheet.oracleSpellcastingSummary', { attr: attributeShort(t, 'cha'), dc: oracleDc, attack: signed(oracleAttack) })}
              </span>
            </div>
            {!oracleEntry?.selection ? (
              <p className="text-xs text-status-warn">{t('sheet.oracleMysteryPending')}</p>
            ) : (
              <div className="space-y-1.5">
                {oracleEntry.extraGrants?.map(extra => (
                  <details key={extra.id}>
                    <summary className="cursor-pointer text-xs text-accent-text font-semibold">{extra.name}</summary>
                    <div
                      className="pf-prose text-xs text-text-secondary mt-1.5"
                      dangerouslySetInnerHTML={{ __html: cleanDescriptionHtml(extra.description, { actorLevel: currentLevel }) }}
                    />
                  </details>
                ))}
              </div>
            )}
          </div>
        )}
        <SpellsSheetTab
          spellcasting={effectiveSpellcasting}
          spellcastingClass={selectedClass?.slug || selectedClass?.name || ''}
          orderSpellIds={orderSpellIds}
          attributes={currentAttributes}
          level={currentLevel}
          isPsychic={isPsychicClass}
          consciousMindId={psychicConsciousMind}
          ampFeats={
            isPsychicClass
              ? Array.from({ length: currentLevel }, (_, i) => i + 1)
                  .flatMap(lvl => Object.values(levelData[lvl]?.feats || {}))
                  .filter(feat => {
                    try {
                      const traits = feat.traits ? JSON.parse(feat.traits) as unknown[] : [];
                      return Array.isArray(traits) && traits.some(tr => String(tr).toLowerCase() === 'amp');
                    } catch {
                      return (feat.traits || '').toLowerCase().includes('amp');
                    }
                  })
              : []
          }
          focusPoints={effectiveSession.focusPoints}
          maxFocusPoints={effectiveSession.maxFocusPoints}
          onSpendFocusPoint={() => setSession(prev => ({
            ...prev,
            focusPoints: Math.max(0, Math.min(effectiveSession.maxFocusPoints, prev.focusPoints) - 1),
          }))}
          abilityLocked={psychicKeyAttribute !== undefined}
          conditionPenalty={conditionPenalties.mentalChecks}
          onChange={next => setSpellcasting(previous => ({ ...previous, proficiency: next.proficiency === effectiveSpellcasting.proficiency ? previous.proficiency : next.proficiency }))}
        />
        </div>
        );
      })()}

      {sheetTab === 'inventory' && (
        <InventoryView inventory={inventory} strMod={currentAttributes.str || 0} onChange={setInventory} />
      )}

      {sheetTab === 'companion' && (
        <CompanionView companions={companions} characterLevel={currentLevel} onChange={setCompanions} onSave={() => handleSaveProgress()} saving={saving} />
      )}

      {sheetTab === 'feats' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {renderGroupedFeatCategoryCard(
              t('sheet.classFeats'),
              'class',
              allSlotsGrouped.class,
              <Award className="w-4 h-4 text-accent-text" />
            )}

            {effectiveFreeArchetype && renderGroupedFeatCategoryCard(t('sheet.freeArchetype'), 'archetype', allSlotsGrouped.archetype, <Layers className="w-4 h-4 text-accent-text" />)}

            {renderGroupedFeatCategoryCard(
              t('sheet.ancestryFeats', { ancestry: activeAncestry?.name || selectedAncestry?.name || t('common.ancestry') }),
              'ancestry',
              allSlotsGrouped.ancestry,
              <User className="w-4 h-4 text-status-success" />
            )}

            {renderGroupedFeatCategoryCard(
              t('sheet.generalFeats'),
              'general',
              allSlotsGrouped.general,
              <Star className="w-4 h-4 text-status-purple" />
            )}

            {renderGroupedFeatCategoryCard(
              t('sheet.skillFeats'),
              'skill',
              allSlotsGrouped.skill,
              <Zap className="w-4 h-4 text-status-warn" />
            )}
          </div>
        </div>
      )}

      {sheetTab === 'progression' && (
        <div className="space-y-3">
          {/* Header com pendências e Arquétipo Livre */}
          <div className="bg-surface border border-border-strong rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-accent-text" />
              <span className="text-sm font-bold text-text-primary">{t('sheet.tab.progression')}</span>
              {pendingChoicesCount > 0 && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-status-warn-bg text-status-warn border border-status-warn-border font-bold tabular-nums">
                  {t('sheet.pendingChoices')}: {pendingChoicesCount}
                </span>
              )}
            </div>
            <button
              type="button"
              role="switch"
              aria-label={t('sheet.freeArchetypeOption')}
              aria-checked={effectiveFreeArchetype}
              disabled={defaultFreeArchetype}
              onClick={() => setFreeArchetype(value => !value)}
              title={defaultFreeArchetype ? t('settings.freeArchetypeHint') : t('sheet.freeArchetypeHint')}
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors disabled:opacity-80 ${
                effectiveFreeArchetype
                  ? 'bg-status-success-bg text-status-success border-status-success-border'
                  : 'bg-elevated text-text-secondary hover:text-text-primary border-border-strong'
              }`}
            >
              {t('sheet.freeArchetype')}: {effectiveFreeArchetype ? t('common.on') : t('common.off')}
            </button>
          </div>

          {/* ================= LEVEL PLANNER VIEW (LEVEL BY LEVEL) ================= */}
          <div className="space-y-3">
          {/* Level Navigator Pills (1 to 20) */}
          <div className="bg-surface border border-border-strong rounded-2xl p-4 shadow-xl space-y-2">
        <div className="flex items-center justify-between text-xs text-text-secondary mb-1">
          <span className="font-bold uppercase tracking-wider">
            {t('sheet.selectLevel')}
          </span>
          <div className="flex items-center space-x-3">
            <span className="flex items-center gap-1.5 text-status-success font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block animate-pulse" />
              {t('sheet.officialLevel')} <strong className="text-white ml-0.5">{currentLevel}</strong>
            </span>
          </div>
        </div>
        <div className="grid grid-cols-5 sm:grid-cols-10 md:grid-cols-[repeat(20,minmax(0,1fr))] gap-1.5">
          {Array.from({ length: 20 }, (_, i) => i + 1).map((lvl) => {
            const isSelected = inspectLevel === lvl;
            const isOfficial = currentLevel === lvl;
            const isPast = lvl <= currentLevel;
            const hasBoost = [5, 10, 15, 20].includes(lvl);
            const hasSkillInc = [3, 5, 7, 9, 11, 13, 15, 17, 19].includes(lvl);
            return (
              <button
                key={lvl}
                onClick={() => setInspectLevel(lvl)}
                className={`relative flex flex-col items-center justify-center p-2 rounded-xl transition-all border ${
                  isSelected
                    ? 'bg-accent text-black border-accent font-black shadow-lg scale-105 z-10'
                    : isOfficial
                    ? 'bg-status-success-bg hover:bg-status-success-bg text-status-success border-status-success-border font-bold'
                    : isPast
                    ? 'bg-elevated hover:bg-control text-white border-border-strong'
                    : 'bg-inset hover:bg-elevated text-text-muted border-border-subtle'
                }`}
              >
                <span className="text-xs">{lvl}</span>
                {isOfficial && !isSelected && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border border-black shadow" title={t('sheet.currentOfficialLevel')} />
                )}
                <div className="flex items-center space-x-0.5 mt-0.5 text-xs">
                  {hasBoost && <span title={t('sheet.attributeBoosts')}>★</span>}
                  {hasSkillInc && <span title={t('sheet.skillIncrease')}>◆</span>}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Left Column (7 cols): Selected Level Detail & Customization */}
        <div className="lg:col-span-7 space-y-2.5">
          {/* Level Header Card */}
          <div className="bg-surface border border-border-strong rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border-strong">
              <div>
                <h3 className="text-lg font-black text-white flex items-center gap-2">
                  <span>{t('sheet.levelCustomizations', { level: inspectLevel })}</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-elevated text-accent-text border border-border-strong">
                    {inspectLevel === 1 ? t('sheet.initialLevel') : t('sheet.advanceTo', { level: inspectLevel })}
                  </span>
                </h3>
                <p className="text-xs text-text-secondary mt-0.5">
                  {t('sheet.hpGained')} <strong className="text-white">+{hpStats.perLevelHp} {t('common.hp')}</strong> ({t('sheet.hpBreakdown', { classHp: hpStats.classHp, con: signed(hpStats.conMod), conShort: attributeShort(t, 'con') })}{hpBonusInfo.hasToughness ? ` + 1 ${t('sheet.toughness')}` : ''}).
                </p>
              </div>

              <div className="text-right">
                <span className="text-xs text-text-secondary block">{t('sheet.totalAtLevel')}</span>
                <span className="text-xl font-black text-accent-text">{hpStats.totalHp} {t('common.hp')}</span>
              </div>
            </div>

            {hpMode === 'roll' && inspectLevel >= 2 && (
              <div className="p-3 bg-inset border border-border-strong rounded-xl flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <Dices className="w-4 h-4 text-accent-text flex-shrink-0" />
                  <div>
                    <span className="font-bold text-white block">
                      {t('sheet.hpRollAtLevel', { die: hpStats.baseClassHp, level: inspectLevel })}
                    </span>
                    {levelData[inspectLevel]?.hpRoll === undefined && (
                      <span className="text-xs text-text-muted">
                        {t('sheet.hpRollUnrolled', { avg: hpStats.averageClassHp })}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={hpStats.baseClassHp}
                    value={levelData[inspectLevel]?.hpRoll ?? ''}
                    placeholder={String(hpStats.averageClassHp)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setLevelData(prev => {
                        const next = { ...prev };
                        if (raw === '') {
                          const { hpRoll: _removed, ...rest } = next[inspectLevel] || { level: inspectLevel, attributeBoosts: [], skillIncreases: [], feats: {} };
                          next[inspectLevel] = rest;
                        } else {
                          const parsed = Math.max(1, Math.min(hpStats.baseClassHp, Math.floor(Number(raw) || 1)));
                          next[inspectLevel] = { ...next[inspectLevel], hpRoll: parsed };
                        }
                        return next;
                      });
                    }}
                    className="w-16 px-2.5 py-1.5 rounded-lg bg-control border border-border-strong text-sm font-bold text-white text-center tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => rollHpForLevel(inspectLevel)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-black font-bold text-xs shadow transition-colors"
                  >
                    <Dices className="w-3.5 h-3.5" />
                    <span>{t('sheet.rollHpDie', { die: hpStats.baseClassHp })}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Level Discrepancy Prompt */}
            {inspectLevel > currentLevel && (
              <div className="p-3 bg-elevated border border-border-strong rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center space-x-2 text-status-info">
                  <ArrowUpCircle className="w-4 h-4 text-accent-text flex-shrink-0" />
                  <span>
                    {t('sheet.planningNotice', { level: inspectLevel, name: charName, official: currentLevel })}
                  </span>
                </div>
                <button
                  onClick={() => handleSetOfficialLevel(inspectLevel)}
                  className="px-3.5 py-1.5 bg-accent hover:bg-accent-hover text-black font-bold rounded-lg shadow whitespace-nowrap text-xs transition-colors flex-shrink-0"
                >
                  {t('sheet.makeOfficial', { level: inspectLevel })}
                </button>
              </div>
            )}

            {/* 1. Attribute Boosts at 5, 10, 15, 20 */}
            {[5, 10, 15, 20].includes(inspectLevel) && (
              <div className="p-4 bg-status-warn-bg border border-status-warn-border rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase text-accent-text flex items-center gap-1.5 tracking-wider">
                    <Star className="w-4 h-4 fill-accent" />
                    <span>{t('sheet.attributeBoostsAt', { level: inspectLevel })}</span>
                  </h4>
                  <span className="text-xs font-bold text-white">
                    {t('sheet.selectedOf4', { count: (levelData[inspectLevel]?.attributeBoosts || []).length })}
                  </span>
                </div>
                <p className="text-xs text-status-warn">
                  {t('sheet.chooseBoosts')}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                  {ALL_ATTRIBUTES.map(attr => {
                    const selected = (levelData[inspectLevel]?.attributeBoosts || []).includes(attr);
                    return (
                      <button
                        key={attr}
                        onClick={() => toggleAttributeBoost(inspectLevel, attr)}
                        className={`p-2.5 rounded-xl border text-xs flex items-center justify-between transition-all ${
                          selected
                            ? 'bg-accent text-black border-accent font-bold shadow-md'
                            : 'bg-surface hover:bg-elevated text-white border-border-strong'
                        }`}
                      >
                        <span>{attributeName(t, attr)} ({attributeShort(t, attr)})</span>
                        <span className={`text-xs px-1.5 py-0.5 rounded font-black ${
                          selected ? 'bg-black text-white' : 'bg-control text-accent-text'
                        }`}>
                          {signed(currentAttributes[attr])}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. Skill Increase at 3, 5, 7, 9, 11, 13, 15, 17, 19 */}
            {[3, 5, 7, 9, 11, 13, 15, 17, 19].includes(inspectLevel) && (
              <div className="p-4 bg-surface border border-border-strong rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase text-status-info flex items-center gap-1.5 tracking-wider">
                    <Award className="w-4 h-4" />
                    <span>{t('sheet.skillIncreaseAt', { level: inspectLevel })}</span>
                  </h4>
                  {levelData[inspectLevel]?.skillIncreases?.[0] && (
                    <button
                      onClick={() => removeLevelSkillIncrease(inspectLevel)}
                      className="text-xs text-status-danger hover:text-status-danger font-semibold"
                    >
                      {t('common.remove')}
                    </button>
                  )}
                </div>
                <p className="text-xs text-text-secondary">
                  {t('sheet.skillIncreaseHint')}
                </p>
                <select
                  value={levelData[inspectLevel]?.skillIncreases?.[0] || ''}
                  onChange={(e) => {
                    if (e.target.value) setLevelSkillIncrease(inspectLevel, e.target.value as SkillKey);
                    else removeLevelSkillIncrease(inspectLevel);
                  }}
                  className="w-full bg-elevated border border-border-strong px-3 py-2 rounded-xl text-xs text-white focus:outline-none focus:border-status-info"
                >
                  <option value="">{t('sheet.selectSkillToIncrease')}</option>
                  {ALL_SKILLS.map(s => {
                    const currentRank = skillRanks[s];
                    const levelCap = maxSkillRankForLevel(inspectLevel);
                    const atCap = currentRank >= levelCap;
                    const nextRank = Math.min(levelCap, currentRank + 1) as ProficiencyRank;
                    return (
                      <option key={s} value={s} disabled={atCap}>
                        {skillName(t, s)} ({proficiencyWithBonus(t, currentRank)}{atCap ? ` — ${t('sheet.skillAtLevelCap', { level: inspectLevel })}` : ` ➔ ${proficiencyWithBonus(t, nextRank)}`})
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* 3. Feat Slots for this Level */}
            <div className="space-y-3 pt-2">
              <h4 className="text-xs font-black uppercase text-text-secondary tracking-wider flex items-center gap-1.5">
                <Award className="w-4 h-4 text-accent-text" />
                <span>{t('sheet.featsGrantedAt', { level: inspectLevel })}</span>
              </h4>

              {(() => {
                const slots = getFeatSlotsForLevel(t, inspectLevel, selectedClass?.name || '', effectiveFreeArchetype, selectedClass?.system_json, levelData[inspectLevel]?.feats, hasVersatileHumanGeneralFeat(selectedHeritage));
                if (slots.length === 0) {
                  return (
                    <p className="text-xs text-text-muted italic p-3 bg-inset rounded-xl border border-border-subtle">
                      {t('sheet.noFeatsAtLevel')}
                    </p>
                  );
                }

                return slots.map(slot => {
                  const assignedFeat = levelData[inspectLevel]?.feats?.[slot.id];

                  if (assignedFeat) {
                    const iconSrc = resolvePf2eIcon(assignedFeat.featImg, '/assets/icons/default-icons/feat.svg');
                    return (
                      <div
                        key={slot.id}
                        className="p-3.5 bg-surface border border-text-muted rounded-xl space-y-2 shadow-md"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center space-x-3 min-w-0 flex-1">
                            <div className="w-10 h-10 rounded-lg bg-elevated border border-text-muted p-0.5 flex-shrink-0 flex items-center justify-center overflow-hidden">
                              <img
                                src={iconSrc}
                                alt=""
                                className="w-full h-full object-contain"
                                onError={(e) => {
                                  (e.target as HTMLImageElement).src = '/assets/icons/default-icons/feat.svg';
                                }}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className="text-xs uppercase font-bold text-accent-text block">
                                {slot.title}
                              </span>
                              <span className="font-bold text-sm text-white truncate block">
                                {assignedFeat.featName}
                              </span>
                              <span className="text-xs text-text-secondary">
                                {t('common.level', { level: assignedFeat.level })} • {assignedFeat.category}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center space-x-2 flex-shrink-0">
                            <button
                              onClick={() => setActiveSlotModal({
                                slotId: slot.id,
                                slotTitle: slot.title,
                                slotCategory: slot.category,
                                maxLevel: slot.maxLevel ?? inspectLevel,
                                level: inspectLevel,
                                ancestryTrait: slot.category === 'ancestry' ? (activeAncestry?.slug || 'human') : undefined,
                                ancestryName: slot.category === 'ancestry' ? (activeAncestry?.name || selectedAncestry?.name || t('common.ancestry')) : undefined
                              })}
                              className="px-3 py-1.5 bg-control hover:bg-control-hover text-white text-xs font-semibold rounded-lg border border-text-muted transition-colors"
                            >
                              {t('common.change')}
                            </button>
                            <button
                              onClick={() => handleRemoveFeatFromSlot(inspectLevel, slot.id)}
                              className="p-1.5 text-status-danger hover:text-status-danger hover:bg-status-danger-bg/40 rounded-lg transition-colors"
                              title={t('sheet.removeFeat')}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        {renderProgressionChoices(inspectLevel, slot.id, assignedFeat)}
                      </div>
                    );
                  }

                  return (
                    <div
                      key={slot.id}
                      onClick={() => setActiveSlotModal({
                        slotId: slot.id,
                        slotTitle: slot.title,
                        slotCategory: slot.category,
                        maxLevel: slot.maxLevel ?? inspectLevel,
                        level: inspectLevel,
                        ancestryTrait: slot.category === 'ancestry' ? (activeAncestry?.slug || 'human') : undefined,
                        ancestryName: slot.category === 'ancestry' ? (activeAncestry?.name || selectedAncestry?.name || t('common.ancestry')) : undefined
                      })}
                      className="p-3.5 bg-inset hover:bg-elevated border border-dashed border-border-strong hover:border-accent rounded-xl flex items-center justify-between cursor-pointer transition-all group"
                    >
                      <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 rounded-lg bg-elevated group-hover:bg-accent/20 text-text-secondary group-hover:text-accent-text flex items-center justify-center transition-colors">
                          <Plus className="w-5 h-5" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-white group-hover:text-accent-text transition-colors block">
                            {slot.title}
                          </span>
                          <span className="text-xs text-text-muted">
                            {t('sheet.clickToSearchFeats')}
                          </span>
                        </div>
                      </div>

                      <span className="text-xs font-semibold px-3 py-1 rounded-lg bg-elevated text-text-primary group-hover:bg-accent group-hover:text-black transition-colors">
                        {t('sheet.chooseFeat')}
                      </span>
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          {/* Level 1 Initial Trained Skills Selection if inspecting Level 1 */}
          {inspectLevel === 1 && (
            <div className="bg-surface border border-border-strong rounded-2xl p-5 shadow-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-black uppercase text-text-secondary tracking-wider flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-accent-text" />
                  <span>{t('sheet.initialTrainedSkills')}</span>
                </h4>
                {selectedClass && (
                  <span className="text-xs font-semibold text-accent-text tabular-nums">
                    {t('sheet.initialSkillsBudget', {
                      expected: initialSkillBudget.autoTrained.length + initialSkillBudget.freeBudget,
                      selected: new Set([...initialTrainedSkills, ...(initialOrderSkill ? [initialOrderSkill] : [])]).size
                    })}
                  </span>
                )}
              </div>
              <p className="text-xs text-text-secondary">
                {t('sheet.initialTrainedSkillsHint')}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {ALL_SKILLS.map(s => {
                  const trained = initialTrainedSkills.has(s) || s === initialOrderSkill;
                  const isFromBg = initialSkillBudget.bgFixed.includes(s);
                  const isFromClass = initialSkillBudget.classFixed.includes(s);
                  return (
                    <button
                      key={s}
                      onClick={() => { if (s !== initialOrderSkill) toggleInitialTrainedSkill(s); }}
                      title={isFromBg || isFromClass ? t('sheet.initialSkillsFixedHint', { source: [isFromBg ? t('creator.skillsSourceBg') : '', isFromClass ? t('creator.skillsSourceClass') : ''].filter(Boolean).join(' + ') }) : undefined}
                      className={`p-2 rounded-lg text-xs font-semibold border flex items-center justify-between transition-all ${
                        trained
                          ? 'bg-elevated text-status-info border-status-info-border'
                          : 'bg-inset text-text-muted border-border-subtle hover:text-white'
                      }`}
                    >
                      <span className="truncate">{skillName(t, s)}</span>
                      <span className="text-xs flex-shrink-0 ml-1">
                        {isFromBg || isFromClass ? `${trained ? t('prof.1') : '—'} ★` : (trained ? t('prof.1') : '—')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Column (5 cols): Live Skills Matrix & Feats Summary */}
        <div className="lg:col-span-5 space-y-2.5">
          {/* Attributes Matrix at inspectLevel */}
          <div className="bg-surface border border-border-strong rounded-2xl p-4 shadow-xl space-y-3">
            <h4 className="text-xs font-black uppercase text-text-secondary tracking-wider flex items-center justify-between">
              <span>{t('sheet.attributesAt', { level: inspectLevel })}</span>
              <span className="text-xs text-accent-text">{t('sheet.currentModifier')}</span>
            </h4>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              {ALL_ATTRIBUTES.map(attr => {
                const mod = currentAttributes[attr];
                const isPartial = partialAttributes[attr];
                const score = 10 + mod * 2 + (isPartial ? 1 : 0);
                return (
                  <div key={attr} className="bg-inset border border-border-strong rounded-xl p-2.5">
                    <span className="text-xs uppercase font-bold text-text-secondary block">{attributeShort(t, attr)}</span>
                    <span className="text-lg font-black text-white">
                      {mod >= 0 ? `+${mod}` : mod}
                      {isPartial && <span className="text-xs text-accent-text ml-0.5" title="Partial boost (+4+)">*</span>}
                    </span>
                    <span className="text-xs text-text-muted block">({score})</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Rolled HP Dice List by Level (when hpMode === 'roll') */}
          {hpMode === 'roll' && (() => {
            const maxRollLvl = Math.max(currentLevel, inspectLevel, 2);
            const rollLevels = Array.from({ length: maxRollLvl - 1 }, (_, i) => i + 2);
            const hasPending = rollLevels.some(l => levelData[l]?.hpRoll === undefined);
            return (
              <div className="bg-surface border border-border-strong rounded-2xl p-4 shadow-xl space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-black uppercase text-text-secondary tracking-wider flex items-center gap-1.5">
                    <Dices className="w-4 h-4 text-accent-text" />
                    <span>{t('sheet.rolledHpHistory', { max: maxRollLvl })}</span>
                  </h4>
                  {hasPending && (
                    <button
                      type="button"
                      onClick={() => {
                        setLevelData(prev => {
                          const next = { ...prev };
                          for (const l of rollLevels) {
                            if (next[l]?.hpRoll === undefined) {
                              next[l] = { ...next[l], hpRoll: Math.floor(Math.random() * hpStats.baseClassHp) + 1 };
                            }
                          }
                          return next;
                        });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-accent hover:bg-accent-hover text-black font-bold text-xs transition-colors"
                    >
                      {t('sheet.rollPendingHp')}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-[200px] overflow-y-auto pr-1">
                  {rollLevels.map(l => {
                    const roll = levelData[l]?.hpRoll;
                    return (
                      <div
                        key={l}
                        className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs ${
                          l === inspectLevel
                            ? 'bg-elevated border-accent'
                            : 'bg-inset border-border-subtle'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setInspectLevel(l)}
                          className="font-bold text-text-secondary hover:text-white text-left"
                        >
                          {t('common.levelShort', { level: l })}
                        </button>
                        <div className="flex items-center gap-1.5">
                          <span className={`font-black tabular-nums ${roll !== undefined ? 'text-accent-text' : 'text-text-muted text-xs'}`}>
                            {roll !== undefined ? roll : t('sheet.hpRollAvgBadge', { avg: hpStats.averageClassHp })}
                          </span>
                          <button
                            type="button"
                            onClick={() => rollHpForLevel(l)}
                            title={t('sheet.rollHpDie', { die: hpStats.baseClassHp })}
                            className="p-1 rounded bg-control hover:bg-control-hover text-accent-text transition-colors"
                          >
                            <Dices className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Full Skills Table (16 Perícias) */}
          <div className="bg-surface border border-border-strong rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black uppercase text-text-secondary tracking-wider flex items-center gap-1.5">
                <Award className="w-4 h-4 text-accent-text" />
                <span>{t('sheet.skillsAt', { level: inspectLevel })}</span>
              </h4>
              <span className="text-xs text-text-secondary">
                {t('sheet.bonusFormula')}
              </span>
            </div>

            <div className="space-y-1 max-h-[380px] overflow-y-auto pr-1">
              {ALL_SKILLS.map(s => {
                const info = SKILL_INFO[s];
                const rank = skillRanks[s];
                const attrMod = currentAttributes[info.attribute] || 0;
                const profBonus = getProficiencyBonus(rank, inspectLevel);
                const total = attrMod + profBonus;

                return (
                  <div
                    key={s}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-inset hover:bg-surface border border-border-subtle text-xs transition-colors"
                  >
                    <div className="flex items-center space-x-1.5 min-w-0 flex-1">
                      <span className="font-semibold text-white truncate">{skillName(t, s)}</span>
                      <span className="text-xs text-text-muted uppercase flex-shrink-0">({attributeShort(t, info.attribute)})</span>
                    </div>

                    <div className="flex items-center space-x-2 flex-shrink-0">
                      <ProficiencySelector label={t('sheet.proficiencyIn', { skill: skillName(t, s) })} value={rank} onChange={value => setSkillRank(inspectLevel, s, value)} />
                      <span className="font-black text-sm text-white w-7 text-right tabular-nums">
                        {total >= 0 ? `+${total}` : total}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Specific Lore Skills (editable with TEML) */}
            <div className="pt-3 border-t border-border-strong space-y-2.5">
              <h5 className="text-xs font-black uppercase text-text-secondary tracking-wider flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-accent-text" />
                <span>{t('sheet.loreSkills')}</span>
              </h5>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newLoreName}
                  onChange={e => setNewLoreName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addLoreSkill(); } }}
                  placeholder={t('sheet.lorePlaceholder')}
                  className="flex-1 min-w-0 bg-inset border border-border-strong rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-text-muted focus:outline-none focus:border-accent"
                />
                <button
                  type="button"
                  onClick={addLoreSkill}
                  disabled={!newLoreName.trim()}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-50 text-black font-bold text-xs whitespace-nowrap transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('sheet.addLore')}</span>
                </button>
              </div>
              {loreSkills.length > 0 && (
                <div className="space-y-1 max-h-[200px] overflow-y-auto pr-1">
                  {loreSkills.map(lore => {
                    const intMod = currentAttributes.int || 0;
                    const profBonus = getProficiencyBonus(lore.rank, inspectLevel);
                    const total = intMod + profBonus;
                    return (
                      <div
                        key={lore.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-inset border border-border-subtle text-xs"
                      >
                        <div className="flex items-center space-x-1.5 min-w-0 flex-1">
                          {lore.id === 'lore_scout_terrain' ? <input aria-label={t('sheet.scoutTerrainLore')} placeholder={t('sheet.scoutTerrainLore')} value={lore.name} onChange={event => setLoreSkills(previous => previous.map(item => item.id === lore.id ? { ...item, name: event.target.value } : item))} className="min-w-0 w-full bg-control rounded px-2 py-1 text-white" /> : <span className="font-semibold text-white truncate">{lore.name}</span>}
                          <span className="text-xs text-text-muted uppercase flex-shrink-0">({attributeShort(t, 'int')})</span>
                        </div>
                        <div className="flex items-center space-x-2 flex-shrink-0">
                          <ProficiencySelector
                            label={t('sheet.proficiencyIn', { skill: lore.name })}
                            value={lore.rank}
                            onChange={rank => updateLoreRank(lore.id, rank)}
                          />
                          <span className="font-black text-sm text-white w-7 text-right tabular-nums">
                            {signed(total)}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeLoreSkill(lore.id)}
                            title={t('sheet.removeLore', { name: lore.name })}
                            aria-label={t('sheet.removeLore', { name: lore.name })}
                            className="p-1 rounded text-text-muted hover:text-status-danger hover:bg-status-danger-bg/40 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Active Feats Cumulative Summary */}
          <div className="bg-surface border border-border-strong rounded-2xl p-4 shadow-xl space-y-3">
            <h4 className="text-xs font-black uppercase text-text-secondary tracking-wider flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-accent-text" />
              <span>{t('sheet.featsAcquiredUntil', { level: inspectLevel })}</span>
            </h4>

            {(() => {
              const acquired: { level: number; feat: FeatSelectionRecord; slotKey: string }[] = [];
              for (let l = 1; l <= inspectLevel; l++) {
                const feats = levelData[l]?.feats || {};
                Object.entries(feats).forEach(([slotKey, feat]) => {
                  if (slotKey !== `order_explorer_${l}`) acquired.push({ level: l, feat, slotKey });
                });
              }

              choiceResolution?.grants.filter(grant => grant.level <= inspectLevel).forEach(grant => {
                acquired.push({ level: grant.level, feat: grant.feat, slotKey: grant.slot });
              });
              acquired.sort((left, right) => left.level - right.level);

              if (acquired.length === 0) {
                return (
                  <p className="text-xs text-text-muted italic p-3 text-center">
                    {t('sheet.noFeatsSelectedUntil', { level: inspectLevel })}
                  </p>
                );
              }

              return (
                <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
                  {acquired.map(({ level, feat, slotKey }) => {
                    const icon = resolvePf2eIcon(feat.featImg, '/assets/icons/default-icons/feat.svg');
                    return (
                      <div
                        key={`${level}_${slotKey}`}
                        className="p-2 rounded-lg bg-inset border border-border-subtle flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center space-x-2 min-w-0 flex-1">
                          <img src={icon} alt="" className="w-6 h-6 rounded bg-elevated p-0.5 object-contain flex-shrink-0" />
                          <span className="font-semibold text-white truncate">{feat.featName}</span>
                        </div>
                        <span className="text-xs text-accent-text font-bold px-1.5 py-0.5 rounded bg-elevated ml-2 flex-shrink-0">
                          {t('common.levelShort', { level })}
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
        </div>
      )}
        </div>
      </div>

      {/* Feat Picker Dialog Modal */}
      {activeSlotModal && (
        <FeatPickerModal
          {...orderContextAt(activeSlotModal.level, activeSlotModal.slotId)}
          slotTitle={activeSlotModal.slotTitle}
          slotCategory={activeSlotModal.slotCategory}
          maxLevel={activeSlotModal.maxLevel}
          characterLevel={activeLevel}
          ruleAttributes={computeAttributesAtLevel(baseAttributes, levelData, activeSlotModal.level).mods}
          ruleSkills={(() => {
            const ranks = Object.fromEntries(ALL_SKILLS.map(skill => [skill, initialTrainedSkills.has(skill) ? 1 : 0])) as Record<SkillKey, ProficiencyRank>;
            if (initialOrderSkill) ranks[initialOrderSkill] = Math.max(ranks[initialOrderSkill], 1) as ProficiencyRank;
            for (let level = 1; level <= activeSlotModal.level; level++) {
              if (choiceResolution) {
                choiceResolution.featsAt(activeSlotModal.level, activeSlotModal.slotId)
                  .filter(source => source.level === level).forEach(source => applyFeatSkillEffects(source.feat, ranks));
              } else {
                Object.entries(levelData[level]?.feats || {}).forEach(([slot, feat]) => {
                  if (slot !== `order_explorer_${level}` && (level !== activeSlotModal.level || slot !== activeSlotModal.slotId)) applyFeatSkillEffects(feat, ranks);
                });
              }
              (levelData[level]?.skillIncreases || []).forEach(skill => {
                const cap = maxSkillRankForLevel(level);
                if (ranks[skill] < cap) ranks[skill] = (ranks[skill] + 1) as ProficiencyRank;
              });
              Object.entries(levelData[level]?.skillRankOverrides || {}).forEach(([skill, rank]) => { if (rank !== undefined) ranks[skill as SkillKey] = rank; });
            }
            return ranks;
          })()}
          existingFeats={choiceResolution
            ? choiceResolution.featsAt(activeSlotModal.level, activeSlotModal.slotId).map(source => ({ ...source.feat, takenAt: source.level }))
            : Object.entries(levelData).flatMap(([key, data]) => Object.entries(data.feats || {})
                .filter(([slot]) => slot !== `order_explorer_${key}` && !(Number(key) === activeSlotModal.level && slot === activeSlotModal.slotId))
                .map(([, feat]) => ({ ...feat, takenAt: Number(key) }))).filter(feat => feat.takenAt <= activeSlotModal.level)}
          selectedFeatId={levelData[activeSlotModal.level]?.feats?.[activeSlotModal.slotId]?.featId}
          ancestryTrait={activeSlotModal.ancestryTrait}
          ancestryName={activeSlotModal.ancestryName}
          characterClass={selectedClass}
          heritageName={selectedHeritage?.name || ''}
          extraAncestryTraits={getHeritageExtraTraits(selectedHeritage)}
          onSelectFeat={handleSelectFeatForSlot}
          onClose={() => setActiveSlotModal(null)}
        />
      )}
      {isPortraitPickerOpen && (
        <PortraitPickerModal
          currentPortrait={portrait}
          characterAncestry={selectedAncestry?.name}
          onSelect={setPortrait}
          onClose={() => setIsPortraitPickerOpen(false)}
        />
      )}
      {saveErrorMsg && (
        <ConfirmDialog
          title={t('common.save')}
          message={saveErrorMsg}
          variant="alert"
          onCancel={() => setSaveErrorMsg(null)}
          onConfirm={() => setSaveErrorMsg(null)}
        />
      )}
      {checkRoll && (
        <DiceRollerModal
          initialFormula={checkRoll.formula}
          initialLabel={checkRoll.label}
          autoRoll
          onClose={() => setCheckRoll(null)}
        />
      )}
    </div>
  );
};
