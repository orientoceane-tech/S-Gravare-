/**
 * S-GRAVARE — MERCENAIRES, GRADES, FRAGMENTS ET COMPAGNONS
 *
 * Ce fichier ne contient que des RÈGLES et des tables. Aucune statistique
 * existante n'y est modifiée : les valeurs de combat viennent toujours des
 * définitions déjà en place (MERCENARIES / MythicMercenaryDef).
 */

import type {
  CompanionElement,
  CompanionStage,
  MercenaryGrade,
  MercenaryRace,
} from '../types/game';

/* ------------------------------------------------------------------ */
/* GRADES S → SS                                                      */
/* ------------------------------------------------------------------ */

/**
 * Deux grades seulement, par décision du créateur.
 *
 * Le grade SS est une amélioration d'IDENTITÉ, jamais un retrait : les étoiles
 * et le niveau du mercenaire sont conservés tels quels.
 */
export const MERC_GRADES: {
  grade: MercenaryGrade;
  label: string;
  /** Fragments nécessaires pour passer à ce grade. */
  fragmentCost: number;
  /** Niveau de mercenaire minimum requis. */
  minLevel: number;
  colorClass: string;
  description: string;
}[] = [
  {
    grade: 'S',
    label: 'Grade S',
    fragmentCost: 0,
    minLevel: 1,
    colorClass: 'text-amber-300',
    description: 'Grade d’origine, obtenu au recrutement.',
  },
  {
    grade: 'SS',
    label: 'Grade SS',
    fragmentCost: 40,
    minLevel: 20,
    colorClass: 'text-fuchsia-300',
    description:
      'Grade d’élite. Purement honorifique : il ne retire ni n’ajoute de puissance, il atteste de la fidélité du pacte.',
  },
];

export const MERC_GRADE_META: Record<MercenaryGrade, (typeof MERC_GRADES)[number]> = {
  S: MERC_GRADES[0],
  SS: MERC_GRADES[1],
};

/** Grade effectif d'un mercenaire, en tolérant les sauvegardes anciennes. */
export function getMercGrade(grade?: MercenaryGrade | null): MercenaryGrade {
  return grade === 'SS' ? 'SS' : 'S';
}

/**
 * Vérifie un passage de grade.
 * Aucun aléatoire : soit c'est possible, soit la raison est renvoyée.
 */
export function checkGradeUp(
  current: MercenaryGrade | undefined,
  level: number,
  fragments: number
): { allowed: boolean; reason?: 'max' | 'level' | 'fragments'; cost: number } {
  const grade = getMercGrade(current);
  if (grade === 'SS') return { allowed: false, reason: 'max', cost: 0 };
  const target = MERC_GRADE_META.SS;
  if (level < target.minLevel) {
    return { allowed: false, reason: 'level', cost: target.fragmentCost };
  }
  if (fragments < target.fragmentCost) {
    return { allowed: false, reason: 'fragments', cost: target.fragmentCost };
  }
  return { allowed: true, cost: target.fragmentCost };
}

/* ------------------------------------------------------------------ */
/* FRAGMENTS DE RACE                                                  */
/* ------------------------------------------------------------------ */

/**
 * Chaque mercenaire appartient à une race (Humain, Démon, Triad).
 * Le coût de recrutement est exprimé en fragments de SA race : impossible de
 * recruter un Démon avec des fragments Humains.
 */
export const MERC_RACE_BY_ID: Record<string, MercenaryRace> = {
  merc_lyra: 'humain',
  merc_morghul: 'demon',
  merc_seraphia: 'demon',
  merc_kaelen: 'triad',
  merc_vaelor: 'triad',
  merc_gorgon_scion: 'demon',
};

export const RACE_FRAGMENT_META: Record<
  MercenaryRace,
  { label: string; icon: string; colorClass: string }
> = {
  humain: { label: 'Fragments Humains', icon: '🜂', colorClass: 'text-amber-300' },
  demon: { label: 'Fragments Démoniaques', icon: '🜄', colorClass: 'text-red-300' },
  triad: { label: 'Fragments Triad', icon: '🜃', colorClass: 'text-emerald-300' },
};

/** Race d'un mercenaire ; « humain » par défaut si l'id est inconnu. */
export function getMercRace(mercId: string): MercenaryRace {
  return MERC_RACE_BY_ID[mercId] || 'humain';
}

/**
 * Coût de recrutement en fragments.
 *
 * On réutilise EXACTEMENT le coût déjà validé en Éclats d'Âme : le passage aux
 * fragments ne doit pas rendre un mercenaire plus cher ni moins cher.
 */
export function mercFragmentCost(recruitShardCost: number): number {
  return Math.max(0, Math.round(recruitShardCost));
}

/**
 * Les fragments sont-ils suffisants ? `fragments` est le solde de la race.
 */
export function canRecruitWithFragments(
  fragmentsOwned: number,
  recruitShardCost: number
): boolean {
  return fragmentsOwned >= mercFragmentCost(recruitShardCost);
}

/* ------------------------------------------------------------------ */
/* COMPAGNONS ÉLÉMENTAIRES (remplacement visuel des montures)          */
/* ------------------------------------------------------------------ */

/**
 * Quatre éléments, trois stades. PUREMENT VISUEL : aucune entrée de cette
 * table n'est lue par computeHeroStats. Les montures conservent leurs bonus
 * dans le moteur de puissance, pour ne retirer de puissance à personne.
 */
