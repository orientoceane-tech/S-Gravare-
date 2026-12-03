export type LineageId = 'humain' | 'demon' | 'triad';
export type GenderId = 'homme' | 'femme';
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

/**
 * Raretés — six niveaux validés : Blanc, Vert, Bleu, Violet, Légendaire, Mythique.
 *
 * Le palier `blue` existe mais ne peut pas encore tomber : aucun objet existant
 * ne doit y être projeté, sinon certaines pièces gagneraient en puissance.
 * L'ancienne valeur d'une pièce est conservée dans `rarityLegacy`.
 */
export type Rarity = 'white' | 'green' | 'blue' | 'purple' | 'legendary' | 'mythic';

/** Anciennes raretés (avant conversion). Servent au déblocage par niveau. */
export type LegacyRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'cursed';
export type TitanSetId = 'gorgoroth' | 'seraphine' | 'malakor';
export type GemColor = 'ruby' | 'emerald' | 'sapphire' | 'amethyst';

/**
 * Onglets de navigation.
 *
 * LOT A1 : `combats` devient le point d'entrée unique des activités de
 * combat, et `coliseum` est scindé en deux destinations distinctes — la
 * Fosse sans fin (`pit`) et le Boss mondial (`worldboss`).
 *
 * `campaign` et `arena` restent des destinations à part entière : elles ne
 * sont plus dans la barre (on les atteint depuis `combats`), mais elles
 * gardent leur identifiant pour ne casser ni les liens directs — le bouton
 * « Continuer l'Histoire » du Sanctuaire, par exemple — ni les badges.
 */
export type NavTab =
  | 'sanctuary'
  | 'combats'
  | 'campaign'
  | 'arena'
  | 'pit'
  | 'worldboss'
  | 'hero'
  | 'mercenaries'
  | 'mounts'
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
  multiplier: number;
  rageCost: number;
  rageGain: number;
  cooldown: number;
  isAoE?: boolean;
  healPercent?: number;
  effect?: SkillEffect;
}

export interface LineageInfo {
  id: LineageId;
  name: string;
  epithet: string;
  origin: string;
  lore: string;
  portrait: string;
  portraits: Record<GenderId, string>;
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
  /** Rareté d'origine, conservée pour rendre la conversion réversible. */
  rarityLegacy?: LegacyRarity;
  setId?: TitanSetId;
  levelReq: number;
  refineLevel: number;
  /** Niveau d'Éveil 0-10 (système de cristaux). */
  awakening?: number;
  /** Identifiant du héros propriétaire (relique propre, non partagée). */
  heroRelicId?: string;
  atk: number;
  hp: number;
  def: number;
  crit: number;
  lore?: string;
  sellValue: number;
}

export interface MountDef {
  id: string;
  name: string;
  title: string;
  portrait: string;
  lore: string;
  unlockShardCost: number;
  unlockRubyCost: number;
  baseAtkBonus: number;
  baseHpBonus: number;
  baseDefBonus: number;
  baseCritBonus: number;
  passiveDesc: string;
}

export interface OwnedMount {
  id: string;
  level: number;
  stars: number;
}

