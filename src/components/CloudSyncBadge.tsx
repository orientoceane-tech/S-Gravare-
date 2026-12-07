import React, { useEffect, useState } from 'react';
import { CheckCircle2, CloudOff, CloudUpload, Loader2, RefreshCw } from 'lucide-react';
import type { CloudSaveState } from '../services/cloudSaveService';

interface CloudSyncBadgeProps {
  cloud: CloudSaveState;
  onSyncNow?: () => void;
  compact?: boolean;
}

function formatRelative(timestamp: number | null): string {
  if (!timestamp) return '';
  const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (seconds < 60) return 'à l’instant';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(hours / 24);
  return `il y a ${days} j`;
}

/**
 * Indicateur discret de sauvegarde en ligne.
 * - Hors connexion : « Sur cet appareil » (aucune inquiétude, la partie est gardée).
 * - Connecté : « Sauvegardé il y a X » avec possibilité de forcer l'envoi.
 */
export const CloudSyncBadge: React.FC<CloudSyncBadgeProps> = ({
  cloud,
  onSyncNow,
  compact = false,
}) => {
  const [, setTick] = useState(0);

  // Rafraîchit le texte relatif (« il y a 2 min ») sans requête réseau.
  useEffect(() => {
    if (cloud.status !== 'synced') return;
    const interval = window.setInterval(() => setTick((v) => v + 1), 30_000);
    return () => window.clearInterval(interval);
  }, [cloud.status]);

  const base =
    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold whitespace-nowrap';

  if (cloud.status === 'offline') {
    return (
      <span
        className={`${base} bg-black/60 border-stone-700/70 text-stone-400`}
        title="Aucun compte connecté : la progression est enregistrée sur cet appareil."
      >
        <CloudOff className="w-3 h-3" />
        {!compact && <span>Sur cet appareil</span>}
      </span>
    );
  }

  if (cloud.status === 'syncing') {
    return (
      <span
        className={`${base} bg-sky-950/50 border-sky-600/50 text-sky-200`}
        title="Sauvegarde de votre progression en cours…"
      >
        <Loader2 className="w-3 h-3 animate-spin" />
        {!compact && <span>Sauvegarde…</span>}
      </span>
    );
  }

  if (cloud.status === 'error') {
    return (
      <button
        type="button"
        onClick={onSyncNow}
        className={`${base} bg-red-950/50 border-red-600/50 text-red-200 cursor-pointer`}
        title={cloud.message || 'La sauvegarde en ligne a échoué. Cliquez pour réessayer.'}
      >
        <RefreshCw className="w-3 h-3" />
        {!compact && <span>Réessayer</span>}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onSyncNow}
      className={`${base} bg-emerald-950/40 border-emerald-600/45 text-emerald-200 hover:bg-emerald-950/60 cursor-pointer`}
      title="Votre progression est enregistrée sur votre compte. Cliquez pour sauvegarder maintenant."
    >
      {compact ? (
        <CheckCircle2 className="w-3 h-3" />
      ) : (
        <CloudUpload className="w-3 h-3" />
      )}
      {!compact && <span>Sauvegardé {formatRelative(cloud.lastSavedAt)}</span>}
    </button>
  );
};