export const COMPANION_ELEMENTS: {
  element: CompanionElement;
  label: string;
  icon: string;
  colorClass: string;
  glowClass: string;
  lore: string;
}[] = [
  {
    element: 'feu',
    label: 'Braise',
    icon: '🔥',
    colorClass: 'text-orange-300',
    glowClass: 'shadow-[0_0_18px_rgba(249,115,22,0.35)]',
    lore: 'Né d’une étincelle de forge, il suit son porteur en crépitant.',
  },
  {
    element: 'eau',
    label: 'Onde',
    icon: '💧',
    colorClass: 'text-sky-300',
    glowClass: 'shadow-[0_0_18px_rgba(56,189,248,0.35)]',
    lore: 'Une goutte vivante des puits de Vael-Mor, silencieuse et fidèle.',
  },
  {
    element: 'terre',
    label: 'Racine',
    icon: '🪨',
    colorClass: 'text-emerald-300',
    glowClass: 'shadow-[0_0_18px_rgba(52,211,153,0.35)]',
    lore: 'Éclat de pierre animé, mémoire des montagnes écrasées.',
  },
  {
    element: 'air',
    label: 'Souffle',
    icon: '🌪️',
    colorClass: 'text-cyan-200',
    glowClass: 'shadow-[0_0_18px_rgba(165,243,252,0.35)]',
    lore: 'Un tourbillon apprivoisé qui danse autour des épaules.',
  },
];

export const COMPANION_ELEMENT_META = Object.fromEntries(
  COMPANION_ELEMENTS.map((c) => [c.element, c])
) as Record<CompanionElement, (typeof COMPANION_ELEMENTS)[number]>;

/** Trois stades, uniquement esthétiques. */
export const COMPANION_STAGE_LABELS: Record<CompanionStage, string> = {
  1: 'Éveillé',
  2: 'Harmonisé',
  3: 'Transcendant',
};

/** Un stade n'est jamais perdu : la fonction ne fait que plafonner. */
export function clampCompanionStage(stage: number): CompanionStage {
  if (stage >= 3) return 3;
  if (stage >= 2) return 2;
  return 1;
}

/**
 * Conversion d'une monture existante en compagnon VISUEL.
 *
 * La monture n'est jamais supprimée : `activeMountId` et `mounts` restent en
 * place, donc les bonus de puissance sont conservés. On ne fait qu'ajouter un
 * compagnon dont l'élément est déduit du nom de la monture.
 */
const MOUNT_ELEMENT_HINTS: { match: RegExp; element: CompanionElement }[] = [
  { match: /cendre|loup|braise|feu|flamme|wyrm|obsidienne/i, element: 'feu' },
  { match: /spectral|os|astral|glace|gel/i, element: 'eau' },
  { match: /terre|pierre|roc|colosse|golem/i, element: 'terre' },
  { match: /aile|vent|ciel|plume|orage/i, element: 'air' },
];

export function companionElementFromMountName(name: string): CompanionElement {
  const found = MOUNT_ELEMENT_HINTS.find((h) => h.match.test(name));
  return found ? found.element : 'terre';
}

/* ------------------------------------------------------------------ */
/* ÉQUIPEMENTS DE MERCENAIRE — RÈGLES VALIDÉES                        */
/* ------------------------------------------------------------------ */

/**
 * Quatre emplacements, communs à tous les mercenaires :
 *   griffe  → Griffe de l'ours
 *   dent    → Dent de dinosaure
 *   aile    → Aile de démon
 *   hache   → Hache de guerre
 *
 * RÈGLES :
 *  • Chaque pièce appartient à UN mercenaire (identifiant unique par couple
 *    mercenaire + emplacement) et n'est JAMAIS transférable.
 *  • Aucune revente : une pièce possédée ne peut pas être revendue, donnée ni
 *    démantelée.
 *  • À l'achat, la pièce est de rareté BLANCHE : le palier Bleu, encore vide,
 *    n'est donc jamais distribué — conformément à la décision en attente.
 *  • Le prix de référence est celui déjà fixé par le créateur : 200 CRISTAUX
 *    (et non les 200 diamants du brief initial, contradiction signalée).
 */
export const MERC_GEAR_RULES = {
  /** Un seul achat possible par emplacement et par mercenaire. */
  onePerSlot: true,
  /** Jamais revendable, jamais transférable. */
  sellable: false,
  transferable: false,
  /** Rareté à l'acquisition (palier Blanc = le plus bas). */
  purchaseRarity: 'white',
  /** Prix en cristaux, déjà retenu par le créateur. */
  crystalPrice: 200,
} as const;

/** Identifiant unique et stable d'une pièce : « mercId:slot ». */
export function mercGearId(mercId: string, slot: string): string {
  return `${mercId}:${slot}`;
}

/**
 * L'identifiant appartient-il bien à ce mercenaire ?
 * Empêche le transfert d'une pièce d'un mercenaire à un autre.
 */
export function isMercGearOwner(gearId: string, mercId: string): boolean {
  return gearId.startsWith(`${mercId}:`) && gearId.slice(mercId.length + 1).length > 0;
}

/** Une pièce de mercenaire peut-elle être revendue ? Non, jamais. */
export function canSellMercGear(): boolean {
  return MERC_GEAR_RULES.sellable;
}