export interface DefenseLogEntry {
  id: string;
  attackerName: string;
  attackerClan: string;
  attackerLineage: LineageId;
  attackerGender?: GenderId;
  attackerClass: ClassId;
  attackerLevel: number;
  attackerPower: number;
  wonDefense: boolean;
  revenged: boolean;
  timestamp: string;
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

/**
 * Grade d'un mercenaire : S puis SS.
 *
 * Le grade est une progression DISTINCTE des étoiles (1 à 5). Il ne remplace
 * rien : les étoiles déjà acquises restent intactes et continuent de compter.
 */
export type MercenaryGrade = 'S' | 'SS';

export interface OwnedMercenary {
  id: string;
  level: number;
  stars: number;
  deployed: boolean;
  /** Grade courant. Absent = 'S' (compatibilité avec toutes les sauvegardes). */
  grade?: MercenaryGrade;
}

/** Fragment de race servant au recrutement d'un mercenaire. */
export type MercenaryRace = 'humain' | 'demon' | 'triad';

/**
 * Compagnon élémentaire — remplace l'usage des montures à l'écran.
 *
 * Purement visuel, par décision du créateur : AUCUNE statistique. Les montures
 * déjà acquises conservent leurs bonus de puissance (voir computeHeroStats),
 * sinon les joueurs perdraient de la puissance du jour au lendemain.
 */
export type CompanionElement = 'feu' | 'eau' | 'terre' | 'air';

/** Trois stades d'évolution, uniquement cosmétiques. */
export type CompanionStage = 1 | 2 | 3;

export interface OwnedCompanion {
  element: CompanionElement;
  stage: CompanionStage;
  /** Date d'obtention (facultative) — sert d'historique, jamais de statistique. */
  obtainedAt?: number;
}

/**
 * S-GRAVARE — CATÉGORIE MYTHIQUE
 * Catégorie spéciale, indépendante des races Humain / Démon / Triad.
 */
export type MythicGender = 'feminin' | 'masculin' | null;

export type MythicStatus = 'valide' | 'en_attente';

export type MythicEquipmentSlot = 'griffe' | 'dent' | 'aile' | 'hache';

export interface MythicUltimate {
  name: string;
  description: string;
  /** Coût validé : 100 points d'énergie pour tous les mercenaires mythiques. */
  energyCost: number;
  targetLabel: string;
  /** null = valeur non définie (aucune donnée inventée). */
  power: number | null;
  powerNote?: string;
}

export interface MythicMercenaryDef {
  id: string;
  name: string;
  title: string;
  category: 'mythique';
  gender: MythicGender;
  raceLabel: string;
  classLabel: string;
  appearance: string;
  /** Illustration officielle validée (référence du projet). */
  illustration: string | null;
  portrait: string | null;
  combatArt: string | null;
  lore: string;
  strengths: string[];
  ultimate: MythicUltimate;
  statut: MythicStatus;
}

export interface MythicEquipmentDef {
  slot: MythicEquipmentSlot;
  name: string;
  illustrationHint: string;
  /** Prix prévu en boutique (200 diamants), boutique à réorganiser. */
  priceDiamonds: number;
  /** Appartient individuellement au mercenaire propriétaire. */
  boundToOwner: boolean;
  transferable: boolean;
  /** null = statistiques non encore définies. */
  stats: Record<string, number> | null;
  statsNote?: string;
}

/** État d'un équipement mythique acquis par un mercenaire (progression individuelle). */
export interface OwnedMythicEquipment {
  slot: MythicEquipmentSlot;
  level: number;
  acquired: boolean;
  /** Niveau d'Éveil 0-10 de la pièce, propre à ce mercenaire. */
  awakening?: number;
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
  cloudUserId?: string;
  defenseLogId?: string;
  name: string;
  title: string;
  lineage: LineageId;
  gender?: GenderId;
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
  category: 'arena' | 'campaign' | 'forge' | 'boss' | 'citadel' | 'awakening';
  current: number;
  target: number;
  claimed: boolean;
  rewardSilver: number;
  rewardRubies: number;
  rewardShards: number;
  /** Cristaux offerts par la quête (clé = id de cristal). */
  rewardCrystals?: Partial<Record<string, number>>;
  /** Quête journalière : se réinitialise chaque jour. */
  daily?: boolean;
}

export interface ActiveCombatContext {
  mode: 'campaign' | 'arena' | 'revenge' | 'throne' | 'worldboss' | 'pit' | 'raid';
  title: string;
  subtitle: string;
  stageId?: string;
  isActBoss?: boolean;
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
  /** Version du format de sauvegarde (voir src/engine/saveMigration.ts). */
  saveVersion?: number;
  /** Dernière mise à jour du format, en millisecondes. */
  saveUpdatedAt?: number;
  created: boolean;
  heroName: string;
  lineage: LineageId;
  gender: GenderId;
  classId: ClassId;
  /** Héros choisi à la création (9 héros : 3 races × 3 archétypes). Verrouillé ensuite. */
  heroId?: string;
  level: number;
  xp: number;
  silver: number;
  rubies: number;
  soulShards: number;
  energy: number;
  maxEnergy: number;
  lastEnergyTick: number;

  // Audio & Alignment (V2)
  soundEnabled: boolean;
  purityPoints: number;
  corruptionPoints: number;
  decidedBossShards: string[];

  // Permanent stat training
  training: HeroTraining;

  // Equipment, Inventory & Gems (V2)
  equipped: Partial<Record<EquipSlot, EquipmentItem>>;
  inventory: EquipmentItem[];
  gemsInventory: Record<string, number>; // key = `${color}_${tier}` e.g. 'ruby_1'
  socketedGems: Partial<Record<EquipSlot, string>>;
  /** Inventaire des cristaux d'Éveil : clé = id du cristal (ex. 'crystal_fer'). */
  crystalInventory: Record<string, number>;
  /** Date (AAAA-MM-JJ) de la dernière réinitialisation des quêtes journalières. */
  dailyQuestDay?: string;

  // Obsidian Pact Mercenaries & Mounts (V2)
  mercenaries: OwnedMercenary[];
  /**
   * Fragments de race par mercenaire : clé = id du mercenaire, valeur = nombre.
   * Le recrutement se fait par fragments ; l'ancien chemin en Éclats d'Âme
   * reste accepté pour ne jamais bloquer un joueur existant.
   */
  mercFragments?: Record<string, number>;
  /** Compagnons élémentaires débloqués (purement visuels). */
  companions?: OwnedCompanion[];
  /** Compagnon affiché à l'écran. N'a AUCUN effet sur la puissance. */
  activeCompanionElement?: CompanionElement | null;
  /** Catégorie Mythique : mercenaires recrutés (séparés des races principales). */
  mythicMercenaries?: OwnedMercenary[];
  /** Équipements mythiques détenus, par identifiant de mercenaire mythique. */
  mythicEquipment?: Record<string, OwnedMythicEquipment[]>;
  mounts: OwnedMount[];
  activeMountId: string | null;

  // Campaign progression
  clearedStages: string[];
  nightmareClearedStages: string[];

  // Arena PvP, Defense Logs & Obsidian Throne (V2)
  honor: number;
  arenaWins: number;
  arenaStreak: number;
  defenseLogs: DefenseLogEntry[];
  isThroneKing: boolean;
  throneKingName: string;
  throneKingClan: string;
  throneKingPower: number;
  throneStoredRubies: number;

  // Coliseum World Boss & Pit
  worldBossHp: number;
  worldBossMaxHp: number;
  worldBossTotalDmgDealt: number;
  worldBossAttacksToday: number;
  pitFloor: number;

  // Personal Obsidian Citadel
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
  crit: number;
  power: number;
  mercPower: number;
  mountPower: number;
  activeSets: { setId: TitanSetId; count: number; name: string }[];
}
