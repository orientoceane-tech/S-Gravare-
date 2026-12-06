import {
  GEM_META,
  INITIAL_CHAT_MESSAGES,
  INITIAL_QUESTS,
  MERCENARIES,
  TITAN_SETS_META,
  WAR_MOUNTS,
  ensureDailyQuests,
  generateEquipmentItem,
  todayKey,
} from '../data/content';
import {
  CLASSES,
  LINEAGES,
  getArenaRank,
  normalizeGenderId,
  normalizeLineageId,
} from '../data/loreAndClasses';
import { getHeroById, resolveHeroFromLegacy } from '../data/heroes';
import { CAPS, MAX_HERO_LEVEL, xpForNextLevel as xpCurve } from './progression';
import { repairItemIntegrity } from './itemIntegrity';
import { awakeningBonusPct, getRelicClass, relicDisplayName } from '../data/crystals';
import { SAVE_VERSION, getSaveVersion, migrateSave, type VersionedSave } from './saveMigration';
import {
  ClassId,
  ComputedStats,
  EquipmentItem,
  GameSaveState,
  GemColor,
  GenderId,
  LineageId,
  OwnedMercenary,
  OwnedMount,
  TitanSetId,
} from '../types/game';

export const STORAGE_KEY = 'couronne_obsidienne_s_gravare_v1';

// La courbe d'expérience et le plafond de niveau vivent dans progression.ts
export { xpForNextLevel };
const xpForNextLevel = (level: number) => xpCurve(level);

export function getItemEffectiveStats(item: EquipmentItem) {
  const refineMult = 1 + item.refineLevel * 0.12;
  // L'Éveil (cristaux) ne double pas le raffinage : +2 %/palier, +20 % au max,
  // et +15 % supplémentaire à la Transcendance (Éveil X). L'essentiel de
  // l'Éveil se joue sur les classes de relique, pas sur les stats.
  const awakenMult = 1 + awakeningBonusPct(item.awakening || 0) / 100;
  const mult = refineMult * awakenMult;
  return {
    atk: Math.round(item.atk * mult),
    hp: Math.round(item.hp * mult),
    def: Math.round(item.def * mult),
    crit: Number((item.crit * (1 + item.refineLevel * 0.05) * awakenMult).toFixed(1)),
  };
}

/** Nom affiché d'une pièce, classe de relique incluse (ex. « Lame de Skarn Résonante »). */
export function getItemDisplayName(item: EquipmentItem): string {
  return relicDisplayName(item.name, item.awakening || 0);
}

export function getItemPower(item: EquipmentItem): number {
  const s = getItemEffectiveStats(item);
  return Math.round(s.atk * 3.2 + s.hp * 0.35 + s.def * 2.5 + s.crit * 8);
}

export function parseGemKey(key: string): { color: GemColor; tier: number } | null {
  const [color, tierStr] = key.split('_');
  const tier = Number(tierStr);
  if (
    (color === 'ruby' || color === 'emerald' || color === 'sapphire' || color === 'amethyst') &&
    tier >= 1 &&
    tier <= 5
  ) {
    return { color, tier };
  }
  return null;
}

export function getGemBonusValue(color: GemColor, tier: number): number {
  const base = GEM_META[color].perTierValue;
  return Math.round(base * Math.pow(1.75, tier - 1));
}

export function getMercenaryStats(owned: OwnedMercenary) {
  const def = MERCENARIES.find((m) => m.id === owned.id);
  if (!def) return { atk: 20, hp: 150, def: 10, power: 100 };
  const lvlMult = 1 + (owned.level - 1) * 0.18;
  const starMult = 1 + (owned.stars - 1) * 0.28;
  const atk = Math.round(def.baseAtk * lvlMult * starMult);
  const hp = Math.round(def.baseHp * lvlMult * starMult);
  const armor = Math.round(def.baseDef * lvlMult * starMult);
  const power = Math.round(atk * 2.8 + hp * 0.3 + armor * 2.0);
  return { atk, hp, def: armor, power };
}

