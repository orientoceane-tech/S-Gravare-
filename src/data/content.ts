import {
  ArenaRival,
  CampaignChapter,
  ChatMessage,
  EquipSlot,
  EquipmentItem,
  MercenaryDef,
  QuestProgress,
  LegacyRarity,
  Rarity,
} from '../types/game';
import { MENTOR_NPCS } from './loreAndClasses';
import { makeItemId } from '../engine/itemIntegrity';

export interface GemDefinition {
  color: 'ruby' | 'emerald' | 'sapphire' | 'amethyst';
  name: string;
  icon: string;
  statLabel: string;
  colorClass: string;
  perTierValue: number;
}

export const GEM_META: Record<'ruby' | 'emerald' | 'sapphire' | 'amethyst', GemDefinition> = {
  ruby: {
    color: 'ruby',
    name: 'Rubis de Furie',
    icon: '🔴',
    statLabel: 'Force',
    colorClass: 'text-red-400',
    perTierValue: 12,
  },
  emerald: {
    color: 'emerald',
    name: 'Émeraude de Sang',
    icon: '🟢',
    statLabel: 'PV Max',
    colorClass: 'text-emerald-400',
    perTierValue: 85,
  },
  sapphire: {
    color: 'sapphire',
    name: 'Saphir de Basalte',
    icon: '🔵',
    statLabel: 'Armure',
    colorClass: 'text-sky-400',
    perTierValue: 9,
  },
  amethyst: {
    color: 'amethyst',
    name: 'Améthyste d’Éclipse',
    icon: '🟣',
    statLabel: 'Critique %',
    colorClass: 'text-purple-400',
    perTierValue: 2,
  },
};

export const TITAN_SETS_META = {
  gorgoroth: {
    id: 'gorgoroth' as const,
    name: 'Panoplie Fournaise de Gorgoroth',
    twoPieceDesc: '2 pcs : +12% Armure & +10% PV Max',
    fourPieceDesc: '4 pcs : +20% Force de Magma',
  },
  seraphine: {
    id: 'seraphine' as const,
    name: 'Panoplie Voile Sanglant de Séraphine',
    twoPieceDesc: '2 pcs : +6% Critique & +10% Force',
    fourPieceDesc: '4 pcs : +22% Force & Grâce Écarlate',
  },
  malakor: {
    id: 'malakor' as const,
    name: 'Panoplie Éclipse de Malakor',
    twoPieceDesc: '2 pcs : +15% Force Impériale',
    fourPieceDesc: '4 pcs : +30% Force & +10% Critique Suprême',
  },
};

export const WAR_MOUNTS = [
  {
    id: 'mount_ashwolf',
    name: 'Loup Géant de Cendre',
    title: 'Bête Alpha des Terres Calcinées',
    portrait: './assets/mount-ashwolf.jpg',
    lore: 'Un loup de guerre massif bardé de fer noir dont les crocs fendent les boucliers ennemis.',
    unlockShardCost: 0,
    unlockRubyCost: 0,
    baseAtkBonus: 18,
    baseHpBonus: 110,
    baseDefBonus: 8,
    baseCritBonus: 3,
    passiveDesc: 'Instinct de Meute : Booste la Force et la Chance Critique.',
  },
  {
    id: 'mount_bonesteed',
    name: 'Destrier Spectral d’Os',
    title: 'Coursier Royal de Vael-Mor',
    portrait: './assets/mount-bonesteed.jpg',
    lore: 'Monture spectrale des anciens rois Morvëns, drapée de flammes astrales bleutées.',
    unlockShardCost: 65,
    unlockRubyCost: 30,
    baseAtkBonus: 32,
    baseHpBonus: 260,
    baseDefBonus: 22,
    baseCritBonus: 5,
    passiveDesc: 'Galop Fantôme : Renforce puissamment Armure et Vitalité.',
  },
  {
    id: 'mount_obsidianwyrm',
    name: 'Wyrm Cuirassé d’Obsidienne',
    title: 'Dragon Souverain du Soleil Noir',
    portrait: './assets/mount-obsidianwyrm.jpg',
    lore: 'Né dans le cratère sacré de l’Éclipse, seuls les futurs Souverains de S-Gravare peuvent chevaucher ce wyrm.',
    unlockShardCost: 140,
    unlockRubyCost: 75,
    baseAtkBonus: 68,
    baseHpBonus: 480,
    baseDefBonus: 38,
    baseCritBonus: 9,
    passiveDesc: 'Souffle d’Éclipse : Domination colossale sur toutes vos statistiques.',
  },
];

export const SLOT_META: Record<EquipSlot, { label: string; icon: string }> = {
  weapon: { label: 'Arme Maudite', icon: '⚔️' },
  offhand: { label: 'Relique / Pavois', icon: '🛡️' },
  helm: { label: 'Heaume', icon: '🪖' },
  armor: { label: 'Cuirasse', icon: '🥋' },
  pauldrons: { label: 'Épaulières', icon: '🦾' },
  gloves: { label: 'Gantelets', icon: '🧤' },
  boots: { label: 'Grèves', icon: '🥾' },
  ring: { label: 'Anneau d’Obsidienne', icon: '💍' },
};

export const RARITY_META: Record<
  Rarity,
  {
    label: string;
    /** Nom de la qualité, tel qu'affiché au joueur. */
    quality: string;
    colorClass: string;
    borderClass: string;
    bgClass: string;
    /** Pastille de couleur utilisée comme code visuel de la rareté. */
    swatchClass: string;
    /** Bordure lumineuse, reprise par les cartes de relique. */
    glowClass: string;
    statMult: number;
    /** Ordre croissant : sert aux comparaisons et au déblocage. */
    ordinal: number;
    /** Une pièce de cette rareté peut-elle tomber aujourd'hui ? */
    canDrop: boolean;
    /** Ancienne valeur équivalente (conversion réversible). */
    legacy: LegacyRarity | null;
  }
> = {
  white: {
    label: 'Fer Blanc',
    quality: 'Blanc',
    colorClass: 'text-stone-200',
    borderClass: 'border-stone-500/70',
    bgClass: 'bg-stone-900/80',
    swatchClass: 'bg-stone-300',
    glowClass: 'shadow-[0_0_8px_rgba(214,211,209,0.35)]',
    statMult: 1.0,
    ordinal: 1,
    canDrop: true,
    legacy: 'common',
  },
  green: {
    label: 'Acier Vert',
    quality: 'Vert',
    colorClass: 'text-emerald-400',
    borderClass: 'border-emerald-500/70',
    bgClass: 'bg-emerald-950/40',
    swatchClass: 'bg-emerald-400',
    glowClass: 'shadow-[0_0_10px_rgba(52,211,153,0.42)]',
    statMult: 1.38,
    ordinal: 2,
    canDrop: true,
    legacy: 'rare',
  },
  blue: {
    label: 'Saphir Bleu',
    quality: 'Bleu',
    colorClass: 'text-sky-400',
    borderClass: 'border-sky-500/70',
    bgClass: 'bg-sky-950/40',
    swatchClass: 'bg-sky-400',
    glowClass: 'shadow-[0_0_10px_rgba(56,189,248,0.42)]',
    statMult: 1.62,
    ordinal: 3,
    // Réservé aux futurs équipements de mercenaire : aucun objet existant
    // n'est projeté dans ce palier, pour ne rien changer à leur puissance.
    canDrop: false,
    legacy: null,
  },
  purple: {
    label: 'Sang-Rune',
    quality: 'Violet',
    colorClass: 'text-purple-400',
    borderClass: 'border-purple-500/70',
    bgClass: 'bg-purple-950/40',
    swatchClass: 'bg-purple-400',
    glowClass: 'shadow-[0_0_10px_rgba(168,85,247,0.44)]',
    statMult: 1.85,
    ordinal: 4,
    canDrop: true,
    legacy: 'epic',
  },
  legendary: {
    label: 'Relique Royale',
    quality: 'Légendaire',
    colorClass: 'text-amber-400',
    borderClass: 'border-amber-500/80',
    bgClass: 'bg-amber-950/40',
    swatchClass: 'bg-amber-400',
    glowClass: 'shadow-[0_0_12px_rgba(245,158,11,0.48)]',
    statMult: 2.5,
    ordinal: 5,
    canDrop: true,
    legacy: 'legendary',
  },
  mythic: {
    label: 'Titan Maudit',
    quality: 'Mythique',
    colorClass: 'text-red-400',
    borderClass: 'border-red-500/85',
    bgClass: 'bg-red-950/50',
    swatchClass: 'bg-red-500',
    glowClass: 'shadow-[0_0_12px_rgba(239,68,68,0.5)]',
    statMult: 3.4,
    ordinal: 6,
    canDrop: true,
    legacy: 'cursed',
  },
};

