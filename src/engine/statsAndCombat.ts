import {
  INITIAL_CHAT_MESSAGES,
  INITIAL_QUESTS,
  MERCENARIES,
  generateEquipmentItem,
} from '../data/content';
import { CLASSES, LINEAGES, getArenaRank } from '../data/loreAndClasses';
import {
  ClassId,
  ComputedStats,
  EquipmentItem,
  GameSaveState,
  LineageId,
  OwnedMercenary,
} from '../types/game';

export const STORAGE_KEY = 'couronne_obsidienne_s_gravare_v1';

export function xpForNextLevel(level: number): number {
  return Math.round(120 * Math.pow(level, 1.38));
}

export function getItemEffectiveStats(item: EquipmentItem) {
  const refineMult = 1 + item.refineLevel * 0.12;
  return {
    atk: Math.round(item.atk * refineMult),
    hp: Math.round(item.hp * refineMult),
    def: Math.round(item.def * refineMult),
    crit: Number((item.crit * (1 + item.refineLevel * 0.05)).toFixed(1)),
  };
}

export function getItemPower(item: EquipmentItem): number {
  const s = getItemEffectiveStats(item);
  return Math.round(s.atk * 3.2 + s.hp * 0.35 + s.def * 2.5 + s.crit * 8);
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

export function computeHeroStats(state: GameSaveState): ComputedStats {
  const cls = CLASSES[state.classId];
  const lin = LINEAGES[state.lineage];
  const arenaRank = getArenaRank(state.honor);

  const lvlFactor = 1 + (state.level - 1) * 0.19;

  // Base class + level
  let rawAtk = cls.baseStats.atk * lvlFactor;
  let rawHp = cls.baseStats.hp * lvlFactor;
  let rawDef = cls.baseStats.def * lvlFactor;
  let rawCrit = cls.baseStats.crit;

  // Tiwar-style Training Hall flat additions
  rawAtk += state.training.atkLevel * 6;
  rawHp += state.training.hpLevel * 38;
  rawDef += state.training.defLevel * 4;
  rawCrit += state.training.critLevel * 0.75;

  // Equipped items (8 slots)
  Object.values(state.equipped).forEach((item) => {
    if (!item) return;
    const eff = getItemEffectiveStats(item);
    rawAtk += eff.atk;
    rawHp += eff.hp;
    rawDef += eff.def;
    rawCrit += eff.crit;
  });

  // Citadel percentage bonuses
  const keepLvl = state.citadelBuildings.find((b) => b.id === 'keep')?.level || 1;
  const barracksLvl = state.citadelBuildings.find((b) => b.id === 'barracks')?.level || 1;
  const altarLvl = state.citadelBuildings.find((b) => b.id === 'altar')?.level || 1;

  // Clan bonus
  const clanPct = state.clanName ? 4 + state.clanLevel * 2 : 0;

  const totalAtkMult =
    1 + (lin.bonuses.atkPct + arenaRank.bonusAtkPct + altarLvl * 4 + clanPct) / 100;
  const totalHpMult = 1 + (lin.bonuses.hpPct + keepLvl * 4 + clanPct) / 100;
  const totalDefMult = 1 + (lin.bonuses.defPct + barracksLvl * 4 + clanPct) / 100;

  const atk = Math.round(rawAtk * totalAtkMult);
  const maxHp = Math.round(rawHp * totalHpMult);
  const def = Math.round(rawDef * totalDefMult);
  const crit = Math.min(75, Number((rawCrit + lin.bonuses.critPct).toFixed(1)));

  // Active Mercenary Squad Power
  const deployedMercs = state.mercenaries.filter((m) => m.deployed);
  const mercPower = deployedMercs.reduce((sum, m) => sum + getMercenaryStats(m).power, 0);

  const heroPower = Math.round(atk * 3.2 + maxHp * 0.36 + def * 2.6 + crit * 7);

  return {
    atk,
    maxHp,
    def,
    crit,
    mercPower,
    power: heroPower + mercPower,
  };
}

export function createBlankSaveState(): GameSaveState {
  const now = Date.now();
  return {
    created: false,
    heroName: '',
    lineage: 'valdris',
    classId: 'executeur',
    level: 1,
    xp: 0,
    silver: 500,
    rubies: 60,
    soulShards: 30,
    energy: 60,
    maxEnergy: 60,
    lastEnergyTick: now,
    training: {
      atkLevel: 0,
      hpLevel: 0,
      defLevel: 0,
      critLevel: 0,
    },
    equipped: {},
    inventory: [],
    mercenaries: [
      {
        id: 'merc_lyra',
        level: 1,
        stars: 1,
        deployed: true,
      },
    ],
    clearedStages: [],
    nightmareClearedStages: [],
    honor: 50,
    arenaWins: 0,
    arenaStreak: 0,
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
    quests: INITIAL_QUESTS,
  };
}

export function initializeHeroSave(
  heroName: string,
  lineage: LineageId,
  classId: ClassId
): GameSaveState {
  const base = createBlankSaveState();
  const starterWeapon = generateEquipmentItem(1, 'rare', 'weapon');
  const starterArmor = generateEquipmentItem(1, 'common', 'armor');
  const starterRing = generateEquipmentItem(1, 'epic', 'ring');
  starterRing.name = 'Éclat Éveillé de Khar-Vael';

  return {
    ...base,
    created: true,
    heroName: heroName.trim() || 'Aethelgard',
    lineage,
    classId,
    equipped: {
      weapon: starterWeapon,
      armor: starterArmor,
      ring: starterRing,
    },
    inventory: [generateEquipmentItem(1, 'common', 'helm')],
  };
}

export function loadSaveFromStorage(): GameSaveState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createBlankSaveState();
    const parsed = JSON.parse(raw) as GameSaveState;
    if (!parsed || typeof parsed.created !== 'boolean') {
      return createBlankSaveState();
    }
    return parsed;
  } catch {
    return createBlankSaveState();
  }
}

export function persistSaveToStorage(state: GameSaveState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota issues
  }
}