export function getMountEffectiveStats(owned: OwnedMount) {
  const def = WAR_MOUNTS.find((m) => m.id === owned.id);
  if (!def) return { atk: 0, hp: 0, def: 0, crit: 0, power: 0 };
  const mult = (1 + (owned.level - 1) * 0.16) * (1 + (owned.stars - 1) * 0.25);
  const atk = Math.round(def.baseAtkBonus * mult);
  const hp = Math.round(def.baseHpBonus * mult);
  const armor = Math.round(def.baseDefBonus * mult);
  const crit = Number((def.baseCritBonus * (1 + (owned.stars - 1) * 0.15)).toFixed(1));
  const power = Math.round(atk * 3.2 + hp * 0.35 + armor * 2.5 + crit * 8);
  return { atk, hp, def: armor, crit, power };
}

export function getMoralTitle(state: GameSaveState): string | null {
  const pur = state.purityPoints || 0;
  const cor = state.corruptionPoints || 0;
  if (pur === 0 && cor === 0) return null;
  if (pur > cor) return '☀️ Porteur de l’Aube Pure';
  if (cor > pur) return '🌑 Seigneur dévoreur d’Éclats';
  return '⚖️ Arbitre du Crépuscule';
}

/**
 * Plafond de la Bénédiction de Bannière (CORRECTIF C1).
 *
 * Valeur unique, partagée par le calcul des statistiques et par l'affichage
 * de `ClanTavernView`. Les deux lisent la MÊME constante via
 * `getClanBonusPct`, donc l'écran ne peut plus annoncer un bonus différent
 * de celui réellement appliqué.
 */
export const CLAN_BONUS_MAX_PCT = 10;

/**
 * Bonus de clan effectivement appliqué, en pourcentage.
 *
 * Règle : +4 % de base, +2 % par niveau, plafonné à +10 %.
 * Aucun clan (nom vide) → 0 %.
 *
 * Le calcul reste robuste : `Number.isFinite` écarte `undefined`, `null`,
 * `NaN` et l'infini. Une valeur invalide donne 0 %, jamais `NaN` — qui
 * aurait contaminé ATK, PV et DEF.
 */
export function getClanBonusPct(
  state: Pick<GameSaveState, 'clanName' | 'clanLevel'>
): number {
  if (!state.clanName) return 0;
  const rawLevel = Number.isFinite(state.clanLevel) ? state.clanLevel : 0;
  const rawPct = 4 + rawLevel * 2;
  return Math.min(CLAN_BONUS_MAX_PCT, Math.max(0, rawPct));
}

/* ------------------------------------------------------------------ */
/* F1 — PLAFONDS DE L'ALIGNEMENT MORAL                                */
/*                                                                    */
/* Ces plafonds valent EFFET, pas STOCK. Les points que les joueurs   */
/* ont acquis restent intacts, affichés et sauvegardés tels quels.    */
/*                                                                    */
/* Plafonds calés sur le contenu réel, jamais sur une valeur inventée */
/* pour brider la progression :                                       */
/*  • 5 étapes à boss d'acte (c1_s3 … c5_s3) — les seules qui          */
/*    accordent un point d'alignement, une seule fois chacune ;        */
/*  • à +4 % de PV par point, 5 points max font +20 % au total, soit   */
/*    exactement deux points de citadelle — volontairement modeste ;  */
/*  • à +5 % de Force par point, 5 points max font +25 %.              */
/*                                                                    */
/* Un joueur honnête ne peut donc jamais être atteint par ces bornes. */
/* ------------------------------------------------------------------ */
export const MORAL_POINTS_MAX = 5;
export const MORAL_PURITY_MAX_PCT = MORAL_POINTS_MAX * 4;
export const MORAL_CORRUPTION_MAX_PCT = MORAL_POINTS_MAX * 5;
export const MORAL_CRIT_MAX_PCT = MORAL_POINTS_MAX * 1.5;