/** Ordre croissant des raretés, du plus bas au plus haut. */
export const RARITY_ORDER: Rarity[] = ['white', 'green', 'blue', 'purple', 'legendary', 'mythic'];

/** Raretés qui peuvent réellement tomber aujourd'hui. */
export const DROPPABLE_RARITIES: Rarity[] = RARITY_ORDER.filter((r) => RARITY_META[r].canDrop);

/* ------------------------------------------------------------------ */
/* CONVERSION 5 → 6 RARETÉS (réversible)                              */
/* ------------------------------------------------------------------ */

export function legacyToRarity(legacy: string | undefined | null): Rarity {
  if (!legacy) return 'white';
  const found = RARITY_ORDER.find((r) => RARITY_META[r].legacy === legacy);
  return found || 'white';
}

export function rarityToLegacy(rarity: Rarity): LegacyRarity {
  return RARITY_META[rarity].legacy || 'rare';
}

/**
 * Rang de déblocage d'une pièce.
 *
 * Le déblocage continue de raisonner sur l'ANCIENNE échelle, que la base
 * connaît déjà : une pièce « légendaire » se débloque au niveau 30, comme
 * avant la conversion. Cela évite tout décalage de puissance.
 */
export function rarityGatingRank(rarity: Rarity): number {
  const legacy = RARITY_META[rarity].legacy;
  if (!legacy) return 2; // bleu : même rang que l'ancien « rare »
  return ['common', 'rare', 'epic', 'legendary', 'cursed'].indexOf(legacy) + 1;
}

/**
 * Convertit les raretés d'une liste d'objets (sac et emplacements équipés).
 * Idempotent : une pièce déjà convertie conserve sa valeur d'origine.
 */
export function convertEquipmentRarities<T extends { rarity: Rarity; rarityLegacy?: LegacyRarity }>(
  items: (T | undefined)[]
): { items: (T | undefined)[]; converted: number } {
  let converted = 0;
  const next = items.map((item) => {
    if (!item) return item;
    const current = item.rarity as string;
    // Déjà au nouveau format : on ne touche à rien.
    if (current in RARITY_META) return item;
    converted += 1;
    return {
      ...item,
      rarity: legacyToRarity(current),
      rarityLegacy: current as LegacyRarity,
    };
  });
  return { items: next, converted };
}

/* ------------------------------------------------------------------ */
/* RELIQUES PROPRES À CHAQUE HÉROS                                    */
/* ------------------------------------------------------------------ */

/**
 * Chaque héros possède sa propre ligne de reliques portant son nom : plus de
 * dictionnaire partagé, un héros ne peut donc jamais porter « l'arme d'un
 * autre ». La rareté reste déterminée par la pièce elle-même.
 */
export const HERO_RELIC_NAMES: Record<string, string> = {
  humain_tank: 'Égide de Valdris',
  humain_mage: 'Sceptre de Sélène',
  humain_ranger: 'Arc de Garrick',
  demon_tank: 'Hache de Korrakh',
  demon_mage: 'Grimoire de Vharzeth',
  demon_ranger: 'Lame de Skarn',
  triad_tank: 'Rempart de Draakh',
  triad_mage: 'Orbe de Morven',
  triad_ranger: 'Dagues de Nyx',
};

/** Suffixe de slot pour les reliques de héros (ex. « Égide de Valdris — Grèves »). */
export const SLOT_SUFFIX: Record<EquipSlot, string> = {
  weapon: 'Arme',
  offhand: 'Main gauche',
  helm: 'Heaume',
  armor: 'Cuirasse',
  pauldrons: 'Épaulières',
  gloves: 'Gantelets',
  boots: 'Grèves',
  ring: 'Anneau',
};

/** Nom complet d'une relique de héros. */
export function heroRelicName(heroId: string, slot: EquipSlot): string {
  const base = HERO_RELIC_NAMES[heroId] || 'Relique du Porteur';
  return `${base} — ${SLOT_SUFFIX[slot]}`;
}

/* ------------------------------------------------------------------ */
/* QUALITÉ DE DÉBUT DE JEU                                            */
/* ------------------------------------------------------------------ */

/**
 * Jusqu'au niveau 12, tout équipement obtenu (héros comme mercenaires) est
 * d'qualité ordinaire ou peu commune. Les qualités supérieures ne se
 * débloquent qu'avec la progression.
 */
export const STARTER_MAX_LEVEL = 12;

/** Raretés autorisées à un niveau donné. */
export function allowedRarities(level: number): Rarity[] {
  // Le palier « bleu » n'est pas encore distribué : il est réservé aux
  // futurs équipements de mercenaire.
  if (level < STARTER_MAX_LEVEL) return ['white', 'green'];
  if (level < 30) return ['white', 'green', 'purple'];
  return ['white', 'green', 'purple', 'legendary', 'mythic'];
}

/** Ramène une rareté dans le fuseau autorisé par le niveau. */
export function clampRarity(rarity: Rarity, level: number): Rarity {
  const allowed = allowedRarities(level);
  if (allowed.includes(rarity)) return rarity;
  // On redescend au palier autorisé le plus proche, sans jamais remonter.
  const target = RARITY_META[rarity].ordinal;
  let best = allowed[0];
  for (const cand of allowed) {
    if (RARITY_META[cand].ordinal <= target) best = cand;
  }
  return best;
}

/**
 * Noms d'objets génériques, rangés par ANCIENNE rareté.
 * La conversion vers les six nouvelles raretés est faite par `convertEquipmentRarities`
 * et `legacyToRarity` : les noms n'ont pas besoin d'être dupliqués.
 */
