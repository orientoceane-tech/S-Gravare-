import React, { useEffect, useState } from 'react';
import {
  getCurrentCloudUser,
  getSavedSupabaseConfig,
  getSupabaseClient,
  listSaveSnapshots,
  loadHeroFromCloud,
  loadSaveSnapshot,
  saveSupabaseConfig,
  syncHeroToCloud,
  type SaveSnapshot,
} from '../lib/supabaseCloud';
import { ComputedStats, GameSaveState } from '../types/game';
import { decodeTransferCode, encodeTransferCode, getSaveVersion } from '../engine/saveMigration';
import {
  Check,
  Cloud,
  Copy,
  Download,
  History,
  LogIn,
  LogOut,
  RotateCcw,
  Server,
  Upload,
  X,
} from 'lucide-react';

interface CloudAccountModalProps {
  state: GameSaveState;
  stats: ComputedStats;
  onClose: () => void;
  onImportSave: (imported: GameSaveState) => void;
  onNotify: (msg: string) => void;
  onRequestSyncNow?: () => Promise<void> | void;
}

export const CloudAccountModal: React.FC<CloudAccountModalProps> = ({
  state,
  stats,
  onClose,
  onImportSave,
  onNotify,
  onRequestSyncNow,
}) => {
  const initialCfg = getSavedSupabaseConfig();
  const [sbUrl, setSbUrl] = useState(initialCfg.url);
  const [sbKey, setSbKey] = useState(initialCfg.anonKey);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [importCode, setImportCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [snapshots, setSnapshots] = useState<SaveSnapshot[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState<string | null>(null);

  useEffect(() => {
    getCurrentCloudUser().then((u) => {
      if (u?.email) setUserEmail(u.email);
    });
  }, []);

  const handleSaveServerConfig = () => {
    saveSupabaseConfig({ url: sbUrl.trim(), anonKey: sbKey.trim() });
    setStatusMsg('✓ Serveur Supabase enregistré ! Vous pouvez maintenant créer un compte ou vous connecter.');
  };

  const handleAuth = async (mode: 'signup' | 'signin') => {
    const sb = getSupabaseClient();
    if (!sb) {
      setStatusMsg('Veuillez renseigner l’URL et la clé publique (Anon/Publishable) Supabase d’abord.');
      return;
    }
    if (!email.trim() || password.length < 6) {
      setStatusMsg('Email valide et mot de passe de 6 caractères minimum requis.');
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    const res =
      mode === 'signup'
        ? await sb.auth.signUp({ email: email.trim(), password })
        : await sb.auth.signInWithPassword({ email: email.trim(), password });

    setBusy(false);
    if (res.error) {
      setStatusMsg(`Erreur : ${res.error.message}`);
      return;
    }
    const u = res.data.user;
    if (u?.email) {
      setUserEmail(u.email);
      await syncHeroToCloud(state, stats);
      setStatusMsg('✓ Connecté et héros synchronisé en ligne !');
      onNotify('☁️ Connecté au serveur Cloud Supabase !');
    } else {
      setStatusMsg('Inscription envoyée ! Vérifiez votre boîte mail si la confirmation est activée.');
    }
  };

  const handleSignOut = async () => {
    const sb = getSupabaseClient();
    if (sb) await sb.auth.signOut();
    setUserEmail(null);
    setStatusMsg('Déconnecté du Cloud.');
  };

  const handleCloudPush = async () => {
    setBusy(true);
    if (onRequestSyncNow) {
      await onRequestSyncNow();
      setBusy(false);
      setStatusMsg('✓ Sauvegarde envoyée sur votre compte (progression + profil Arène).');
      onNotify('☁️ Progression sauvegardée sur votre compte !');
      return;
    }
    const res = await syncHeroToCloud(state, stats);
    setBusy(false);
    if (res.ok) {
      setStatusMsg('✓ Sauvegarde envoyée sur Supabase et profil Arène JcJ mis à jour !');
      onNotify('☁️ Héros sauvegardé dans le Cloud !');
    } else {
      setStatusMsg(`Erreur Cloud : ${res.error}`);
    }
  };

  const handleCloudPull = async () => {
    setBusy(true);
    const res = await loadHeroFromCloud();
    setBusy(false);
    if (res.save) {
      onImportSave(res.save);
      setStatusMsg('✓ Héros chargé depuis Supabase !');
      onNotify('☁️ Sauvegarde Cloud chargée avec succès !');
    } else {
      setStatusMsg(res.error || 'Aucune sauvegarde trouvée.');
    }
  };

  const handleCopyTransferCode = () => {
    const encoded = encodeTransferCode(state);
    navigator.clipboard?.writeText(encoded);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
    onNotify('📋 Code de transfert copié ! Collez-le sur un autre appareil.');
  };

  const handleApplyTransferCode = () => {
    const parsed = decodeTransferCode(importCode);
    if (!parsed || !parsed.heroName) {
      setStatusMsg('Code de sauvegarde corrompu ou incomplet.');
      return;
    }
    const from = getSaveVersion(parsed);
    onImportSave(parsed as GameSaveState);
    setImportCode('');
    onNotify(
      from < 2
        ? `✓ Héros ${parsed.heroName} importé et converti au format actuel, sans perte.`
        : `✓ Héros ${parsed.heroName} importé avec succès !`
    );
    onClose();
  };

  /** Charge la liste des sauvegardes archivées (RLS : uniquement les siennes). */
  const handleToggleHistory = async () => {
    const next = !showHistory;
    setShowHistory(next);
    if (!next) return;
    setRestoreBusy('list');
    const list = await listSaveSnapshots();
    setRestoreBusy(null);
    setSnapshots(list);
    if (list.length === 0) {
      setStatusMsg('Aucune sauvegarde archivée pour le moment. Elles apparaissent automatiquement après chaque partie enregistrée.');
    }
  };

  /** Restaure une version antérieure de la sauvegarde. */
  const handleRestoreSnapshot = async (snapshot: SaveSnapshot) => {
    setRestoreBusy(snapshot.id);
    const res = await loadSaveSnapshot(snapshot.id);
    setRestoreBusy(null);
    if (!res.save) {
      setStatusMsg(`Restauration impossible : ${res.error || 'sauvegarde introuvable'}`);
      return;
    }
    onImportSave(res.save as GameSaveState);
    onNotify('↩️ Sauvegarde antérieure restaurée. La version précédente reste archivée.');
    setShowHistory(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto">
      <div className="obsidian-panel rounded-2xl max-w-xl w-full p-4 sm:p-5 space-y-4 my-auto border-2 border-amber-500/50">
        <div className="flex items-center justify-between pb-2.5 border-b border-amber-700/30">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-amber-400" />
            <h2 className="text-base sm:text-lg font-extrabold text-amber-100">
              Multijoueur Cloud Supabase & Transfert Mobile ↔ PC
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-stone-900 text-stone-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section 1: Instant Cross-Device Code Transfer */}
        <div className="p-3 rounded-xl bg-black/50 border border-amber-700/30 space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
            1. Transfert Rapide Mobile ↔ PC (Sans configuration)
          </div>
          <p className="text-[11px] text-stone-300">
            Copiez votre code de héros pour le reprendre instantanément sur un autre téléphone ou navigateur :
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopyTransferCode}
              className="px-3 py-1.5 rounded-lg gold-btn text-xs font-bold text-amber-50 flex items-center gap-1.5 cursor-pointer"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCode ? 'Code Copié !' : 'Copier mon Code Héros'}
            </button>
          </div>
          <div className="flex gap-2 pt-1">
            <input
              type="text"
              value={importCode}
              onChange={(e) => setImportCode(e.target.value)}
              placeholder="Coller un Code Héros ici pour l'importer..."
              className="flex-1 bg-black/70 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-100"
            />
            <button
              type="button"
              disabled={!importCode.trim()}
              onClick={handleApplyTransferCode}
              className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-amber-800 text-xs font-bold text-amber-100 disabled:opacity-40 cursor-pointer"
            >
              Importer
            </button>
          </div>
          <p className="text-[10px] text-stone-500 leading-snug pt-0.5">
            Format de sauvegarde : v{getSaveVersion(state)}. Un code d'un ancien format est
            converti automatiquement à l'import, sans perte de progression.
          </p>
        </div>

        {/* Section 1bis : historique et restauration */}
        <div className="p-3 rounded-xl bg-black/50 border border-purple-700/35 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider text-purple-300 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" /> Historique de sauvegarde
            </div>
            <button
              type="button"
              onClick={handleToggleHistory}
              className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-purple-900 text-[11px] font-bold text-purple-100 cursor-pointer"
            >
              {showHistory ? 'Masquer' : 'Voir'}
            </button>
          </div>

          {showHistory && (
            <>
              <p className="text-[11px] text-stone-400 leading-snug">
                Les 10 dernières versions de votre partie sont conservées. Restaurer une
                version ne la supprime pas : elle reste archivée.
              </p>
              {restoreBusy === 'list' && (
                <p className="text-[11px] text-stone-400">Chargement…</p>
              )}
              {restoreBusy !== 'list' && snapshots.length === 0 && (
                <p className="text-[11px] text-stone-500">
                  Aucune sauvegarde archivée pour le moment.
                </p>
              )}
              <div className="space-y-1.5">
                {snapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-black/60 border border-stone-800 px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-amber-100">
                        Niveau {snap.heroLevel ?? '—'}
                      </div>
                      <div className="text-[10px] text-stone-500">
                        {snap.createdAt
                          ? new Date(snap.createdAt).toLocaleString('fr-FR')
                          : 'date inconnue'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={restoreBusy === snap.id}
                      onClick={() => handleRestoreSnapshot(snap)}
                      className="px-2.5 py-1 rounded-lg bg-amber-900/70 hover:bg-amber-800 text-[10px] font-bold text-amber-100 flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {restoreBusy === snap.id ? '…' : 'Restaurer'}
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Section 2: Supabase Online Server & Auth */}
        <div className="p-3 rounded-xl bg-black/50 border border-sky-700/35 space-y-2.5">
          <div className="p-2.5 rounded-lg bg-emerald-950/35 border border-emerald-600/40 text-[11px] text-emerald-100 leading-relaxed">
            <strong className="uppercase tracking-wider">Sauvegarde automatique active.</strong>{' '}
            Votre progression suit désormais votre compte : elle est enregistrée
            automatiquement quelques secondes après chaque combat, achat ou montée de niveau, et
            restaurée dès que vous vous connectez sur un autre appareil. Les boutons ci-dessous
            servent uniquement à forcer une sauvegarde ou un chargement immédiat.
          </div>

          <div className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5" /> 2. Serveur En Ligne Supabase (Comptes, Vraie Arène JcJ & Chat)
          </div>
          <p className="text-[11px] text-stone-400">
            Collez l’URL et la clé publique (Anon/Publishable) de votre projet Supabase après avoir exécuté{' '}
            <code className="text-amber-300">supabase/schema.sql</code> :
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={sbUrl}
              onChange={(e) => setSbUrl(e.target.value)}
              placeholder="https://xxxx.supabase.co"
              className="bg-black/75 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-100"
            />
            <input
              type="text"
              value={sbKey}
              onChange={(e) => setSbKey(e.target.value)}
              placeholder="Clé publique anon / publishable..."
              className="bg-black/75 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-100"
            />
          </div>
          <button
            type="button"
            onClick={handleSaveServerConfig}
            className="px-3 py-1.5 rounded-lg bg-sky-900/80 hover:bg-sky-800 border border-sky-400/40 text-xs font-bold text-sky-100 cursor-pointer"
          >
            Enregistrer le Serveur Supabase
          </button>

          {/* Player Login / Sync */}
          {userEmail ? (
            <div className="pt-2 border-t border-stone-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-emerald-300 font-bold">● En ligne : {userEmail}</span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="text-stone-400 hover:text-red-300 flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" /> Déconnexion
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCloudPush}
                  className="flex-1 py-2 rounded-lg gold-btn text-xs font-bold text-amber-50 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Sauvegarder & Publier Arène
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCloudPull}
                  className="flex-1 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-xs font-bold text-amber-100 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Charger du Cloud
                </button>
              </div>
            </div>
          ) : (
            <div className="pt-2 border-t border-stone-800 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email du joueur..."
                  className="bg-black/75 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-100"
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mot de passe (6+ caract.)"
                  className="bg-black/75 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-100"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleAuth('signin')}
                  className="flex-1 py-2 rounded-lg gold-btn text-xs font-bold text-amber-50 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" /> Connexion
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleAuth('signup')}
                  className="flex-1 py-2 rounded-lg crimson-btn text-xs font-bold text-amber-100 cursor-pointer"
                >
                  Créer Compte En Ligne
                </button>
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="p-2 rounded bg-black/70 border border-amber-500/40 text-xs text-amber-200">
              {statusMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
