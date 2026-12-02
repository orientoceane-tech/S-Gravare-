/**
 * S-GRAVARE — INTÉGRITÉ DES ÉQUIPEMENTS
 *
 * L'inventaire et les huit emplacements équipés vivent dans deux listes
 * distinctes. Une pièce qui apparaît dans les deux est un DOUBLON : le joueur
 * peut s'équiper puis garder la copie dans son sac, et cumuler deux fois ses
 * statistiques. C'est le risque de duplication le plus simple à exploiter.
 *
 * Ce module ne supprime jamais une pièce : il repère les doublons, conserve la
 * copie équipée (la plus utile au joueur) et retire seulement la copie
 * surnuméraire de l'inventaire.
 */

import type { EquipmentItem, EquipSlot, GameSaveState } from '../types/game';

/** Les huit emplacements du héros, dans l'ordre d'affichage de la forge. */
const EQUIP_SLOTS: EquipSlot[] = [
  'weapon',
  'offhand',
  'helm',
  'armor',
  'pauldrons',
  'gloves',
  'boots',
  'ring',
];

/**
 * Compteur monotone : même généré en masse dans la même milliseconde, chaque
 * identifiant reste unique. Sans lui, deux pièces créées au même instant
 * pouvaient recevoir des identifiants proches et se confondre.
 */
let itemCounter = 0;

/** Fabrique un identifiant d'équipement garanti unique. */
export function makeItemId(): string {
  itemCounter += 1;
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `item_${stamp}_${itemCounter.toString(36)}_${rand}`;
}

interface ItemLike {
  id?: string;
  slot?: string;
  name?: string;
}

function collectEquipped(state: Partial<GameSaveState>): ItemLike[] {
  const eq = (state.equipped || {}) as unknown as Record<string, ItemLike | undefined>;
  const out: ItemLike[] = [];
  EQUIP_SLOTS.forEach((slot) => {
    const item = eq[slot];
    if (item) out.push(item);
  });
  return out;
}

/** Tous les identifiants présents dans la sauvegarde (sac + emplacements). */
export function collectItemIds(state: Partial<GameSaveState>): string[] {
  const bag = Array.isArray(state.inventory) ? state.inventory : [];
  return [
    ...bag.map((i) => (i as unknown as ItemLike).id || ''),
    ...collectEquipped(state).map((i) => i.id || ''),
  ].filter((id) => id.length > 0);
}

/** Identifiants présents plus d'une fois. */
export function findDuplicateItemIds(state: Partial<GameSaveState>): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  collectItemIds(state).forEach((id) => {
    if (seen.has(id)) dupes.add(id);
    else seen.add(id);
  });
  return Array.from(dupes);
}

/** Une pièce porte-t-elle un identifiant valide ? */
export function hasValidId(item: unknown): boolean {
  const it = item as ItemLike | null;
  return Boolean(it && typeof it.id === 'string' && it.id.trim().length > 0);
}

export interface IntegrityReport {
  state: Partial<GameSaveState>;
  /** Pièces retirées du sac parce qu'elles étaient déjà équipées. */
  removedCopies: number;
  /** Pièces à qui un identifiant neuf a été attribué. */
  reidentified: number;
  changed: boolean;
}

/**
 * Répare l'intégrité des identifiants SANS jamais retirer de puissance :
 *  1. tout identifiant manquant est régénéré (sinon la pièce est introuvable) ;
 *  2. tout doublon du sac est retiré, la copie ÉQUIPÉE étant conservée.
 *
 * Une pièce équipée n'est jamais supprimée ni déplacée.
 */
export function repairItemIntegrity(state: Partial<GameSaveState>): IntegrityReport {
  let reidentified = 0;
  let removedCopies = 0;

  const fixId = (item: ItemLike): ItemLike => {
    if (hasValidId(item)) return item;
    reidentified += 1;
    return { ...item, id: makeItemId() };
  };

  const equippedRaw = (state.equipped || {}) as unknown as Record<string, ItemLike | undefined>;
  const equipped: Record<string, ItemLike | undefined> = {};
  const equippedIds = new Set<string>();

  EQUIP_SLOTS.forEach((slot) => {
    const item = equippedRaw[slot];
    if (!item) return;
    const fixed = fixId(item) as EquipmentItem;
    equipped[slot] = fixed;
    equippedIds.add(fixed.id as string);
  });

  const bag = Array.isArray(state.inventory) ? state.inventory : [];
  const nextBag: EquipmentItem[] = [];
  const seen = new Set<string>(equippedIds);

  bag.forEach((raw) => {
    const fixed = fixId(raw as unknown as ItemLike) as EquipmentItem;
    if (seen.has(fixed.id as string)) {
      // Doublon : la copie équipée est conservée, celle du sac disparaît.
      removedCopies += 1;
      return;
    }
    seen.add(fixed.id as string);
    nextBag.push(fixed);
  });

  const changed = reidentified > 0 || removedCopies > 0;
  return {
    state: changed
      ? ({ ...state, equipped, inventory: nextBag } as Partial<GameSaveState>)
      : state,
    removedCopies,
    reidentified,
    changed,
  };
}