const SLOT_ITEM_NAMES: Record<EquipSlot, Record<LegacyRarity, string[]>> = {
  weapon: {
    common: ['Lame Ébréchée de Garde', 'Hache de Fer Noir'],
    rare: ['Espadon des Remparts', 'Faux des Veilleurs'],
    epic: ['Écorcheuse de Khar-Vael', 'Marteau des Cendres Rouges'],
    legendary: ['Brise-Serment des Valdris', 'Fendoir Solaire d’Ur-Korrakh'],
    cursed: ['Éclipse Brisée de Malakor', 'Fournaise Hurlante de Gorgoroth'],
  },
  offhand: {
    common: ['Targe de Bois Noir', 'Lanterne Fêlée'],
    rare: ['Pavois de Basalte', 'Encensoir des Ossements'],
    epic: ['Égide du Sang-de-Fer', 'Grimoire des Sans-Couronne'],
    legendary: ['Rempart Éternel de Vorgath', 'Cœur Captif des Morvëns'],
    cursed: ['Œil Pétrifié de Kragmôr', 'Miroir Sanglant de Séraphine'],
  },
  helm: {
    common: ['Capuchon de Suie', 'Casque de Milicien'],
    rare: ['Barbute Runique', 'Diadème des Ombres'],
    epic: ['Heaume du Jugement Noir', 'Couronne d’Épines Dorées'],
    legendary: ['Visage du Roi Déchu', 'Mitre Astrale de Vespera'],
    cursed: ['Cornes Brisées de l’Empereur', 'Voile Mortuaire de Séraphine'],
  },
  armor: {
    common: ['Gambison Calciné', 'Plastron Riveté'],
    rare: ['Cuirasse des Sentinelles', 'Manteau de Nécropole'],
    epic: ['Harnois du Gouffre', 'Robe des Flammes Noires'],
    legendary: ['Armure Souveraine de Valdr', 'Écailles Volcaniques d’Ur'],
    cursed: ['Carapace en Fusion de Gorgoroth', 'Linceul Royal d’Obsidienne'],
  },
  pauldrons: {
    common: ['Spallières de Cuir', 'Épaulières de Fer'],
    rare: ['Garde-Épaules Gravés', 'Mantelet des Corbeaux'],
    epic: ['Épaulières à Pointes de Basalte', 'Ailes Brisées du Crépuscule'],
    legendary: ['Épaulières du Tueur de Géants', 'Fardeau des Sept Titans'],
    cursed: ['Mâchoires d’Acier de Malakor', 'Chaînes Ardentes du Titan'],
  },
  gloves: {
    common: ['Gants de Sapeur', 'Mitaines Ferrées'],
    rare: ['Gantelets d’Assaut', 'Gants de Soie Sombre'],
    epic: ['Poings d’Acier Maudit', 'Griffes de Sang-Rune'],
    legendary: ['Étreinte de Torvald', 'Mains du Destin Brisé'],
    cursed: ['Poigne Écrasante de Kragmôr', 'Serres Spectrales de l’Éclipse'],
  },
  boots: {
    common: ['Bottes de Marche', 'Solerets Usés'],
    rare: ['Grèves de Patrouille', 'Bottes Silencieuses'],
    epic: ['Marche-Cendre Renforcés', 'Solerets du Bastion'],
    legendary: ['Pas du Conquérant Noir', 'Foulée Fantôme de Vael-Mor'],
    cursed: ['Éperons Sismiques des Titans', 'Sabots de Lave Sombre'],
  },
  ring: {
    common: ['Anneau d’Étain', 'Bague de Soldat'],
    rare: ['Chevalière de Clan', 'Anneau de Braise'],
    epic: ['Sceau de Khar-Vael', 'Bague des Soupirs'],
    legendary: ['Alliance du Soleil Noir', ' Larme Cristallisée de Vespera'],
    cursed: ['Éclat Pur de la Couronne d’Obsidienne', 'Pacte Éternel de Malakor'],
  },
};

export function generateEquipmentItem(
  level: number,
  forcedRarity?: Rarity,
  forcedSlot?: EquipSlot,
  heroId?: string
): EquipmentItem {
  const slots: EquipSlot[] = [
    'weapon',
    'offhand',
    'helm',
    'armor',
    'pauldrons',
    'gloves',
    'boots',
    'ring',
  ];
  const slot = forcedSlot || slots[Math.floor(Math.random() * slots.length)];

  // Début de jeu : ordinaire ou peu commune uniquement (voir allowedRarities).
  const allowed = allowedRarities(level);
  let rarity: Rarity;
  if (forcedRarity) {
    rarity = clampRarity(forcedRarity, level);
  } else {
    const roll = Math.random();
    if (roll > 0.965) rarity = 'mythic';
    else if (roll > 0.86) rarity = 'legendary';
    else if (roll > 0.62) rarity = 'purple';
    else if (roll > 0.28) rarity = 'green';
    else rarity = 'white';
    rarity = clampRarity(rarity, level);
  }
  if (!allowed.includes(rarity)) rarity = allowed[allowed.length - 1];

  // Les noms étaient rangés par ancienne rareté : on y accède via la conversion.
  const legacyKey = rarityToLegacy(rarity);
  const legacyRarity: LegacyRarity = RARITY_META[rarity].legacy || legacyKey;

  let name: string;
  if (heroId) {
    name = heroRelicName(heroId, slot);
  } else {
    const names = SLOT_ITEM_NAMES[slot][legacyKey];
    name = names[Math.floor(Math.random() * names.length)].trim();
  }
  const mult = RARITY_META[rarity].statMult;
  const lvlScale = 1 + (level - 1) * 0.22;

  let setId: 'gorgoroth' | 'seraphine' | 'malakor' | undefined = undefined;
  if (rarity === 'legendary' || rarity === 'mythic') {
    const sets: ('gorgoroth' | 'seraphine' | 'malakor')[] = ['gorgoroth', 'seraphine', 'malakor'];
    if (name.toLowerCase().includes('gorgoroth') || name.toLowerCase().includes('fournaise')) {
      setId = 'gorgoroth';
    } else if (name.toLowerCase().includes('séraphine') || name.toLowerCase().includes('voile')) {
      setId = 'seraphine';
    } else if (name.toLowerCase().includes('malakor') || name.toLowerCase().includes('éclipse')) {
      setId = 'malakor';
    } else {
      setId = sets[Math.floor(Math.random() * sets.length)];
    }
  }

  let atk = 0;
  let hp = 0;
  let def = 0;
  let crit = 0;

  switch (slot) {
    case 'weapon':
      atk = Math.round(18 * mult * lvlScale);
      crit = Math.round(2 * mult);
      break;
    case 'offhand':
      atk = Math.round(8 * mult * lvlScale);
      def = Math.round(10 * mult * lvlScale);
      hp = Math.round(45 * mult * lvlScale);
      break;
    case 'helm':
      hp = Math.round(65 * mult * lvlScale);
      def = Math.round(8 * mult * lvlScale);
      break;
    case 'armor':
      hp = Math.round(95 * mult * lvlScale);
      def = Math.round(14 * mult * lvlScale);
      break;
    case 'pauldrons':
      atk = Math.round(7 * mult * lvlScale);
      def = Math.round(9 * mult * lvlScale);
      hp = Math.round(40 * mult * lvlScale);
      break;
    case 'gloves':
      atk = Math.round(10 * mult * lvlScale);
      crit = Math.round(2.5 * mult);
      break;
    case 'boots':
      def = Math.round(8 * mult * lvlScale);
      hp = Math.round(55 * mult * lvlScale);
      crit = Math.round(1.5 * mult);
      break;
    case 'ring':
      atk = Math.round(11 * mult * lvlScale);
      hp = Math.round(50 * mult * lvlScale);
      crit = Math.round(3 * mult);
      break;
  }

  return {
    id: makeItemId(),
    name,
    slot,
    rarity,
    rarityLegacy: legacyRarity,
    heroRelicId: heroId,
    setId,
    levelReq: Math.max(1, level),
    refineLevel: 0,
    atk,
    hp,
    def,
    crit,
    sellValue: Math.round(45 * mult * lvlScale),
  };
}

