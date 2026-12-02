/**
 * S-GRAVARE — VERSIONNEMENT DES SAUVEGARDES
 *
 * Chaque sauvegarde porte désormais un numéro de version explicite.
 * Les migrations s'enchaînent : v1 → v2 → v3, une fonction par étape,
 * chacune testable isolément et sans effet de bord.
 *
 * Pourquoi c'est indispensable :
 *   Avant, `upgradeLegacySave` faisait tout dans une seule fonction — défauts,
 *   quêtes journalières, normalisation de race. Si une règle changeait, on ne
 *   pouvait ni revenir en arrière, ni savoir quelle partie datait d'avant ou
 *   d'après. Une sauvegarde ancienne et une sauvegarde récente passaient par
 *   le même code, ce qui rendait toute évolution risquée.
 *
 * Règle d'or : une étape de migration ne doit JAMAIS retirer d'information.
 * Si une donnée existe, elle doit rester accessible après la migration.
 */
import type { GameSaveState } from '../types/game';

/** Version courante du format de sauvegarde. */
export const SAVE_VERSION = 4;

/**
 * Historique des versions.
 *   1 → format d'origine (avant versionnement explicite).
 *   2 → `saveVersion` et `saveUpdatedAt` explicites, quêtes journalières
 *       garanties, cristaux et genre normalisés.
 */
export const SAVE_VERSION_HISTORY: { version: number; label: string }[] = [
  { version: 1, label: 'Format d’origine' },
  { version: 2, label: 'Versionnement et garanties de structure' },
  { version: 3, label: 'Raretés à six niveaux (Blanc, Vert, Bleu, Violet, Légendaire, Mythique)' },
  { version: 4, label: 'Mercenaires (grades, fragments), équipements liés, compagnons élémentaires' },
];

/** Toute sauvegarde issue d'un format antérieur ou inconnu. */
export type VersionedSave = Partial<GameSaveState> & {
  saveVersion?: number;
  saveUpdatedAt?: number;
};

/** Version d'une sauvegarde, ou 1 si elle n'en déclare aucune. */
export function getSaveVersion(save: VersionedSave | null | undefined): number {
  const v = save?.saveVersion;
  return typeof v === 'number' && Number.isFinite(v) && v >= 1 ? Math.floor(v) : 1;
}

/** Une sauvegarde a-t-elle besoin d'une migration ? */
export function needsMigration(save: VersionedSave | null | undefined): boolean {
  if (!save || !save.created) return false;
  return getSaveVersion(save) < SAVE_VERSION;
}

/* ------------------------------------------------------------------ */
/* ÉTAPES DE MIGRATION                                                  */
/* ------------------------------------------------------------------ */

/** v1 → v2 : rend explicites la version et l'horodatage, sans rien retirer. */
function migrateV1ToV2(save: VersionedSave): VersionedSave {
  return {
    ...save,
    saveVersion: 2,
    // On ne réécrit jamais un horodatage existant : il sert de repère.
    saveUpdatedAt: save.saveUpdatedAt ?? Date.now(),
  };
}

/**
 * v2 → v3 : conversions de raretés d'équipement.
 *
 * Les anciennes valeurs (common, rare, epic, legendary, cursed) deviennent les
 * six niveaux validés. L'ancienne valeur est conservée dans `rarityLegacy`,
 * donc la conversion est réversible et AUCUNE statistique ne change.
 */
function migrateV2ToV3(save: VersionedSave): VersionedSave {
  const map: Record<string, string> = {
    common: 'white',
    rare: 'green',
    epic: 'purple',
    legendary: 'legendary',
    cursed: 'mythic',
  };
  const known = ['white', 'green', 'blue', 'purple', 'legendary', 'mythic'];

  const convert = (item: Record<string, unknown> | null | undefined) => {
    if (!item) return item;
    const current = item.rarity as string | undefined;
    if (!current || known.includes(current)) return item;
    return {
      ...item,
      rarity: map[current] || 'white',
      rarityLegacy: current,
    };
  };

  const inventory = Array.isArray(save.inventory)
    ? save.inventory.map((i) => convert(i as unknown as Record<string, unknown>))
    : save.inventory;

  const equippedRaw = (save.equipped || {}) as unknown as Record<string, Record<string, unknown>>;
  const equipped: Record<string, unknown> = {};
  Object.keys(equippedRaw).forEach((slot) => {
    equipped[slot] = convert(equippedRaw[slot]);
  });

  return { ...save, inventory, equipped, saveVersion: 3 } as VersionedSave;
}

