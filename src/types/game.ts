export type LineageId = 'valdris' | 'korrakhi' | 'morven';
export type ClassId = 'executeur' | 'rempart' | 'oracle';

export type EquipSlot =
  | 'weapon'
  | 'offhand'
  | 'helm'
  | 'armor'
  | 'pauldrons'
  | 'gloves'
  | 'boots'
  | 'ring';

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'cursed';

export type NavTab =
  | 'sanctuary'
  | 'campaign'
  | 'arena'
  | 'coliseum'
  | 'hero'
  | 'mercenaries'
  | 'citadel'
  | 'clan';

export interface SkillEffect {
  type: 'bleed' | 'stun' | 'shield' | 'weaken' | 'lifesteal' | 'rage_boost';
  value: number;
  duration: number;
}

export interface ClassSkill {
  id: string;
  name: string;
  description: string;
  icon: string;
  multiplier: number; // % of ATK (e.g., 1.35 = 135%)
  rageCost: number;
  rageGain: number;
  cooldown: number;
  isAoE?: boolean;
  healPercent?: number; // % of max HP healed
  effect?: SkillEffect;
}

export interface LineageInfo {
  id: LineageId;
  name: string;
  epithet: string;
  origin: string;
  lore: string;
  portrait: string;
  bonuses: {
    atkPct: number;
    hpPct: number;
    defPct: number;
    critPct: number;
  };
  passiveName: string;
  passiveDesc: string;
}

export interface ClassInfo {
  id: ClassId;
  name: string;
  role: string;
  weaponStyle: string;
  lore: string;
  baseStats: {
    atk: number;
    hp: number;
    def: number;
    crit: number;
  };
  skills: ClassSkill[];
}

export interface EquipmentItem {
  id: string;
  name: string;
  slot: EquipSlot;
  rarity: Rarity;
  levelReq: number;
  refineLevel: number; // +0 to +15
  atk: number;
  hp: number;
  def: number;
  crit: number;
  lore?: string;
  sellValue: number;
}

export interface MercenaryDef {
  id: string;
  name: string;
  title: string;
  role: 'Assaut' | 'Rempart' | 'Occulte' | 'Soutien';
  portrait: string;
  lore: string;
  quote: string;
  recruitShardCost: number;
  skillName: string;
  skillDesc: string;
  skillType: 'damage' | 'aoe' | 'heal_ally' | 'shield_ally' | 'weaken_boss';
  skillPower: number;
  baseAtk: number;
  baseHp: number;
  baseDef: number;
}

export interface OwnedMercenary {
  id: string;
  level: number;
  stars: number; // 1 to 5
  deployed: boolean;
}

export interface StoryDialogueLine {
  speaker: string;
  title: string;
  portrait: string;
  text: string;
}

export interface EnemyTemplate {
  id: string;
  name: string;
  title: string;
  portrait: string;
  level: number;
  hp: number;
  atk: number;
  def: number;
  crit: number;
  isBoss?: boolean;
  specialMoveName?: string;
}

export interface CampaignStage {
  id: string;
  chapterId: number;
  stageNumber: number;
  name: string;
  subtitle: string;
  energyCost: number;
  recommendedPower: number;
  introDialogue?: StoryDialogueLine[];
  victoryDialogue?: StoryDialogueLine[];
  enemies: EnemyTemplate[];
  rewards: {
    xp: number;
    silver: number;
    rubies: number;
    soulShards: number;
    dropChance: number;
    guaranteedRarity?: Rarity;
  };
}

export interface CampaignChapter {
  id: number;
  title: string;
  region: string;
  synopsis: string;
  bossName: string;
  bossPortrait: string;
  stages: CampaignStage[];
}

export interface CitadelBuildingState {
  id: 'keep' | 'mine' | 'soulwell' | 'barracks' | 'altar';
  level: number;
}

export interface ArenaRival {
  id: string;
  name: string;
  title: string;
  lineage: LineageId;
  classId: ClassId;
  clanTag: string;
  level: number;
  power: number;
  hp: number;
  atk: number;
  def: number;
  crit: number;
  honorReward: number;
  silverReward: number;
}

export interface ChatMessage {
  id: string;
  sender: string;
  badge: string;
  channel: 'Monde' | 'Clan' | 'Système';
  text: string;
  timestamp: string;
  highlight?: boolean;
}

export interface QuestProgress {
  id: string;
  title: string;
  description: string;
  category: 'arena' | 'campaign' | 'forge' | 'boss' | 'citadel';
  current: number;
  target: number;
  claimed: boolean;
  rewardSilver: number;
  rewardRubies: number;
  rewardShards: number;
}

export interface ActiveCombatContext {
  mode: 'campaign' | 'arena' | 'worldboss' | 'pit' | 'raid';
  title: string;
  subtitle: string;
  stageId?: string;
  nightmare?: boolean;
  arenaRival?: ArenaRival;
  raidTargetName?: string;
  raidSilverLoot?: number;
  raidShardLoot?: number;
  enemies: EnemyTemplate[];
  rewards: {
    xp: number;
    silver: number;
    rubies: number;
    soulShards: number;
    honor?: number;
    dropChance: number;
    guaranteedRarity?: Rarity;
  };
}

export interface HeroTraining {
  atkLevel: number;
  hpLevel: number;
  defLevel: number;
  critLevel: number;
}

export interface GameSaveState {
  created: boolean;
  heroName: string;
  lineage: LineageId;
  classId: ClassId;
  level: number;
  xp: number;
  silver: number;
  rubies: number; // Rubis d'Obsidienne (Or maudit)
  soulShards: number; // Éclats d'Âme
  energy: number;
  maxEnergy: number;
  lastEnergyTick: number;

  // Tiwar-style permanent stat training
  training: HeroTraining;

  // Equipment & Inventory
  equipped: Partial<Record<EquipSlot, EquipmentItem>>;
  inventory: EquipmentItem[];

  // FallenSouls Mercenaries
  mercenaries: OwnedMercenary[];

  // Campaign progression
  clearedStages: string[];
  nightmareClearedStages: string[];

  // Arena PvP
  honor: number;
  arenaWins: number;
  arenaStreak: number;

  // Coliseum World Boss & Pit
  worldBossHp: number;
  worldBossMaxHp: number;
  worldBossTotalDmgDealt: number;
  worldBossAttacksToday: number;
  pitFloor: number;

  // FallenSouls Obsidian Citadel
  citadelBuildings: CitadelBuildingState[];
  citadelStoredSilver: number;
  citadelStoredShards: number;
  lastCitadelTick: number;
  raidsWon: number;

  // Clan & Social
  clanName: string;
  clanTag: string;
  clanLevel: number;
  clanContribution: number;
  chatLog: ChatMessage[];

  // Quests
  quests: QuestProgress[];
}

export interface ComputedStats {
  atk: number;
  maxHp: number;
  def: number;
  crit: number; // percentage e.g. 18.5
  power: number;
  mercPower: number;
}