export const MERCENARIES: MercenaryDef[] = [
  {
    id: 'merc_lyra',
    name: 'Lyra la Louve de Cendre',
    title: 'Traqueuse des Ruines de Valdr',
    role: 'Assaut',
    portrait: './assets/merc-lyra.jpg',
    lore: "Dernière survivante de la Meute Grise, Lyra a lié son âme à un loup spectral né des braises de sa tribu.",
    quote: '« Les Titans saignent comme n’importe quelle proie. »',
    recruitShardCost: 0, // Starter companion!
    skillName: 'Crocs Jumeaux de Braise',
    skillDesc: 'Lacère l’ennemi le plus faible pour 135% de sa Force à chaque tour.',
    skillType: 'damage',
    skillPower: 1.35,
    baseAtk: 28,
    baseHp: 210,
    baseDef: 14,
  },
  {
    id: 'merc_morghul',
    name: 'Morghul le Sans-Visage',
    title: 'Chevalier Pénitent du Gouffre',
    role: 'Rempart',
    portrait: './assets/merc-morghul.jpg',
    lore: "Jadis garde royal de la Couronne, il a scellé son heaume pour l'éternité après avoir échoué à empêcher la trahison de Malakor.",
    quote: '« Mon bouclier ne tombera qu’avec le dernier éclat. »',
    recruitShardCost: 35,
    skillName: 'Rempart des Âmes',
    skillDesc: 'Frappe l’ennemi (105% Force) et accorde un bouclier protecteur au Héros.',
    skillType: 'shield_ally',
    skillPower: 1.05,
    baseAtk: 24,
    baseHp: 320,
    baseDef: 26,
  },
  {
    id: 'merc_seraphia',
    name: 'Séraphia des Ossuaires',
    title: 'Sœur Rebelle du Voile Rouge',
    role: 'Soutien',
    portrait: './assets/merc-seraphia.jpg',
    lore: "Sœur cadette de la Reine Maudite Séraphine, elle utilise la liturgie écarlate pour recoudre les blessures des porteurs d'éclats.",
    quote: '« Tant que mon chant résonne, la mort attendra. »',
    recruitShardCost: 55,
    skillName: 'Chœur de Sang Pur',
    skillDesc: 'Inflige des dégâts spectraux et restaure 12% des PV max du Héros.',
    skillType: 'heal_ally',
    skillPower: 1.0,
    baseAtk: 30,
    baseHp: 240,
    baseDef: 16,
  },
  {
    id: 'merc_kaelen',
    name: 'Kaelen Brise-Chaînes',
    title: 'Champion Rebelle d’Ur-Korrakh',
    role: 'Assaut',
    portrait: './assets/hero-korrakhi.jpg',
    lore: "Gladiateur invaincu des fosses volcaniques ayant arraché les chaînes d'un Titan mineur à mains nues.",
    quote: '« Plus le colosse est haut, plus le fracas est doux ! »',
    recruitShardCost: 80,
    skillName: 'Pluie Volcanique',
    skillDesc: 'Déchaîne une onde de magma sur TOUS les ennemis (115% Force).',
    skillType: 'aoe',
    skillPower: 1.15,
    baseAtk: 38,
    baseHp: 270,
    baseDef: 18,
  },
  {
    id: 'merc_vaelor',
    name: 'Archonte Vaelor Repenti',
    title: 'Spectre Astral de Vael-Mor',
    role: 'Occulte',
    portrait: './assets/hero-morven.jpg',
    lore: "Un ancien seigneur érudit dont la lanterne astrale dissout l'armure d'obsidienne des géants corrompus.",
    quote: '« Je connais la faille gravée dans chaque relique maudite. »',
    recruitShardCost: 120,
    skillName: 'Malédiction Brise-Écaille',
    skillDesc: 'Frappe (130% Force) et affaiblit la Défense du Boss de 20%.',
    skillType: 'weaken_boss',
    skillPower: 1.3,
    baseAtk: 44,
    baseHp: 250,
    baseDef: 19,
  },
  {
    id: 'merc_gorgon_scion',
    name: 'Ignis, Rejeton de Fournaise',
    title: 'Golem Asservi de Mâchefer',
    role: 'Assaut',
    portrait: './assets/merc-ignis.jpg',
    lore: "Forgé à partir du cœur ardent arraché à Gorgoroth, ce colosse miniature obéit désormais au porteur de l'Anneau.",
    quote: '« FEU... FER... ANÉANTIR LES FAUX ROIS. »',
    recruitShardCost: 180,
    skillName: 'Éruption de Mâchefer',
    skillDesc: 'Bombardement en fusion sur tous les ennemis (145% Force).',
    skillType: 'aoe',
    skillPower: 1.45,
    baseAtk: 54,
    baseHp: 380,
    baseDef: 28,
  },
];

