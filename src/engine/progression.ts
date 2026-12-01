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
  refine: 10,
  mercenaryLevel: 50,
  mercenaryStar: 5,
  mountLevel: 20,
  citadelBuilding: 15,
} as const;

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