/** Points d'alignement effectivement pris en compte (stock conservé). */
function clampedMoralPoints(raw: unknown): number {
  const value = Number.isFinite(raw) ? (raw as number) : 0;
  return Math.min(MORAL_POINTS_MAX, Math.max(0, Math.floor(value)));
}

/** Bonus de PV apporté par la Pureté, en pourcentage. Plafonné. */
export function getPurityBonusPct(purityPoints: unknown): number {
  return clampedMoralPoints(purityPoints) * 4;
}

/** Bonus de Force apporté par la Corruption, en pourcentage. Plafonné. */
export function getCorruptionBonusPct(corruptionPoints: unknown): number {
  return clampedMoralPoints(corruptionPoints) * 5;
}

/** Bonus de critique apporté par la Corruption, en pourcentage. Plafonné. */
export function getCorruptionCritPct(corruptionPoints: unknown): number {
  return clampedMoralPoints(corruptionPoints) * 1.5;
}

/**
 * Niveau de bâtiment de Citadelle effectivement pris en compte.
 *
 * `handleUpgradeCitadelBuilding` refuse déjà au-delà de
 * `CAPS.citadelBuilding` (15), mais cette vérification vit dans le
 * handler : elle protège l'interface, pas le moteur. Un `save_json`
 * modifié pouvait donc porter `level: 999` et donner +4 000 % de PV.
 *
 * On borne ici à la même constante, pour que la règle du jeu et le
 * calcul ne puissent pas diverger.
 */
function clampedBuildingLevel(raw: unknown): number {
  const value = Number.isFinite(raw) ? (raw as number) : 1;
  return Math.min(CAPS.citadelBuilding, Math.max(0, Math.floor(value)));
}

/** Raccourci de lecture d'un niveau de bâtiment, borné. */
function buildingLevel(
  buildings: GameSaveState['citadelBuildings'],
  id: string,
  fallback = 1
): number {
  const found = buildings.find((b) => b.id === id);
  if (!found) return fallback;
  return clampedBuildingLevel(found.level);
}