export const CAMPAIGN_CHAPTERS: CampaignChapter[] = [
  {
    id: 1,
    title: 'Acte I — Les Forges Calcinées',
    region: 'Vallée de Mâchefer',
    synopsis:
      "Au pied de Khar-Vael, les hauts-fourneaux royaux crachent une fumée sanglante. Le Titan forgeron Gorgoroth, rendu fou par le premier Éclat d'Obsidienne, forge des légions d'acier possédé.",
    bossName: 'Gorgoroth, Duc de Mâchefer',
    bossPortrait: './assets/titan-gorgoroth.jpg',
    stages: [
      {
        id: 'c1_s1',
        chapterId: 1,
        stageNumber: 1,
        name: '1-1. La Route des Suppliciés',
        subtitle: 'Avant-poste ravagé aux portes du Sanctuaire',
        energyCost: 5,
        recommendedPower: 180,
        introDialogue: [
          {
            speaker: MENTOR_NPCS.vespera.name,
            title: MENTOR_NPCS.vespera.title,
            portrait: MENTOR_NPCS.vespera.portrait,
            text: "Approche, Porteur d'Éclat. Entends-tu les marteaux résonner sous la cendre ? Les éclaireurs de Gorgoroth encerclent déjà Khar-Vael.",
          },
          {
            speaker: 'Lyra la Louve de Cendre',
            title: 'Mercenaire Alliée',
            portrait: './assets/merc-lyra.jpg',
            text: "Mes dagues sont prêtes. Frappons leur patrouille avant qu'ils ne sonnent le cor de siège !",
          },
        ],
        enemies: [
          {
            id: 'e_ash_hound',
            name: 'Écorcheur de Cendre',
            title: 'Pilleur Asservi',
            portrait: './assets/hero-korrakhi.jpg',
            level: 1,
            hp: 210,
            atk: 24,
            def: 8,
            crit: 5,
          },
          {
            id: 'e_iron_guard',
            name: 'Sentinelle de Laitier',
            title: 'Soldat de Mâchefer',
            portrait: './assets/merc-morghul.jpg',
            level: 2,
            hp: 260,
            atk: 28,
            def: 12,
            crit: 6,
          },
        ],
        rewards: { xp: 75, silver: 160, rubies: 8, soulShards: 8, dropChance: 0.65, guaranteedRarity: 'green' },
      },
      {
        id: 'c1_s2',
        chapterId: 1,
        stageNumber: 2,
        name: '1-2. Le Pont des Chaînes Rouges',
        subtitle: 'Viaduc suspendu au-dessus des rivières de lave',
        energyCost: 6,
        recommendedPower: 290,
        enemies: [
          {
            id: 'e_chain_brute',
            name: 'Bourreau Ferré',
            title: 'Geôlier du Pont',
            portrait: './assets/hero-valdris.jpg',
            level: 3,
            hp: 370,
            atk: 38,
            def: 16,
            crit: 8,
          },
          {
            id: 'e_pyre_acolyte',
            name: 'Attiseur du Brasier',
            title: 'Fanatique du Feu Noir',
            portrait: './assets/hero-morven.jpg',
            level: 3,
            hp: 310,
            atk: 44,
            def: 12,
            crit: 12,
          },
        ],
        rewards: { xp: 115, silver: 240, rubies: 10, soulShards: 10, dropChance: 0.55 },
      },
      {
        id: 'c1_s3',
        chapterId: 1,
        stageNumber: 3,
        name: '1-3. Cathédrale-Fournaise (BOSS)',
        subtitle: 'Trône d’enclume du Premier Titan Maudit',
        energyCost: 8,
        recommendedPower: 430,
        introDialogue: [
          {
            speaker: 'Gorgoroth, Duc de Mâchefer',
            title: 'Premier Titan Maudit',
            portrait: './assets/titan-gorgoroth.jpg',
            text: "MISÉRABLES ÉTINCELLES ! J'ai forgé les couronnes de vos ancêtres, et je fondrai vos os pour couler le trône de Malakor !",
          },
          {
            speaker: MENTOR_NPCS.torvald.name,
            title: MENTOR_NPCS.torvald.title,
            portrait: MENTOR_NPCS.torvald.portrait,
            text: "Vise la fissure au centre de son plastron incandescent ! Libère mon ancien maître de sa folie !",
          },
        ],
        victoryDialogue: [
          {
            speaker: MENTOR_NPCS.vespera.name,
            title: MENTOR_NPCS.vespera.title,
            portrait: MENTOR_NPCS.vespera.portrait,
            text: "Le colosse de fer s'effondre... et le Premier Éclat d'Obsidienne est entre nos mains. Mais écoute : les cloches funèbres des Ossuaires viennent de sonner.",
          },
        ],
        enemies: [
          {
            id: 'boss_gorgoroth',
            name: 'Gorgoroth',
            title: 'Titan Maudit de Mâchefer',
            portrait: './assets/titan-gorgoroth.jpg',
            level: 5,
            hp: 1050,
            atk: 64,
            def: 26,
            crit: 14,
            isBoss: true,
            specialMoveName: 'Marteau d’Apocalypse Fondue',
          },
        ],
        rewards: {
          xp: 240,
          silver: 520,
          rubies: 25,
          soulShards: 22,
          dropChance: 1.0,
          guaranteedRarity: 'purple',
        },
      },
    ],
  },
  {
    id: 2,
    title: 'Acte II — La Nécropole des Noces Rouges',
    region: 'Ossuaire Royal de Vael-Mor',
    synopsis:
      "Dans les cryptes d'albâtre souillées de pourpre, la Reine-Titan Séraphine pleure des larmes de sang. Quiconque entend son chant funèbre rejoint son armée de fiancés spectraux.",
    bossName: 'Séraphine, Reine des Ossuaires',
    bossPortrait: './assets/titan-seraphine.jpg',
    stages: [
      {
        id: 'c2_s1',
        chapterId: 2,
        stageNumber: 1,
        name: '2-1. Allée des Couronnes Fendues',
        subtitle: 'Jardins pétrifiés sous la brume écarlate',
        energyCost: 7,
        recommendedPower: 620,
        introDialogue: [
          {
            speaker: MENTOR_NPCS.nyxia.name,
            title: MENTOR_NPCS.nyxia.title,
            portrait: MENTOR_NPCS.nyxia.portrait,
            text: "Ne regarde jamais le voile de Séraphine sans protection. Même les chevaliers les plus fiers ont retourné leur lame contre leurs frères ici.",
          },
        ],
        enemies: [
          {
            id: 'e_bone_knight',
            name: 'Chevalier du Deuil',
            title: 'Prétendant Déchu',
            portrait: './assets/merc-morghul.jpg',
            level: 6,
            hp: 620,
            atk: 68,
            def: 30,
            crit: 12,
          },
          {
            id: 'e_veil_witch',
            name: 'Pleureuse d’Albâtre',
            title: 'Chanteuse Maudite',
            portrait: './assets/titan-seraphine.jpg',
            level: 6,
            hp: 520,
            atk: 78,
            def: 22,
            crit: 16,
          },
        ],
        rewards: { xp: 280, silver: 580, rubies: 15, soulShards: 16, dropChance: 0.6 },
      },
      {
        id: 'c2_s2',
        chapterId: 2,
        stageNumber: 2,
        name: '2-2. Le Banquet des Sans-Souffle',
        subtitle: 'Grande nef engloutie dans les ronces noires',
        energyCost: 8,
        recommendedPower: 850,
        enemies: [
          {
            id: 'e_crimson_duelist',
            name: 'Chambellan Écorché',
            title: 'Garde du Banquet',
            portrait: './assets/hero-morven.jpg',
            level: 8,
            hp: 780,
            atk: 88,
            def: 34,
            crit: 18,
          },
          {
            id: 'e_ossuary_warden',
            name: 'Colosse d’Ivoire Noir',
            title: 'Porteur du Cercueil',
            portrait: './assets/titan-gorgoroth.jpg',
            level: 8,
            hp: 920,
            atk: 76,
            def: 42,
            crit: 10,
          },
        ],
        rewards: { xp: 360, silver: 760, rubies: 18, soulShards: 20, dropChance: 0.65 },
      },
      {
        id: 'c2_s3',
        chapterId: 2,
        stageNumber: 3,
        name: '2-3. Autel du Voile Sanglant (BOSS)',
        subtitle: 'Sanctuaire intime de la Reine-Titan trahie',
        energyCost: 10,
        recommendedPower: 1150,
        introDialogue: [
          {
            speaker: 'Séraphine, Reine des Ossuaires',
            title: 'Deuxième Titan Maudit',
            portrait: './assets/titan-seraphine.jpg',
            text: "Malakor m'avait promis l'éternité... et il ne m'a laissé qu'un trône de cendres et d'os ! Venez danser dans mon linceul, petits mortels !",
          },
        ],
        victoryDialogue: [
          {
            speaker: 'Séraphine (Libérée)',
            title: 'Esprit Apaisé',
            portrait: './assets/titan-seraphine.jpg',
            text: "Merci... Le froid recule enfin. Prenez mon Éclat, et méfiez-vous des profondeurs : Kragmôr ronge les racines mêmes du continent...",
          },
        ],
        enemies: [
          {
            id: 'boss_seraphine',
            name: 'Reine Séraphine',
            title: 'Souveraine des Ossuaires',
            portrait: './assets/titan-seraphine.jpg',
            level: 10,
            hp: 2150,
            atk: 118,
            def: 48,
            crit: 22,
            isBoss: true,
            specialMoveName: 'Valse des Mille Lames Fantômes',
          },
        ],
        rewards: {
          xp: 520,
          silver: 1150,
          rubies: 35,
          soulShards: 32,
          dropChance: 1.0,
          guaranteedRarity: 'legendary',
        },
      },
    ],
  },
  {
    id: 3,
    title: 'Acte III — Les Abîmes de Sang-Roche',
    region: 'Gouffre Sismique de S-Gravare',
    synopsis:
      "Sous les montagnes brisées sommeille Kragmôr, le plus massif des Titans anciens. Ses rugissements fissurent les murailles des citadelles et réveillent les bêtes primordiales.",
    bossName: 'Kragmôr l’Avaleur de Rocs',
    bossPortrait: './assets/titan-kragmor.jpg',
    stages: [
      {
        id: 'c3_s1',
        chapterId: 3,
        stageNumber: 1,
        name: '3-1. Galeries du Cristal Noir',
        subtitle: 'Mines abandonnées saturées d’énergie maudite',
        energyCost: 9,
        recommendedPower: 1500,
        enemies: [
          {
            id: 'e_basalt_stalker',
            name: 'Rôdeur de Basalte',
            title: 'Prédateur Souterrain',
            portrait: './assets/merc-lyra.jpg',
            level: 12,
            hp: 1250,
            atk: 132,
            def: 56,
            crit: 16,
          },
          {
            id: 'e_crystal_fiend',
            name: 'Dévoreur de Rubis',
            title: 'Monstre Cristallin',
            portrait: './assets/titan-kragmor.jpg',
            level: 12,
            hp: 1450,
            atk: 124,
            def: 68,
            crit: 12,
          },
        ],
        rewards: { xp: 640, silver: 1400, rubies: 22, soulShards: 26, dropChance: 0.65 },
      },
      {
        id: 'c3_s2',
        chapterId: 3,
        stageNumber: 2,
        name: '3-2. Les Piliers Fendus',
        subtitle: 'Colonnes cyclopéennes soutenant le continent',
        energyCost: 10,
        recommendedPower: 1950,
        enemies: [
          {
            id: 'e_abyss_herald',
            name: 'Héraut Sismique',
            title: 'Prêtre de Kragmôr',
            portrait: './assets/hero-korrakhi.jpg',
            level: 14,
            hp: 1750,
            atk: 165,
            def: 75,
            crit: 18,
          },
        ],
        rewards: { xp: 820, silver: 1780, rubies: 26, soulShards: 30, dropChance: 0.7 },
      },
      {
        id: 'c3_s3',
        chapterId: 3,
        stageNumber: 3,
        name: '3-3. Le Cœur de la Montagne Noire (BOSS)',
        subtitle: 'Prison titanesque de Kragmôr',
        energyCost: 12,
        recommendedPower: 2500,
        introDialogue: [
          {
            speaker: 'Kragmôr l’Avaleur de Rocs',
            title: 'Troisième Titan Maudit',
            portrait: './assets/titan-kragmor.jpg',
            text: "LA TERRE M'APPARTIENT ! JE BROIERAI VOS CITADELLES COMME DU SABLE SOUS MES POINGS !",
          },
          {
            speaker: MENTOR_NPCS.vorgath.name,
            title: MENTOR_NPCS.vorgath.title,
            portrait: MENTOR_NPCS.vorgath.portrait,
            text: "Tiens bon, champion ! Si Kragmôr brise le dernier pilier, Khar-Vael tout entière sombrera dans la lave !",
          },
        ],
        enemies: [
          {
            id: 'boss_kragmor',
            name: 'Kragmôr',
            title: 'Titan Primordial de Basalte',
            portrait: './assets/titan-kragmor.jpg',
            level: 16,
            hp: 4600,
            atk: 215,
            def: 105,
            crit: 18,
            isBoss: true,
            specialMoveName: 'Cataclysme Tectonique',
          },
        ],
        rewards: {
          xp: 1200,
          silver: 2600,
          rubies: 50,
          soulShards: 45,
          dropChance: 1.0,
          guaranteedRarity: 'legendary',
        },
      },
    ],
  },
  {
    id: 4,
    title: 'Acte IV — Citadelle de l’Éclipse',
    region: 'Marches du Soleil Noir',
    synopsis:
      "La garde impériale des Sans-Couronne défend l'escalier céleste menant au trône de Malakor. Seuls les maîtres de guerre aguerris survivent à cette ascension.",
    bossName: 'Draven, Grand Maréchal de l’Éclipse',
    bossPortrait: './assets/merc-morghul.jpg',
    stages: [
      {
        id: 'c4_s1',
        chapterId: 4,
        stageNumber: 1,
        name: '4-1. Remparts de l’Aube Morte',
        subtitle: 'Première enceinte impériale',
        energyCost: 12,
        recommendedPower: 3300,
        enemies: [
          {
            id: 'e_eclipse_legion',
            name: 'Centurion de l’Éclipse',
            title: 'Légion de Malakor',
            portrait: './assets/hero-valdris.jpg',
            level: 19,
            hp: 2900,
            atk: 245,
            def: 120,
            crit: 20,
          },
        ],
        rewards: { xp: 1450, silver: 3200, rubies: 30, soulShards: 35, dropChance: 0.72 },
      },
      {
        id: 'c4_s2',
        chapterId: 4,
        stageNumber: 2,
        name: '4-2. Cour des Cent Bannières Brûlées',
        subtitle: 'Là où les anciens rois déposèrent les armes',
        energyCost: 12,
        recommendedPower: 4200,
        enemies: [
          {
            id: 'e_inquisitor_eclipse',
            name: 'Inquisiteur Sans-Couronne',
            title: 'Bourreau Impérial',
            portrait: './assets/hero-morven.jpg',
            level: 21,
            hp: 3600,
            atk: 295,
            def: 138,
            crit: 24,
          },
        ],
        rewards: { xp: 1850, silver: 4100, rubies: 35, soulShards: 42, dropChance: 0.78 },
      },
      {
        id: 'c4_s3',
        chapterId: 4,
        stageNumber: 3,
        name: '4-3. Porte du Jugement Noir (BOSS)',
        subtitle: 'Duel contre le bras droit de l’Empereur',
        energyCost: 14,
        recommendedPower: 5200,
        enemies: [
          {
            id: 'boss_draven',
            name: 'Grand Maréchal Draven',
            title: 'Bouclier Noir de Malakor',
            portrait: './assets/merc-morghul.jpg',
            level: 24,
            hp: 7800,
            atk: 360,
            def: 175,
            crit: 24,
            isBoss: true,
            specialMoveName: 'Sentence des Cent Légions',
          },
        ],
        rewards: {
          xp: 2600,
          silver: 5600,
          rubies: 70,
          soulShards: 65,
          dropChance: 1.0,
          guaranteedRarity: 'mythic',
        },
      },
    ],
  },
  {
    id: 5,
    title: 'Acte V — Le Trône d’Obsidienne',
    region: 'Sanctuaire Céleste Brisé',
    synopsis:
      "Sous le Soleil Noir, l'Empereur Malakor vous attend, les éclats de la Couronne lévitant au-dessus de son front cornu. Le destin de S-Gravare se joue par le fer et le sang.",
    bossName: 'Empereur Malakor le Sans-Couronne',
    bossPortrait: './assets/titan-malakor.jpg',
    stages: [
      {
        id: 'c5_s1',
        chapterId: 5,
        stageNumber: 1,
        name: '5-1. Escalier des Dieux Déchus',
        subtitle: 'Marches flottantes dans l’orage d’obsidienne',
        energyCost: 14,
        recommendedPower: 6600,
        enemies: [
          {
            id: 'e_archon_guard',
            name: 'Garde Immortel du Trône',
            title: 'Élu d’Obsidienne',
            portrait: './assets/titan-gorgoroth.jpg',
            level: 26,
            hp: 5900,
            atk: 420,
            def: 205,
            crit: 25,
          },
        ],
        rewards: { xp: 3200, silver: 7200, rubies: 45, soulShards: 55, dropChance: 0.8 },
      },
      {
        id: 'c5_s2',
        chapterId: 5,
        stageNumber: 2,
        name: '5-2. Antichambre de l’Éclipse',
        subtitle: 'Dernier rempart avant le Souverain Maudit',
        energyCost: 15,
        recommendedPower: 8200,
        enemies: [
          {
            id: 'e_twin_avatars',
            name: 'Avatar du Soleil Noir',
            title: 'Reflet de la Couronne',
            portrait: './assets/titan-seraphine.jpg',
            level: 28,
            hp: 7400,
            atk: 490,
            def: 235,
            crit: 28,
          },
        ],
        rewards: { xp: 4000, silver: 8900, rubies: 55, soulShards: 68, dropChance: 0.85 },
      },
      {
        id: 'c5_s3',
        chapterId: 5,
        stageNumber: 3,
        name: '5-3. Couronne d’Obsidienne (APOTHÉOSE)',
        subtitle: 'Affrontement final contre l’Empereur des Titans',
        energyCost: 16,
        recommendedPower: 10500,
        introDialogue: [
          {
            speaker: 'Empereur Malakor',
            title: 'Souverain des Titans Maudits',
            portrait: './assets/titan-malakor.jpg',
            text: "Tu m'apportes les éclats que j'avais dispersés... Quelle ironie délicieuse ! Agenouille-toi, ou sois consumé par la Couronne d'Obsidienne !",
          },
          {
            speaker: MENTOR_NPCS.vespera.name,
            title: MENTOR_NPCS.vespera.title,
            portrait: MENTOR_NPCS.vespera.portrait,
            text: "Tout Khar-Vael prie pour ta lame. Brise son règne et deviens le nouveau Souverain de S-Gravare !",
          },
        ],
        victoryDialogue: [
          {
            speaker: MENTOR_NPCS.vespera.name,
            title: MENTOR_NPCS.vespera.title,
            portrait: MENTOR_NPCS.vespera.portrait,
            text: "Malakor est tombé ! L'Éclipse s'entrouvre enfin au-dessus de Khar-Vael... Mais les échos des Titans résonnent encore en mode Cauchemar et dans le Colisée !",
          },
        ],
        enemies: [
          {
            id: 'boss_malakor_story',
            name: 'Empereur Malakor',
            title: 'Seigneur de la Couronne Brisée',
            portrait: './assets/titan-malakor.jpg',
            level: 30,
            hp: 15500,
            atk: 640,
            def: 290,
            crit: 30,
            isBoss: true,
            specialMoveName: 'Apocalypse du Soleil Noir',
          },
        ],
        rewards: {
          xp: 6500,
          silver: 15000,
          rubies: 150,
          soulShards: 120,
          dropChance: 1.0,
          guaranteedRarity: 'mythic',
        },
      },
    ],
  },
];

