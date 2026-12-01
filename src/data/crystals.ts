import { Rarity } from '../types/game';

/**
 * SYSTÈME D'ÉVEIL — S-Gravare
 *
 * Six catégories de cristaux, du plus bas au mythique. Chaque équipement
 * possède un niveau d'Éveil de 0 à 10 ; chaque palier consomme des cristaux
 * de la catégorie correspondante.
 */

export type CrystalTier = 1 | 2 | 3 | 4 | 5 | 6;

export interface CrystalDefinition {
  tier: CrystalTier;
  id: string;
  name: string;
  icon: string;
  /** Rareté d'équipement qui produit ce cristal au démantèlement. */
  sourceRarity: Rarity;
  colorClass: string;
  borderClass: string;
  bgClass: string;
  glowClass: string;
  description: string;
}

export const CRYSTALS: Record<CrystalTier, CrystalDefinition> = {
  1: {
    tier: 1,
    id: 'crystal_fer',
    name: 'Éclat de Fer',
    icon: '⚪',
    sourceRarity: 'common',
    colorClass: 'text-stone-200',
    borderClass: 'border-stone-500/60',
    bgClass: 'bg-stone-900/70',
    glowClass: 'shadow-[0_0_10px_rgba(214,211,209,0.25)]',
    description: 'Fragment brut arraché aux lames de fer. Éveille un équipement de 0 à 2.',
  },
  2: {
    tier: 2,
    id: 'crystal_acier',
    name: 'Cristal d’Acier',
    icon: '🔹',
    sourceRarity: 'rare',
    colorClass: 'text-sky-300',
    borderClass: 'border-sky-500/60',
    bgClass: 'bg-sky-950/45',
    glowClass: 'shadow-[0_0_10px_rgba(56,189,248,0.3)]',
    description: 'Acier trempé cristallisé sous la cendre. Éveille de 2 à 4.',
  },
  3: {
    tier: 3,
    id: 'crystal_ambre',
    name: 'Ambre Sang-Rune',
    icon: '🟣',
    sourceRarity: 'epic',
    colorClass: 'text-purple-300',
    borderClass: 'border-purple-500/60',
    bgClass: 'bg-purple-950/45',
    glowClass: 'shadow-[0_0_10px_rgba(168,85,247,0.32)]',
    description: 'Résine runique figée autour d’une goutte de sang ancien. Éveille de 4 à 6.',
  },
  4: {
    tier: 4,
    id: 'crystal_royal',
    name: 'Éclat Royal',
    icon: '🟡',
    sourceRarity: 'legendary',
    colorClass: 'text-amber-300',
    borderClass: 'border-amber-500/70',
    bgClass: 'bg-amber-950/45',
    glowClass: 'shadow-[0_0_12px_rgba(245,158,11,0.35)]',
    description: 'Éclat de la Couronne brisée. Éveille de 6 à 8.',
  },
  5: {
    tier: 5,
    id: 'crystal_maudit',
    name: 'Noyau Maudit',
    icon: '🔴',
    sourceRarity: 'cursed',
    colorClass: 'text-red-300',
    borderClass: 'border-red-500/65',
    bgClass: 'bg-red-950/45',
    glowClass: 'shadow-[0_0_12px_rgba(239,68,68,0.38)]',
    description: 'Cœur pulsant d’un Titan maudit. Éveille de 8 à 9.',
  },
  6: {
    tier: 6,
    id: 'crystal_mythique',
    name: 'Cristal Mythique',
    icon: '🌈',
    sourceRarity: 'legendary',
    colorClass: 'text-fuchsia-300',
    borderClass: 'border-fuchsia-400/70',
    bgClass: 'bg-fuchsia-950/45',
    glowClass: 'shadow-[0_0_16px_rgba(232,121,249,0.45)]',
    description: 'Cristal primordial, unique et sans équivalent. Éveille de 9 à 10.',
  },
};

export const CRYSTAL_TIERS: CrystalTier[] = [1, 2, 3, 4, 5, 6];