export function computeHeroStats(state: GameSaveState): ComputedStats {
  const cls = CLASSES[state.classId] || CLASSES.executeur;
  // Les neuf héros possèdent leurs propres valeurs de base ; on retombe
  // sur la classe historique pour toute sauvegarde non encore convertie.
  const hero = state.heroId ? getHeroById(state.heroId) : null;
  const base = hero ? hero.baseStats : cls.baseStats;
  const lin = LINEAGES[normalizeLineageId(state.lineage)];
  const arenaRank = getArenaRank(state.honor);

  const lvlFactor = 1 + (state.level - 1) * 0.19;

  // Base class + level
  let rawAtk = base.atk * lvlFactor;
  let rawHp = base.hp * lvlFactor;
  let rawDef = base.def * lvlFactor;
  let rawCrit = base.crit;

  // Training Hall permanent flat additions
  rawAtk += state.training.atkLevel * 6;
  rawHp += state.training.hpLevel * 38;
  rawDef += state.training.defLevel * 4;
  rawCrit += state.training.critLevel * 0.75;

  // Equipped items (8 slots) + Set piece counting
  const setCounts: Record<TitanSetId, number> = {
    gorgoroth: 0,
    seraphine: 0,
    malakor: 0,
  };

  Object.values(state.equipped).forEach((item) => {
    if (!item) return;
    const eff = getItemEffectiveStats(item);
    rawAtk += eff.atk;
    rawHp += eff.hp;
    rawDef += eff.def;
    rawCrit += eff.crit;
    if (item.setId) {
      // Classe « Résonante » (Éveil VI) : la pièce compte double en panoplie.
      const cls = getRelicClass(item.awakening || 0);
      setCounts[item.setId] += cls.doubleSetCount ? 2 : 1;
    }
  });

  // Socketed Runic Gems across 8 slots
  Object.values(state.socketedGems || {}).forEach((gemKey) => {
    if (!gemKey) return;
    const parsed = parseGemKey(gemKey);
    if (!parsed) return;
    const val = getGemBonusValue(parsed.color, parsed.tier);
    if (parsed.color === 'ruby') rawAtk += val;
    else if (parsed.color === 'emerald') rawHp += val;
    else if (parsed.color === 'sapphire') rawDef += val;
    else if (parsed.color === 'amethyst') rawCrit += val;
  });

  // Active War Mount flat bonuses
  let mountPower = 0;
  if (state.activeMountId) {
    const activeMount = (state.mounts || []).find((m) => m.id === state.activeMountId);
    if (activeMount) {
      const ms = getMountEffectiveStats(activeMount);
      rawAtk += ms.atk;
      rawHp += ms.hp;
      rawDef += ms.def;
      rawCrit += ms.crit;
      mountPower = ms.power;
    }
  }

  // Titan Set Percentage Bonuses
  let setAtkPct = 0;
  let setHpPct = 0;
  let setDefPct = 0;
  let setCritFlat = 0;
  const activeSets: { setId: TitanSetId; count: number; name: string }[] = [];

  (Object.keys(setCounts) as TitanSetId[]).forEach((sid) => {
    const c = setCounts[sid];
    if (c >= 2) {
      activeSets.push({ setId: sid, count: c, name: TITAN_SETS_META[sid].name });
      if (sid === 'gorgoroth') {
        setDefPct += 12;
        setHpPct += 10;
        if (c >= 4) setAtkPct += 20;
      } else if (sid === 'seraphine') {
        setCritFlat += 6;
        setAtkPct += 10;
        if (c >= 4) setAtkPct += 22;
      } else if (sid === 'malakor') {
        setAtkPct += 15;
        if (c >= 4) {
          setAtkPct += 30;
          setCritFlat += 10;
        }
      }
    }
  });

  // Moral Shard Alignment & Throne King Buff
  /*
   * F1 — voie B : les points d'alignement étaient utilisés bruts.
   *
   * `purityPoints` et `corruptionPoints` viennent de la sauvegarde, donc
   * modifiables (faille F1). Sans borne, écrire `purityPoints: 500`
   * donnait +2 000 % de PV, et `corruptionPoints: 1000` +5 000 % de Force.
   *
   * On borne l'EFFET, jamais le stock : les points acquis restent
   * affichés et enregistrés tels quels. Seul le bonus appliqué est
   * plafonné, comme C1 l'a fait pour la bénédiction de clan.
   */
  const purityPct = getPurityBonusPct(state.purityPoints);
  const corruptAtkPct = getCorruptionBonusPct(state.corruptionPoints);
  const corruptCrit = getCorruptionCritPct(state.corruptionPoints);
  const thronePct = state.isThroneKing ? 10 : 0;

  // Citadel percentage bonuses
  // F1 — niveaux bornés à CAPS.citadelBuilding (15), le plafond du jeu.
  const keepLvl = buildingLevel(state.citadelBuildings, 'keep');
  const barracksLvl = buildingLevel(state.citadelBuildings, 'barracks');
  const altarLvl = buildingLevel(state.citadelBuildings, 'altar');

  /*
   * Bénédiction de Bannière — CORRECTIF C1.
   *
   * `clanLevel` vient de la sauvegarde du joueur, elle-même modifiable
   * (faille F1). Sans borne, une contribution gonflée donnait un niveau
   * arbitraire : contribution 300 000 → niveau 1 001 → +2 006 % de Force,
   * de PV **et** d'Armure, appliqués dans tous les modes de jeu.
   *
   * Le bonus est désormais plafonné à +10 %, quelle que soit la valeur
   * enregistrée. La progression historique du clan n'est pas touchée :
   * `clanLevel` et `clanContribution` restent écrits et affichés tels
   * quels. Seul le bonus effectivement appliqué est borné.
   *
   * Robustesse : `Number.isFinite` écarte `undefined`, `null`, `NaN` et
   * l'infini venus d'une sauvegarde ancienne ou corrompue. Une valeur
   * invalide retombe sur 0 %, et non sur `NaN` — qui aurait propagé
   * `NaN` dans ATK, PV et DEF, et rendu le héros incalculable.
   */
  const clanPct = getClanBonusPct(state);

  const totalAtkMult =
    1 +
    (lin.bonuses.atkPct +
      arenaRank.bonusAtkPct +
      altarLvl * 4 +
      clanPct +
      setAtkPct +
      corruptAtkPct +
      thronePct) /
      100;
  const totalHpMult =
    1 + (lin.bonuses.hpPct + keepLvl * 4 + clanPct + setHpPct + purityPct + thronePct) / 100;
  const totalDefMult =
    1 + (lin.bonuses.defPct + barracksLvl * 4 + clanPct + setDefPct + purityPct) / 100;

  const atk = Math.round(rawAtk * totalAtkMult);
  const maxHp = Math.round(rawHp * totalHpMult);
  const def = Math.round(rawDef * totalDefMult);
  const crit = Math.min(
    80,
    Number((rawCrit + lin.bonuses.critPct + setCritFlat + corruptCrit).toFixed(1))
  );

  const deployedMercs = state.mercenaries.filter((m) => m.deployed);
  const mercPower = deployedMercs.reduce((sum, m) => sum + getMercenaryStats(m).power, 0);

  const heroPower = Math.round(atk * 3.2 + maxHp * 0.36 + def * 2.6 + crit * 7);

  return {
    atk,
    maxHp,
    def,
    crit,
    mercPower,
    mountPower,
    activeSets,
    power: heroPower + mercPower,
  };
}