export const CITADEL_BUILDINGS_META = [
  {
    id: 'keep' as const,
    name: 'Donjon d’Obsidienne',
    icon: '🏰',
    desc: 'Cœur souverain de votre forteresse. Augmente les PV max du Héros de +4% par niveau et débloque la puissance du Bastion.',
    baseSilverCost: 250,
    baseShardCost: 8,
  },
  {
    id: 'mine' as const,
    name: 'Mine d’Argent Noir',
    icon: '⛏️',
    desc: 'Extrait en continu des pièces d’Argent dans les veines volcaniques (+90 Argent / min par niveau).',
    baseSilverCost: 180,
    baseShardCost: 5,
  },
  {
    id: 'soulwell' as const,
    name: 'Puits des Âmes Déchues',
    icon: '🔮',
    desc: 'Capture les esprits errants pour produire passivement des Éclats d’Âme (+2 Éclats / min par niveau).',
    baseSilverCost: 240,
    baseShardCost: 6,
  },
  {
    id: 'barracks' as const,
    name: 'Caserne des Remparts',
    icon: '🛡️',
    desc: 'Entraîne votre garnison : +4% Armure permanente par niveau et bonus de butin lors des Raids de Forteresse.',
    baseSilverCost: 220,
    baseShardCost: 8,
  },
  {
    id: 'altar' as const,
    name: 'Autel des Titans Vaincus',
    icon: '🔥',
    desc: 'Expose vos trophées de guerre : +4% Force permanente par niveau en Campagne, Arène et Colisée.',
    baseSilverCost: 300,
    baseShardCost: 10,
  },
];

