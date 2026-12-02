import type { User } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabaseCloud';
import { upgradeLegacySave } from '../engine/statsAndCombat';
import type { ComputedStats, GameSaveState } from '../types/game';

/**
 * S-GRAVARE — Sauvegarde en ligne (Module A).
 *
 * - La progression du héros suit désormais le COMPTE, pas l'appareil.
 * - En cas de conflit (partie locale + partie en ligne différentes), la partie
 *   LA PLUS AVANCÉE est conservée automatiquement, sans question posée au joueur.
 * - Aucune écriture n'est faite si aucun compte n'est connecté : le jeu reste
 *   parfaitement jouable hors connexion.
 */

export type CloudSyncStatus = 'offline' | 'idle' | 'syncing' | 'synced' | 'error';

export interface CloudSaveState {
  status: CloudSyncStatus;
  lastSavedAt: number | null;
  message?: string;
}

export interface SuspensionInfo {
  suspended: boolean;
  muted: boolean;
  reason: string | null;
}

interface CloudSaveRow {
  save_json: GameSaveState | null;
  updated_at: string | null;
}

/**
 * Poids de progression d'une sauvegarde : sert uniquement à décider laquelle
 * des deux parties est la plus avancée. Plus le score est élevé, plus la partie
 * est avancée.
 */
export function computeProgressScore(save: GameSaveState | null | undefined): number {
  if (!save || !save.created) return -1;

  const cleared = (save.clearedStages?.length || 0) + (save.nightmareClearedStages?.length || 0) * 2;
  const claimedQuests = (save.quests || []).filter((q) => q.claimed).length;

  return (
    (save.level || 1) * 1_000_000 +
    (save.xp || 0) * 10 +
    cleared * 25_000 +
    (save.honor || 0) * 40 +
    (save.pitFloor || 0) * 3_000 +
    (save.inventory?.length || 0) * 500 +
    (save.mercenaries?.length || 0) * 2_000 +
    (save.mounts?.length || 0) * 1_000 +
    claimedQuests * 800 +
    (save.rubies || 0) * 60 +
    (save.soulShards || 0) * 25 +
    (save.silver || 0)
  );
}

export type ConflictWinner = 'local' | 'cloud' | 'identical' | 'none';

/**
 * Compare la partie locale et la partie en ligne et désigne la plus avancée.
 */
export function resolveSaveConflict(
  local: GameSaveState,
  cloud: GameSaveState | null
): ConflictWinner {
  const localScore = computeProgressScore(local);
  const cloudScore = computeProgressScore(cloud);

  if (localScore < 0 && cloudScore < 0) return 'none';
  if (cloudScore < 0) return 'local';
  if (localScore < 0) return 'cloud';
  if (localScore === cloudScore) return 'identical';
  return localScore > cloudScore ? 'local' : 'cloud';
}

async function getSessionUser(): Promise<User | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  try {
    const { data } = await sb.auth.getUser();
    return data.user ?? null;
  } catch {
    return null;
  }
}

/**
 * Lit le statut de modération du compte (suspension / retrait de parole).
 */
export async function fetchAccountStanding(): Promise<SuspensionInfo> {
  const empty: SuspensionInfo = { suspended: false, muted: false, reason: null };
  const sb = getSupabaseClient();
  if (!sb) return empty;

  const user = await getSessionUser();
  if (!user) return empty;

  try {
    const { data, error } = await sb
      .from('profiles')
      .select('is_suspended, is_muted, status_reason')
      .eq('id', user.id)
      .maybeSingle();

    if (error || !data) return empty;

    return {
      suspended: Boolean(data.is_suspended),
      muted: Boolean(data.is_muted),
      reason: (data.status_reason as string) ?? null,
    };
  } catch {
    return empty;
  }
}

/**
 * Récupère la sauvegarde en ligne du compte connecté.
 */
export async function fetchCloudSave(): Promise<{
  authenticated: boolean;
  save: GameSaveState | null;
  updatedAt: number | null;
  error?: string;
}> {
  const sb = getSupabaseClient();
  if (!sb) return { authenticated: false, save: null, updatedAt: null };

  const user = await getSessionUser();
  if (!user) return { authenticated: false, save: null, updatedAt: null };

  try {
    const { data, error } = await sb
      .from('heroes')
      .select('save_json, updated_at')
      .eq('user_id', user.id)
      .maybeSingle<CloudSaveRow>();

    if (error) {
      return { authenticated: true, save: null, updatedAt: null, error: error.message };
    }

    if (!data?.save_json) {
      return { authenticated: true, save: null, updatedAt: null };
    }

    const raw = data.save_json as Partial<GameSaveState>;
    const restored = upgradeLegacySave(raw);
    const parsedDate = data.updated_at ? Date.parse(data.updated_at) : NaN;

    return {
      authenticated: true,
      save: restored,
      updatedAt: Number.isNaN(parsedDate) ? null : parsedDate,
    };
  } catch (err) {
    return {
      authenticated: true,
      save: null,
      updatedAt: null,
      error: err instanceof Error ? err.message : 'Erreur réseau',
    };
  }
}

/**
 * Envoie la partie en ligne. Le héros et son profil public d'Arène sont mis à jour
 * dans la même opération (table `heroes`).
 */
export async function pushCloudSave(
  save: GameSaveState,
  stats: ComputedStats
): Promise<{ ok: boolean; message?: string }> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };
  if (!save.created) return { ok: true };

  const user = await getSessionUser();
  if (!user) return { ok: false, message: 'Aucun compte connecté.' };

  try {
    const { error } = await sb.from('heroes').upsert(
      {
        user_id: user.id,
        hero_name: save.heroName,
        clan_tag: save.clanTag || 'SOLO',
        lineage: save.lineage,
        class_id: save.classId,
        // Colonne publique : alimente la vue hero_public (portraits d'Arène).
        gender: save.gender,
        level: save.level,
        honor: save.honor,
        power: stats.power,
        atk: stats.atk,
        max_hp: stats.maxHp,
        def: stats.def,
        crit: stats.crit,
        save_json: save,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (error) return { ok: false, message: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Erreur réseau',
    };
  }
}

/**
 * Vérifie si un compte est connecté (sans requête réseau supplémentaire lourde).
 */
export async function hasAuthenticatedSession(): Promise<boolean> {
  return Boolean(await getSessionUser());
}