export function createBlankSaveState(): GameSaveState {
  const now = Date.now();
  return {
    saveVersion: SAVE_VERSION,
    saveUpdatedAt: now,
    created: false,
    heroName: '',
    lineage: 'humain',
    gender: 'homme',
    classId: 'executeur',
    heroId: 'demon_ranger',
    level: 1,
    xp: 0,
    silver: 600,
    rubies: 75,
    soulShards: 40,
    energy: 60,
    maxEnergy: 60,
    lastEnergyTick: now,
    soundEnabled: true,
    purityPoints: 0,
    corruptionPoints: 0,
    decidedBossShards: [],
    training: {
      atkLevel: 0,
      hpLevel: 0,
      defLevel: 0,
      critLevel: 0,
    },
    equipped: {},
    inventory: [],
    gemsInventory: {
      ruby_1: 2,
      emerald_1: 1,
      sapphire_1: 1,
    },
    socketedGems: {},
    crystalInventory: { crystal_fer: 6, crystal_acier: 2 },
    mercenaries: [
      {
        id: 'merc_lyra',
        level: 1,
        stars: 1,
        deployed: true,
      },
    ],
    mythicMercenaries: [],
    mythicEquipment: {},
    mounts: [
      {
        id: 'mount_ashwolf',
        level: 1,
        stars: 1,
      },
    ],
    activeMountId: 'mount_ashwolf',
    clearedStages: [],
    nightmareClearedStages: [],
    honor: 50,
    arenaWins: 0,
    arenaStreak: 0,
    defenseLogs: [
      {
        id: 'def_init_1',
        attackerName: 'Malrik Cœur-Cendre',
        attackerClan: 'NOIR',
        attackerLineage: 'demon',
        attackerGender: 'homme',
        attackerClass: 'executeur',
        attackerLevel: 1,
        attackerPower: 210,
        wonDefense: false,
        revenged: false,
        timestamp: 'Il y a 12 min',
      },
    ],
    isThroneKing: false,
    throneKingName: 'Archonte Vorgath',
    throneKingClan: 'NOIR',
    throneKingPower: 520,
    throneStoredRubies: 0,
    worldBossHp: 250000,
    worldBossMaxHp: 250000,
    worldBossTotalDmgDealt: 0,
    worldBossAttacksToday: 0,
    pitFloor: 1,
    citadelBuildings: [
      { id: 'keep', level: 1 },
      { id: 'mine', level: 1 },
      { id: 'soulwell', level: 1 },
      { id: 'barracks', level: 1 },
      { id: 'altar', level: 1 },
    ],
    citadelStoredSilver: 180,
    citadelStoredShards: 6,
    lastCitadelTick: now,
    raidsWon: 0,
    clanName: 'Légion du Soleil Noir',
    clanTag: 'NOIR',
    clanLevel: 1,
    clanContribution: 100,
    chatLog: INITIAL_CHAT_MESSAGES,
    quests: [...INITIAL_QUESTS, ...ensureDailyQuests([])],
    dailyQuestDay: todayKey(),
  };
}