export const RIVAL_FORTRESSES = [
  {
    id: 'fort_1',
    lordName: 'Baron Drakhar de Suie',
    fortressName: 'Bastion des Corbeaux',
    portrait: './assets/hero-valdris.jpg',
    powerRatio: 0.82,
    silverLoot: 420,
    shardLoot: 12,
  },
  {
    id: 'fort_2',
    lordName: 'Comtesse Nyxora',
    fortressName: 'Tour des Soupirs Pourpres',
    portrait: './assets/hero-morven.jpg',
    powerRatio: 1.02,
    silverLoot: 720,
    shardLoot: 20,
  },
  {
    id: 'fort_3',
    lordName: 'Seigneur-Guerrier Urkan',
    fortressName: 'Citadelle Brise-Crâne',
    portrait: './assets/hero-korrakhi.jpg',
    powerRatio: 1.25,
    silverLoot: 1180,
    shardLoot: 34,
  },
];

export const PRESET_CLANS = [
  {
    name: 'Légion du Soleil Noir',
    tag: 'NOIR',
    motto: 'Sous l’Éclipse, seuls les loups règnent.',
    members: 28,
    bonusDesc: '+8% Force & +10% Argent en combat',
  },
  {
    name: 'Ordre du Sang-de-Fer',
    tag: 'VALD',
    motto: 'Ni dieu, ni Titan, seulement l’acier.',
    members: 24,
    bonusDesc: '+8% Armure & +10% EXP de Campagne',
  },
  {
    name: 'Pacte des Sans-Couronne',
    tag: 'PACT',
    motto: 'Brisons les trônes et partageons leurs reliques.',
    members: 30,
    bonusDesc: '+6% Critique & +15% Butin d’Arène',
  },
];

export const INITIAL_CHAT_MESSAGES: ChatMessage[] = [
  {
    id: 'm1',
    sender: 'Système',
    badge: '🔥 TITAN',
    channel: 'Système',
    text: "L'Empereur Malakor s'est éveillé dans le Colisée des Titans ! Tous les clans sont appelés aux armes.",
    timestamp: 'À l’instant',
    highlight: true,
  },
  {
    id: 'm2',
    sender: 'Vorgath_Valdr',
    badge: '👑 Rang 1',
    channel: 'Monde',
    text: "Qui ose défier la Légion du Soleil Noir dans l'Arène ce soir ? J'ai raffiné mon Espadon à +12 chez Torvald !",
    timestamp: 'Il y a 2m',
  },
  {
    id: 'm3',
    sender: 'Nyx_Morven',
    badge: '🦅 Archonte',
    channel: 'Monde',
    text: "Conseil aux nouveaux Porteurs : recrutez Morghul ou Séraphia dès que vous avez assez d'Éclats d'Âme, ça change tout contre Séraphine à l'Acte II.",
    timestamp: 'Il y a 4m',
  },
  {
    id: 'm4',
    sender: 'Korrakh_Rex',
    badge: '🩸 Gladiateur',
    channel: 'Clan',
    text: "N'oubliez pas de récolter votre Mine d'Argent Noir dans la Citadelle avant de lancer vos raids !",
    timestamp: 'Il y a 6m',
  },
];

export const INITIAL_QUESTS: QuestProgress[] = [
  {
    id: 'q_arena_3',
    title: 'Baptême du Sang dans l’Arène',
    description: 'Remporter 3 duels dans l’Arène Sanglante.',
    category: 'arena',
    current: 0,
    target: 3,
    claimed: false,
    rewardSilver: 600,
    rewardRubies: 25,
    rewardShards: 15,
    rewardCrystals: { crystal_fer: 3, crystal_acier: 1 },
  },
  {
    id: 'q_camp_3',
    title: 'Briseur de Chaînes',
    description: 'Terminer 3 étapes de la Campagne Historique.',
    category: 'campaign',
    current: 0,
    target: 3,
    claimed: false,
    rewardSilver: 800,
    rewardRubies: 35,
    rewardShards: 25,
    rewardCrystals: { crystal_fer: 4, crystal_acier: 1 },
  },
  {
    id: 'q_forge_2',
    title: 'Bénédiction de Torvald',
    description: 'Raffiner un équipement 2 fois dans la Forge Maudite.',
    category: 'forge',
    current: 0,
    target: 2,
    claimed: false,
    rewardSilver: 500,
    rewardRubies: 20,
    rewardShards: 15,
    rewardCrystals: { crystal_fer: 3 },
  },
  {
    id: 'q_boss_1',
    title: 'Défi au Titan Mondial',
    description: 'Attaquer le Titan Mondial dans le Colisée.',
    category: 'boss',
    current: 0,
    target: 1,
    claimed: false,
    rewardSilver: 900,
    rewardRubies: 40,
    rewardShards: 30,
    rewardCrystals: { crystal_fer: 3, crystal_acier: 2 },
  },
  {
    id: 'q_citadel_2',
    title: 'Bâtisseur de Khar-Vael',
    description: 'Améliorer 2 fois un bâtiment de votre Citadelle d’Obsidienne.',
    category: 'citadel',
    current: 0,
    target: 2,
    claimed: false,
    rewardSilver: 700,
    rewardRubies: 30,
    rewardShards: 20,
    rewardCrystals: { crystal_fer: 3, crystal_acier: 1 },
  },
];

