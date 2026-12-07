import { useCallback, useEffect, useRef, useState } from 'react';
import { computeHeroStats, upgradeLegacySave } from '../engine/statsAndCombat';
import { getSupabaseClient } from '../lib/supabaseCloud';
import {
  CloudSaveState,
  fetchAccountStanding,
  fetchCloudSave,
  hasAuthenticatedSession,
  pushCloudSave,
  resolveSaveConflict,
  SuspensionInfo,
} from '../services/cloudSaveService';
import type { GameSaveState } from '../types/game';

interface UseCloudSaveOptions {
  save: GameSaveState;
  onApplyCloudSave: (next: GameSaveState) => void;
  onNotify: (message: string) => void;
}

const AUTOSAVE_DELAY_MS = 4000;

/**
 * S-GRAVARE — Sauvegarde en ligne automatique (Module A).
 *
 * - Au chargement : lit la dernière partie en ligne du compte et garde la plus avancée.
 * - Ensuite : sauvegarde discrète ~4 s après chaque changement important.
 * - Hors connexion : aucune requête, le jeu reste identique.
 */
export function useCloudSave({ save, onApplyCloudSave, onNotify }: UseCloudSaveOptions) {
  const [cloud, setCloud] = useState<CloudSaveState>({
    status: 'offline',
    lastSavedAt: null,
  });
  const [standing, setStanding] = useState<SuspensionInfo>({
    suspended: false,
    muted: false,
    reason: null,
  });

  const hydratedRef = useRef(false);
  const skipNextSaveRef = useRef(false);
  const lastSignatureRef = useRef<string>('');
  const timerRef = useRef<number | null>(null);
  const saveRef = useRef<GameSaveState>(save);
  saveRef.current = save;

  // ------------------------------------------------------------------
  // 1. Récupération de la partie en ligne (au démarrage ET à la connexion)
  // ------------------------------------------------------------------
  const hydrate = useCallback(async () => {
    const connected = await hasAuthenticatedSession();

    if (!connected) {
      setCloud({ status: 'offline', lastSavedAt: null });
      hydratedRef.current = true;
      return;
    }

    setCloud({ status: 'syncing', lastSavedAt: null });

    const [remote, accountStanding] = await Promise.all([
      fetchCloudSave(),
      fetchAccountStanding(),
    ]);

    setStanding(accountStanding);

    if (remote.error) {
      setCloud({ status: 'error', lastSavedAt: null, message: remote.error });
      hydratedRef.current = true;
      return;
    }

    const local = saveRef.current;
    const winner = resolveSaveConflict(local, remote.save);

    if (winner === 'cloud' && remote.save) {
      skipNextSaveRef.current = true;
      lastSignatureRef.current = JSON.stringify(remote.save);
      onApplyCloudSave(remote.save);
      setCloud({
        status: 'synced',
        lastSavedAt: remote.updatedAt ?? Date.now(),
      });
      onNotify('☁️ Progression de votre compte restaurée sur cet appareil.');
    } else if (winner === 'local' && local.created) {
      const pushed = await pushCloudSave(local, computeHeroStats(local));
      lastSignatureRef.current = JSON.stringify(local);
      setCloud(
        pushed.ok
          ? { status: 'synced', lastSavedAt: Date.now() }
          : { status: 'error', lastSavedAt: null, message: pushed.message }
      );
      if (pushed.ok) {
        onNotify('☁️ Partie locale la plus avancée : elle a été envoyée sur votre compte.');
      }
    } else {
      lastSignatureRef.current = winner === 'none' ? '' : JSON.stringify(local);
      setCloud({
        status: 'synced',
        lastSavedAt: remote.updatedAt ?? Date.now(),
      });
    }

    hydratedRef.current = true;
  }, [onApplyCloudSave, onNotify]);

  useEffect(() => {
    void hydrate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reconnexion en cours de session : restaure la partie du compte dès que la
  // session devient active (connexion depuis la page d'accueil).
  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb) return;

    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session?.user) {
        hydratedRef.current = false;
        void hydrate();
      }
      if (event === 'SIGNED_OUT') {
        hydratedRef.current = true;
        lastSignatureRef.current = '';
        setCloud({ status: 'offline', lastSavedAt: null });
        setStanding({ suspended: false, muted: false, reason: null });
      }
    });

    return () => {
      data.subscription.unsubscribe();
    };
  }, [hydrate]);

  // ------------------------------------------------------------------
  // 2. Sauvegarde automatique différée après chaque évolution de la partie
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!hydratedRef.current) return;
    if (!save.created) return;

    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }

    const signature = JSON.stringify(save);
    if (signature === lastSignatureRef.current) return;

    if (timerRef.current) window.clearTimeout(timerRef.current);

    timerRef.current = window.setTimeout(async () => {
      const connected = await hasAuthenticatedSession();
      if (!connected) {
        setCloud({ status: 'offline', lastSavedAt: null });
        return;
      }

      setCloud((prev) => ({ ...prev, status: 'syncing' }));
      const current = saveRef.current;
      const result = await pushCloudSave(current, computeHeroStats(current));

      if (result.ok) {
        lastSignatureRef.current = JSON.stringify(current);
        setCloud({ status: 'synced', lastSavedAt: Date.now() });
      } else {
        setCloud({ status: 'error', lastSavedAt: null, message: result.message });
      }
    }, AUTOSAVE_DELAY_MS);

    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [save]);

  /** Force une synchronisation immédiate (utilisé par le bouton « Sauvegarder maintenant »). */
  const syncNow = useCallback(async () => {
    const connected = await hasAuthenticatedSession();
    if (!connected) {
      setCloud({ status: 'offline', lastSavedAt: null });
      onNotify('Aucun compte connecté : votre partie reste enregistrée sur cet appareil.');
      return;
    }

    setCloud((prev) => ({ ...prev, status: 'syncing' }));
    const current = saveRef.current;
    const result = await pushCloudSave(current, computeHeroStats(current));

    if (result.ok) {
      lastSignatureRef.current = JSON.stringify(current);
      setCloud({ status: 'synced', lastSavedAt: Date.now() });
      onNotify('☁️ Progression sauvegardée sur votre compte.');
    } else {
      setCloud({ status: 'error', lastSavedAt: null, message: result.message });
      onNotify(`Sauvegarde impossible : ${result.message ?? 'erreur inconnue'}`);
    }
  }, [onNotify]);

  /** Applique une sauvegarde importée manuellement (Compte Cloud / partage). */
  const importSave = useCallback(
    async (imported: GameSaveState) => {
      const upgraded = upgradeLegacySave(imported);
      skipNextSaveRef.current = false;
      onApplyCloudSave(upgraded);
      lastSignatureRef.current = '';

      const connected = await hasAuthenticatedSession();
      if (!connected) return;

      const result = await pushCloudSave(upgraded, computeHeroStats(upgraded));
      if (result.ok) {
        lastSignatureRef.current = JSON.stringify(upgraded);
        setCloud({ status: 'synced', lastSavedAt: Date.now() });
      }
    },
    [onApplyCloudSave]
  );

  return { cloud, standing, syncNow, importSave };
}