export function initializeHeroSave(
  heroName: string,
  lineage: LineageId,
  classId: ClassId,
  gender: GenderId = 'homme',
  heroId?: string
): GameSaveState {
  const base = createBlankSaveState();
  const resolvedHeroId = heroId || resolveHeroFromLegacy(lineage, classId).id;
  // Reliques propres au héros choisi : plus d'objet partagé entre héros.
  // Qualité de départ volontairement modeste : ordinaire et peu commune.
  const starterWeapon = generateEquipmentItem(1, 'green', 'weapon', resolvedHeroId);
  const starterArmor = generateEquipmentItem(1, 'white', 'armor', resolvedHeroId);
  const starterRing = generateEquipmentItem(1, 'white', 'ring', resolvedHeroId);

  return {
    ...base,
    created: true,
    heroId: resolvedHeroId,
    heroName: heroName.trim() || (gender === 'femme' ? 'Sélène' : 'Aethelgard'),
    lineage: normalizeLineageId(lineage),
    gender: normalizeGenderId(gender),
    classId,
    equipped: {
      weapon: starterWeapon,
      armor: starterArmor,
      ring: starterRing,
    },
    inventory: [generateEquipmentItem(1, 'white', 'helm', resolvedHeroId)],
  };
}

/**
 * Charge une sauvegarde dans la version courante du format.
 *
 * Deux responsabilités bien séparées :
 *   1. `migrateSave` (saveMigration.ts) gère les VERSIONS du format.
 *   2. cette fonction garantit la STRUCTURE (champs manquants, valeurs saines).
 *
 * L'ordre compte : on migre d'abord, puis on complète. Une sauvegarde ancienne
 * et une sauvegarde récente finissent ainsi dans exactement le même état.
 */
export function upgradeLegacySave(raw: Partial<GameSaveState>): GameSaveState {
  const state = upgradeLegacySaveRaw(raw);
  const report = repairItemIntegrity(state);
  return report.changed ? (report.state as GameSaveState) : state;
}

/**
 * Étape interne : migration + valeurs par défaut, SANS réparation d'intégrité.
 * Utilisée uniquement par `upgradeLegacySave`, qui ajoute la réparation.
 */