/* ------------------------------------------------------------------ */
/* QUÊTES JOURNALIÈRES — source principale de cristaux                */
/* ------------------------------------------------------------------ */

/**
 * Les cristaux s'obtiennent en accomplissant des quêtes. Pour que le flux ne
 * s'arrête jamais (les 5 décrets royaux ne sont réclamables qu'une fois),
 * ces quêtes journalières se réinitialisent chaque jour.
 */
export const DAILY_QUESTS: QuestProgress[] = [
  {
    id: 'qd_camp',
    title: 'Patrouille Quotidienne',
    description: 'Terminer 1 étape de la Campagne Historique.',
    category: 'campaign',
    current: 0,
    target: 1,
    claimed: false,
    rewardSilver: 250,
    rewardRubies: 0,
    rewardShards: 0,
    rewardCrystals: { crystal_fer: 2 },
    daily: true,
  },
  {
    id: 'qd_arena',
    title: 'Duel Quotidien',
    description: 'Remporter 1 duel dans l’Arène Sanglante.',
    category: 'arena',
    current: 0,
    target: 1,
    claimed: false,
    rewardSilver: 250,
    rewardRubies: 0,
    rewardShards: 0,
    rewardCrystals: { crystal_fer: 2 },
    daily: true,
  },
  {
    id: 'qd_forge',
    title: 'Forge Quotidienne',
    description: 'Raffiner 1 équipement dans la Forge Maudite.',
    category: 'forge',
    current: 0,
    target: 1,
    claimed: false,
    rewardSilver: 200,
    rewardRubies: 0,
    rewardShards: 0,
    rewardCrystals: { crystal_fer: 2 },
    daily: true,
  },
  {
    id: 'qd_citadel',
    title: 'Veille de la Citadelle',
    description: 'Améliorer 1 bâtiment de votre Citadelle d’Obsidienne.',
    category: 'citadel',
    current: 0,
    target: 1,
    claimed: false,
    rewardSilver: 250,
    rewardRubies: 0,
    rewardShards: 0,
    rewardCrystals: { crystal_fer: 2 },
    daily: true,
  },
  {
    id: 'qd_boss',
    title: 'Assaut Quotidien',
    description: 'Attaquer le Titan Mondial dans le Colisée.',
    category: 'boss',
    current: 0,
    target: 1,
    claimed: false,
    rewardSilver: 400,
    rewardRubies: 0,
    rewardShards: 0,
    rewardCrystals: { crystal_acier: 2 },
    daily: true,
  },
];

/** Clé du jour courant (AAAA-MM-JJ), utilisée pour la réinitialisation. */
export function todayKey(): string {
  const d = new Date();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Ajoute les quêtes journalières manquantes et remet à zéro celles du jour précédent. */
export function ensureDailyQuests(existing: QuestProgress[] | undefined): QuestProgress[] {
  const list = existing || [];
  const dailyById = new Map(list.filter((q) => q.daily).map((q) => [q.id, q]));
  return DAILY_QUESTS.map((template) => {
    const current = dailyById.get(template.id);
    return current ? { ...template, ...current, daily: true } : { ...template };
  });
}

const RIVAL_NAMES: { name: string; title: string; clan: string; gender: 'homme' | 'femme' }[] = [
  { name: 'Aldric Sang-Noir', title: 'Chevalier Renégat', clan: 'NOIR', gender: 'homme' },
  { name: 'Kaelia l’Écorcheuse', title: 'Duelliste des Fosses', clan: 'PACT', gender: 'femme' },
  { name: 'Thorgar Brise-Fer', title: 'Seigneur d’Ur-Korrakh', clan: 'VALD', gender: 'homme' },
  { name: 'Vesperius d’Ombre', title: 'Archonte Sang-Dragon', clan: 'NOIR', gender: 'homme' },
  { name: 'Sélène Lame-Froide', title: 'Exécutrice Royale', clan: 'VALD', gender: 'femme' },
  { name: 'Drakkon le Cruel', title: 'Pilleur des Trois Flammes', clan: 'PACT', gender: 'homme' },
  { name: 'Malrik Cœur-Cendre', title: 'Porte-Bannière Déchu', clan: 'NOIR', gender: 'homme' },
  { name: 'Ysolde des Ronces', title: 'Oracle Interdite', clan: 'VALD', gender: 'femme' },
];

export function generateArenaRivals(heroLevel: number, heroPower: number): ArenaRival[] {
  const tiers = [
    { mult: 0.82, honor: 28, silverMult: 0.9, labelOffset: -1 },
    { mult: 1.0, honor: 45, silverMult: 1.25, labelOffset: 0 },
    { mult: 1.18, honor: 70, silverMult: 1.75, labelOffset: 1 },
  ];

  const lineages: ('humain' | 'demon' | 'triad')[] = ['humain', 'demon', 'triad'];
  const classes: ('executeur' | 'rempart' | 'oracle')[] = ['executeur', 'rempart', 'oracle'];
  const shuffled = [...RIVAL_NAMES].sort(() => Math.random() - 0.5);

  return tiers.map((tier, idx) => {
    const pick = shuffled[idx];
    const lvl = Math.max(1, heroLevel + tier.labelOffset);
    const targetPower = Math.max(140, Math.round(heroPower * tier.mult));
    const atk = Math.max(22, Math.round(targetPower * 0.14));
    const hp = Math.max(220, Math.round(targetPower * 1.15));
    const def = Math.max(10, Math.round(targetPower * 0.075));

    return {
      id: `rival_${Date.now()}_${idx}`,
      name: pick.name,
      title: pick.title,
      clanTag: pick.clan,
      lineage: lineages[idx % 3],
      gender: pick.gender,
      classId: classes[(idx + heroLevel) % 3],
      level: lvl,
      power: targetPower,
      hp,
      atk,
      def,
      crit: 10 + idx * 4,
      honorReward: tier.honor,
      silverReward: Math.round((150 + heroLevel * 55) * tier.silverMult),
    };
  });
}

export const STATIC_LEADERBOARD = [
  { rank: 1, name: 'Vorgath_Valdr', clan: 'NOIR', title: 'Souverain d’Obsidienne', honor: 3420, power: 14850 },
  { rank: 2, name: 'Impératrice_Nyx', clan: 'PACT', title: 'Souverain d’Obsidienne', honor: 2890, power: 12340 },
  { rank: 3, name: 'Korrakh_Rex', clan: 'VALD', title: 'Archonte de Guerre', honor: 1940, power: 9420 },
  { rank: 4, name: 'Sélène_Morv', clan: 'NOIR', title: 'Archonte de Guerre', honor: 1580, power: 7810 },
  { rank: 5, name: 'Torvald_Fils', clan: 'VALD', title: 'Pourfendeur de Géants', honor: 1120, power: 5490 },
  { rank: 6, name: 'Cendre_Noire', clan: 'PACT', title: 'Gladiateur Écarlate', honor: 690, power: 3180 },
  { rank: 7, name: 'Draven_Ombre', clan: 'NOIR', title: 'Gladiateur Écarlate', honor: 440, power: 1890 },
  { rank: 8, name: 'Alaric_Fer', clan: 'VALD', title: 'Fer-Juré du Gouffre', honor: 210, power: 920 },
];
