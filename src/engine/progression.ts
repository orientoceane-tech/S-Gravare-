/**
 * RÉGULATION DE LA PROGRESSION — S-Gravare
 *
 * Toutes les limites du jeu sont définies ici, à un seul endroit, pour
 * pouvoir les ajuster sans toucher au reste du code.
 */

export const MAX_HERO_LEVEL = 50;

/** Plafonds d'amélioration (par compte). */
export const CAPS = {
  training: 50,
  /** Plafond absolu du raffinage, atteint au niveau de héros 50. */
  refine: 10,
  mercenaryLevel: 50,
  mercenaryStar: 5,
  mountLevel: 20,
  citadelBuilding: 15,
} as const;

/* ------------------------------------------------------------------ */
/* RAFFINAGE — RÈGLE VALIDÉE                                          */
/* ------------------------------------------------------------------ */

/**
 * Plafond de raffinage d'une pièce, lié au niveau du héros.
 *
 * Règle validée : aucun taux d'échec, coût en argent, plafond lié au niveau
 * du joueur. Le raffinement se débloque donc progressivement :
 *   niveau 1  → +1
 *   niveau 10 → +2
 *   niveau 50 → +10 (plafond absolu)
 *
 * Aucune pièce ne peut jamais dépasser CAPS.refine, et un raffinement déjà
 * acquis n'est JAMAIS retiré si le héros change de niveau.
 */
export function refineCapForLevel(heroLevel: number): number {
  const lvl = Math.max(1, Math.min(MAX_HERO_LEVEL, Math.floor(heroLevel || 1)));
  const fromLevel = 1 + Math.floor((lvl - 1) / 5);
  return Math.max(1, Math.min(CAPS.refine, fromLevel));
}

/** Coût en argent du prochain raffinage d'une pièce. */
export function refineCost(refineLevel: number): number {
  return Math.round(140 * Math.pow(1.38, Math.max(0, refineLevel)));
}

export interface RefineCheck {
  allowed: boolean;
  reason?: 'already-max' | 'level-cap' | 'not-enough-silver';
  cost: number;
  cap: number;
}

/**
 * Vérifie si un raffinage est possible.
 *
 * Il n'y a volontairement AUCUN tirage aléatoire : le raffinage réussit
 * toujours. C'est la différence principale avec l'Éveil, qui réussit aussi
 * mais débloque des classes de relique au lieu de statistiques brutes.
 */
export function checkRefine(
  currentRefine: number,
  heroLevel: number,
  silver: number
): RefineCheck {
  const cap = refineCapForLevel(heroLevel);
  const cost = refineCost(currentRefine);

  if (currentRefine >= CAPS.refine) return { allowed: false, reason: 'already-max', cost, cap };
  if (currentRefine >= cap) return { allowed: false, reason: 'level-cap', cost, cap };
  if (silver < cost) return { allowed: false, reason: 'not-enough-silver', cost, cap };
  return { allowed: true, cost, cap };
}

/**
 * Courbe d'expérience calibrée pour un plafond au niveau 50.
 * Progression régulière jusqu'au niveau 30, puis ralentissement maîtrisé.
 * Total cumulé pour atteindre le niveau 50 : ~93 000 XP
 * (niveau 10 : ~1 500 • niveau 30 : ~20 300 • niveau 40 : ~45 200).
 */
export function xpForNextLevel(level: number): number {
  if (level >= MAX_HERO_LEVEL) return 0;
  const base = Math.round(20 * Math.pow(level, 1.29));
  // Au-delà du niveau 30, chaque palier coûte progressivement plus cher.
  const lateGame = level >= 30 ? 1 + (level - 29) * 0.05 : 1;
  return Math.round(base * lateGame);
}

export function isMaxHeroLevel(level: number): boolean {
  return level >= MAX_HERO_LEVEL;
}

/** XP cumulée nécessaire pour atteindre un niveau (utile aux vérifications). */
export function totalXpToReach(level: number): number {
  let total = 0;
  for (let l = 1; l < Math.min(level, MAX_HERO_LEVEL); l += 1) {
    total += xpForNextLevel(l);
  }
  return total;
}

/** Applique un gain d'XP en respectant le plafond de niveau. */
export function applyXpGain(
  currentLevel: number,
  currentXp: number,
  gain: number
): { level: number; xp: number; leveledTo: number | null; capped: boolean } {
  let xpPool = currentXp + Math.max(0, gain);
  let lvl = currentLevel;
  let leveledTo: number | null = null;

  while (lvl < MAX_HERO_LEVEL) {
    const need = xpForNextLevel(lvl);
    if (need <= 0 || xpPool < need) break;
    xpPool -= need;
    lvl += 1;
    leveledTo = lvl;
  }

  // Au plafond : l'XP excédentaire n'est pas conservée indéfiniment.
  if (lvl >= MAX_HERO_LEVEL) xpPool = 0;

  return { level: lvl, xp: xpPool, leveledTo, capped: lvl >= MAX_HERO_LEVEL };
}

/** Vérifie un plafond et renvoie l'état d'affichage associé. */
export function capState(current: number, cap: number) {
  return {
    current,
    cap,
    reached: current >= cap,
    label: `${Math.min(current, cap)} / ${cap}`,
    pct: Math.min(100, Math.round((current / cap) * 100)),
  };
}

/** Statuts d'entraînement : libellés et plafond commun. */
export const TRAINING_CAP_MESSAGE = `Entraînement au maximum (${CAPS.training})`;
export const REFINE_CAP_MESSAGE = `Relique raffinée au maximum (+${CAPS.refine})`;