function upgradeLegacySaveRaw(parsed: Partial<GameSaveState>): GameSaveState {
  const migration = migrateSave(parsed as VersionedSave);
  const current = migration.save as Partial<GameSaveState>;
  const defaults = createBlankSaveState();
  // Toutes les lectures ci-dessous portent sur la sauvegarde migrée.
  const source = current;
  // Catégorie Mythique : conserve les sauvegardes anciennes sans erreur.
  const mythicMercenaries = Array.isArray(source.mythicMercenaries)
    ? source.mythicMercenaries
    : defaults.mythicMercenaries;
  const mythicEquipment =
    source.mythicEquipment && typeof source.mythicEquipment === 'object'
      ? source.mythicEquipment
      : defaults.mythicEquipment;
  const rawLogs = source.defenseLogs || defaults.defenseLogs;
  return {
    ...defaults,
    // On repart de la sauvegarde MIGRÉE, jamais de l'originale.
    ...source,
    mythicMercenaries,
    mythicEquipment,
    lineage: normalizeLineageId(source.lineage as string),
    gender: normalizeGenderId(source.gender as string),
    // Conversion des sauvegardes antérieures : on retrouve le héros
    // correspondant à l'ancienne race + classe, sans rien perdre.
    heroId: source.heroId
      ? getHeroById(source.heroId as string).id
      : resolveHeroFromLegacy(source.lineage as string, source.classId as string).id,
    gemsInventory: source.gemsInventory || defaults.gemsInventory,
    socketedGems: source.socketedGems || {},
    crystalInventory: source.crystalInventory || defaults.crystalInventory,
    // Quêtes journalières : ajoutées et réinitialisées au changement de jour.
    quests: (() => {
      const legacy = (source.quests || defaults.quests).filter((q) => !q.daily);
      const dailies = ensureDailyQuests(source.quests);
      const sameDay = source.dailyQuestDay === todayKey();
      const reset = dailies.map((q) =>
        sameDay ? q : { ...q, current: 0, claimed: false }
      );
      return [...legacy, ...reset];
    })(),
    dailyQuestDay: todayKey(),
    mounts: source.mounts && source.mounts.length > 0 ? source.mounts : defaults.mounts,
    activeMountId:
      source.activeMountId !== undefined ? source.activeMountId : defaults.activeMountId,
    defenseLogs: rawLogs.map((l) => ({
      ...l,
      attackerLineage: normalizeLineageId(l.attackerLineage as string),
      attackerGender: normalizeGenderId(l.attackerGender as string),
    })),
    decidedBossShards: source.decidedBossShards || [],
    soundEnabled: source.soundEnabled !== undefined ? source.soundEnabled : true,
    purityPoints: source.purityPoints || 0,
    corruptionPoints: source.corruptionPoints || 0,
    isThroneKing: Boolean(source.isThroneKing),
    throneKingName: source.throneKingName || defaults.throneKingName,
    throneKingClan: source.throneKingClan || defaults.throneKingClan,
    throneKingPower: source.throneKingPower || defaults.throneKingPower,
    throneStoredRubies: source.throneStoredRubies || 0,
    // Version du format : toujours celle du code courant apres passage.
    saveVersion: SAVE_VERSION,
    saveUpdatedAt: source.saveUpdatedAt ?? Date.now(),
  };
}

/**
 * Charge une sauvegarde déjà migrée, puis répare l'intégrité des équipements.
 *
 * POURQUOI APRÈS LA MIGRATION : la réparation retire les copies surnuméraires
 * du sac. Elle doit donc voir la sauvegarde convertie, sinon elle raisonnerait
 * sur des identifiants qui n'existent plus.
 *
 * CE QUI EST CONSERVÉ : la copie ÉQUIPÉE gagne toujours. Un joueur qui aurait
 * un doublon perd la copie de trop dans son sac — pas la pièce qu'il porte.
 */
export function finalizeLoadedSave(state: GameSaveState): GameSaveState {
  const report = repairItemIntegrity(state);
  return report.changed ? (report.state as GameSaveState) : state;
}

/**
 * Clé de secours : si une sauvegarde locale est illisible, on la conserve
 * intacte sous ce nom avant quoi que ce soit. Elle pourra être récupérée.
 */
export const STORAGE_BACKUP_KEY = 'couronne_obsidienne_s_gravare_v1_corrompue';

export function loadSaveFromStorage(): GameSaveState {
  const raw = (() => {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  })();

  if (!raw) return createBlankSaveState();

  try {
    const parsed = JSON.parse(raw) as Partial<GameSaveState>;
    if (!parsed || typeof parsed.created !== 'boolean') {
      return createBlankSaveState();
    }
    return upgradeLegacySave(parsed);
  } catch {
    // Sauvegarde illisible : on la met de côté au lieu de la perdre.
    // Le joueur repart sur une partie neuve, mais l'ancienne reste récupérable.
    try {
      localStorage.setItem(STORAGE_BACKUP_KEY, raw);
    } catch {
      // quota dépassé : on ne bloque pas le démarrage du jeu.
    }
    return createBlankSaveState();
  }
}

export function persistSaveToStorage(state: GameSaveState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}