/** Clé d'inventaire d'un cristal (ex. 'crystal_fer'). */
export function crystalKey(tier: CrystalTier): string {
  return CRYSTALS[tier].id;
}

/* ------------------------------------------------------------------ */
/* ÉVEIL                                                              */
/* ------------------------------------------------------------------ */

export const MAX_AWAKENING = 10;
export const CRYSTALS_PER_FUSION = 5;

/**
 * Table des paliers d'Éveil.
 * `crystalTier` = catégorie exigée pour passer de `from` à `from + 1`.
 */
export interface AwakeningStep {
  from: number;
  to: number;
  crystalTier: CrystalTier;
  amount: number;
  silverCost: number;
  /** Pourcentage de stats ajouté par ce palier (cumulatif). */
  bonusPct: number;
}

export const AWAKENING_STEPS: AwakeningStep[] = [
  { from: 0, to: 1, crystalTier: 1, amount: 3, silverCost: 300, bonusPct: 4 },
  { from: 1, to: 2, crystalTier: 1, amount: 5, silverCost: 450, bonusPct: 4 },
  { from: 2, to: 3, crystalTier: 2, amount: 4, silverCost: 700, bonusPct: 4 },
  { from: 3, to: 4, crystalTier: 2, amount: 7, silverCost: 1000, bonusPct: 4 },
  { from: 4, to: 5, crystalTier: 3, amount: 5, silverCost: 1500, bonusPct: 4 },
  { from: 5, to: 6, crystalTier: 3, amount: 8, silverCost: 2200, bonusPct: 4 },
  { from: 6, to: 7, crystalTier: 4, amount: 6, silverCost: 3200, bonusPct: 4 },
  { from: 7, to: 8, crystalTier: 4, amount: 9, silverCost: 4500, bonusPct: 4 },
  { from: 8, to: 9, crystalTier: 5, amount: 5, silverCost: 6500, bonusPct: 4 },
  { from: 9, to: 10, crystalTier: 6, amount: 3, silverCost: 9000, bonusPct: 4 },
];

export function getAwakeningStep(currentLevel: number): AwakeningStep | null {
  return AWAKENING_STEPS.find((s) => s.from === currentLevel) || null;
}

/** Bonus de stats total (%) procuré par un niveau d'Éveil. */
export function awakeningBonusPct(level: number): number {
  const capped = Math.max(0, Math.min(MAX_AWAKENING, level));
  return capped * 4;
}

/** Libellé d'affichage : « Éveil IV / X ». */
export const ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
export function awakeningLabel(level: number): string {
  return `Éveil ${ROMAN[Math.max(0, Math.min(MAX_AWAKENING, level))]}`;
}

/* ------------------------------------------------------------------ */
/* DÉMANTÈLEMENT & FUSION                                             */
/* ------------------------------------------------------------------ */

/** Cristaux rendus par le démantèlement d'un équipement. */
export const DISMANTLE_YIELD: Record<Rarity, { tier: CrystalTier; amount: number }> = {
  common: { tier: 1, amount: 2 },
  rare: { tier: 2, amount: 2 },
  epic: { tier: 3, amount: 2 },
  legendary: { tier: 4, amount: 3 },
  cursed: { tier: 5, amount: 3 },
};

/** Fusionne 5 cristaux d'une catégorie vers la catégorie supérieure. */
export function fusionTarget(tier: CrystalTier): CrystalTier | null {
  if (tier >= 6) return null;
  return (tier + 1) as CrystalTier;
}

/* ------------------------------------------------------------------ */
/* BOUTIQUE                                                           */
/* ------------------------------------------------------------------ */

/** Prix d'achat en argent, uniquement pour les catégories 1 à 3. */
export const CRYSTAL_SHOP_PRICE: Partial<Record<CrystalTier, number>> = {
  1: 150,
  2: 450,
  3: 1200,
};

/** Équipement mythique d'un mercenaire, vendu en boutique. */
export const MYTHIC_EQUIPMENT_CRYSTAL_PRICE = 200;