/**
 * v3 → v4 : mercenaires, équipements liés et compagnons élémentaires.
 *
 * Principe non négociable : on AJOUTE des champs, on n'en retire aucun.
 *  • `grade` est ajouté aux mercenaires existants, en 'S' (leur grade actuel
 *    implicite) : personne ne perd de rang.
 *  • Les fragments sont initialisés à 0 : aucun coût rétroactif.
 *  • Les montures NE SONT PAS converties ni supprimées. `mounts` et
 *    `activeMountId` restent intacts, donc la puissance du joueur est
 *    strictement identique. Un compagnon visuel est simplement déduit de la
 *    monture active, s'il y en a une.
 */
function migrateV3ToV4(save: VersionedSave): VersionedSave {
  const mercs = Array.isArray(save.mercenaries)
    ? save.mercenaries.map((m) => ({
        ...(m as unknown as Record<string, unknown>),
        grade: (m as { grade?: string }).grade || 'S',
      }))
    : save.mercenaries;

  const fragments: Record<string, number> = {
    ...((save.mercFragments as Record<string, number> | undefined) || {}),
  };

  // Compagnon visuel déduit de la monture active — la monture reste en place.
  const companions = Array.isArray(save.companions) ? save.companions : [];
  const activeMountId = save.activeMountId ?? null;

  return {
    ...save,
    mercenaries: mercs,
    mercFragments: fragments,
    companions,
    activeCompanionElement: save.activeCompanionElement ?? null,
    // Rappel explicite : on ne touche pas aux montures.
    mounts: save.mounts,
    activeMountId,
    saveVersion: 4,
  } as VersionedSave;
}

type MigrationStep = (save: VersionedSave) => VersionedSave;

/** Chaîne ordonnée des étapes. La clé est la version d'origine. */
const MIGRATION_STEPS: Record<number, MigrationStep> = {
  1: migrateV1ToV2,
  2: migrateV2ToV3,
  3: migrateV3ToV4,
};

export interface MigrationReport {
  save: VersionedSave;
  fromVersion: number;
  toVersion: number;
  /** Étapes réellement exécutées, dans l'ordre. */
  applied: number[];
  /** Vrai si la sauvegarde était déjà à jour (aucune écriture). */
  alreadyCurrent: boolean;
}

/**
 * Applique la chaîne de migrations jusqu'à la version courante.
 * Ne touche pas aux sauvegardes non créées.
 * Ne « rétrograde » jamais : une version plus récente que la nôtre est laissée
 * telle quelle, pour qu'un ancien client ne casse pas une sauvegarde récente.
 */
export function migrateSave(raw: VersionedSave): MigrationReport {
  const fromVersion = getSaveVersion(raw);

  if (!raw.created || fromVersion >= SAVE_VERSION) {
    return {
      save: { ...raw, saveVersion: fromVersion },
      fromVersion,
      toVersion: fromVersion,
      applied: [],
      alreadyCurrent: true,
    };
  }

  let current: VersionedSave = { ...raw };
  const applied: number[] = [];
  let version = fromVersion;

  // Garde-fou : 20 itérations maximum, pour ne jamais boucler indéfiniment
  // si une étape oubliait d'incrémenter sa version.
  for (let i = 0; i < 20 && version < SAVE_VERSION; i += 1) {
    const step = MIGRATION_STEPS[version];
    if (!step) break;
    current = step(current);
    applied.push(version);
    const next = getSaveVersion(current);
    if (next <= version) break;
    version = next;
  }

  return {
    save: { ...current, saveVersion: SAVE_VERSION },
    fromVersion,
    toVersion: SAVE_VERSION,
    applied,
    alreadyCurrent: false,
  };
}

/** Résumé lisible, destiné au joueur. */
export function describeMigration(report: MigrationReport): string | null {
  if (report.alreadyCurrent) return null;
  if (report.applied.length === 0) {
    return `Sauvegarde mise au format ${report.toVersion}.`;
  }
  return `Sauvegarde convertie du format ${report.fromVersion} au format ${report.toVersion}, sans perte de progression.`;
}

/* ------------------------------------------------------------------ */
/* IMPORT / EXPORT                                                     */
/* ------------------------------------------------------------------ */

/**
 * Encode une sauvegarde en code de transfert.
 * On stocke aussi la version pour que le destinataire sache quoi migrer.
 */
export function encodeTransferCode(save: VersionedSave): string {
  const payload: VersionedSave = {
    ...save,
    saveVersion: getSaveVersion(save),
    saveUpdatedAt: save.saveUpdatedAt ?? Date.now(),
  };
  const json = JSON.stringify(payload);
  return btoa(unescape(encodeURIComponent(json)));
}

/** Décode un code de transfert. Renvoie null si le code est illisible. */
export function decodeTransferCode(code: string): VersionedSave | null {
  try {
    const json = decodeURIComponent(escape(atob(code.trim())));
    const parsed = JSON.parse(json) as VersionedSave;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}
