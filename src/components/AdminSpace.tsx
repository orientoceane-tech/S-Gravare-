import React, { useCallback, useEffect, useState } from 'react';
import {
  AdminOverview,
  AdminPlayerRow,
  AnnouncementRow,
  ChatRow,
  JournalRow,
  MyAccessState,
  PlayerRole,
  ROLE_LABELS,
  addOwnerEmail,
  claimOwnerAdmin,
  deleteAnnouncement,
  deleteChatMessage,
  fetchAdminOverview,
  fetchAdminPlayers,
  fetchAnnouncements,
  fetchJournal,
  fetchRecentChat,
  formatAdminDate,
  isTeamRole,
  publishAnnouncement,
  setAnnouncementActive,
  updateAnnouncement,
  updatePlayerRole,
  updatePlayerStatus,
} from '../services/adminService';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Crown,
  Hammer,
  Loader2,
  Megaphone,
  MessageSquare,
  Pencil,
  RefreshCw,
  ScrollText,
  Shield,
  ShieldCheck,
  Skull,
  Trash2,
  UserCog,
  Users,
  X,
} from 'lucide-react';

interface AdminSpaceProps {
  access: MyAccessState;
  onClose: () => void;
  onNotify: (message: string) => void;
  onAccessChanged: () => void;
}

type AdminTab = 'overview' | 'players' | 'announcements' | 'chat' | 'journal' | 'access';

const TAB_ITEMS: Array<{
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}> = [
  { id: 'overview', label: 'Vue d’ensemble', icon: Crown },
  { id: 'players', label: 'Joueurs & Rôles', icon: Users },
  { id: 'announcements', label: 'Annonces', icon: Megaphone },
  { id: 'chat', label: 'Modération Chat', icon: MessageSquare },
  { id: 'journal', label: 'Journal', icon: ScrollText },
  { id: 'access', label: 'Mon accès', icon: ShieldCheck },
];

const roleBadgeClasses: Record<PlayerRole, string> = {
  admin: 'bg-amber-500/20 border-amber-400/60 text-amber-200',
  moderator: 'bg-sky-500/15 border-sky-400/50 text-sky-200',
  player: 'bg-stone-800/60 border-stone-600/60 text-stone-300',
};

const roleIcon: Record<PlayerRole, React.ComponentType<{ className?: string }>> = {
  admin: Crown,
  moderator: Shield,
  player: UserCog,
};

export const RoleBadge: React.FC<{ role: PlayerRole; className?: string }> = ({
  role,
  className = '',
}) => {
  const Icon = roleIcon[role];
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider ${roleBadgeClasses[role]} ${className}`}
    >
      <Icon className="w-3 h-3" />
      {ROLE_LABELS[role]}
    </span>
  );
};

const StatCard: React.FC<{
  label: string;
  value: string | number;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
}> = ({ label, value, hint, icon: Icon }) => (
  <div className="rounded-xl bg-black/50 border border-amber-700/35 p-3.5">
    <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-amber-300/80 font-bold">
      <Icon className="w-3.5 h-3.5" />
      <span>{label}</span>
    </div>
    <div className="mt-1.5 font-display text-2xl font-black text-amber-100">{value}</div>
    {hint && <div className="text-[10px] text-stone-400 mt-0.5">{hint}</div>}
  </div>
);

export const AdminSpace: React.FC<AdminSpaceProps> = ({
  access,
  onClose,
  onNotify,
  onAccessChanged,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [players, setPlayers] = useState<AdminPlayerRow[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [chat, setChat] = useState<ChatRow[]>([]);
  const [journal, setJournal] = useState<JournalRow[]>([]);

  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annLevel, setAnnLevel] = useState<AnnouncementRow['level']>('info');
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editMessage, setEditMessage] = useState('');
  const [editLevel, setEditLevel] = useState<AnnouncementRow['level']>('info');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [playerFilter, setPlayerFilter] = useState('');

  const isAdmin = access.role === 'admin';
  const isTeam = isTeamRole(access.role);

  const loadAll = useCallback(async () => {
    if (!isTeam) return;
    setLoading(true);
    setError(null);

    const [ov, pl, ann, ch, jo] = await Promise.all([
      fetchAdminOverview(),
      fetchAdminPlayers(),
      fetchAnnouncements(false),
      fetchRecentChat(60),
      fetchJournal(40),
    ]);

    const firstError = [ov, pl, ann, ch, jo].find((r) => !r.ok);
    if (firstError) setError(firstError.message);

    if (ov.ok && ov.data) setOverview(ov.data);
    if (pl.ok && pl.data) setPlayers(pl.data);
    if (ann.ok && ann.data) setAnnouncements(ann.data);
    if (ch.ok && ch.data) setChat(ch.data);
    if (jo.ok && jo.data) setJournal(jo.data);

    setLoading(false);
  }, [isTeam]);

  useEffect(() => {
    if (isTeam) void loadAll();
  }, [isTeam, loadAll]);

  const handleClaim = async () => {
    setClaiming(true);
    const result = await claimOwnerAdmin();
    setClaiming(false);
    onNotify(result.message);
    if (result.ok) onAccessChanged();
  };

  const handleRoleChange = async (player: AdminPlayerRow, role: PlayerRole) => {
    setBusyId(player.id);
    const result = await updatePlayerRole(player.id, role);
    setBusyId(null);
    onNotify(result.message);
    if (result.ok) await loadAll();
  };

  const handleStatus = async (
    player: AdminPlayerRow,
    status: { suspended?: boolean; muted?: boolean }
  ) => {
    const nextSuspended = status.suspended ?? player.isSuspended;
    const nextMuted = status.muted ?? player.isMuted;
    let reason = player.statusReason ?? '';
    if (nextSuspended || nextMuted) {
      const answer = window.prompt(
        nextSuspended
          ? `Motif de la suspension de ${player.displayName || player.email || 'ce joueur'} :`
          : `Motif du retrait de parole de ${player.displayName || player.email || 'ce joueur'} :`,
        reason || ''
      );
      if (answer === null) return;
      reason = answer;
    }

    setBusyId(player.id);
    const result = await updatePlayerStatus(player.id, {
      suspended: nextSuspended,
      muted: nextMuted,
      reason: nextSuspended || nextMuted ? reason : '',
    });
    setBusyId(null);
    onNotify(result.message);
    if (result.ok) await loadAll();
  };

  const startEditAnnouncement = (ann: AnnouncementRow) => {
    setEditingAnnId(ann.id);
    setEditTitle(ann.title);
    setEditMessage(ann.message);
    setEditLevel(ann.level);
  };

  const handleSaveAnnouncement = async (id: string) => {
    setBusyId(id);
    const r = await updateAnnouncement(id, {
      title: editTitle,
      message: editMessage,
      level: editLevel,
    });
    onNotify(r.message);
    setBusyId(null);
    if (r.ok) {
      setEditingAnnId(null);
      await loadAll();
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = await publishAnnouncement({
      title: annTitle,
      message: annMessage,
      level: annLevel,
    });
    onNotify(result.message);
    if (result.ok) {
      setAnnTitle('');
      setAnnMessage('');
      setAnnLevel('info');
      await loadAll();
    }
  };

  const handleDeleteChat = async (id: string) => {
    setBusyId(id);
    const result = await deleteChatMessage(id);
    setBusyId(null);
    onNotify(result.message);
    if (result.ok) await loadAll();
  };

  const handleAddOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = await addOwnerEmail(ownerEmail);
    onNotify(result.message);
    if (result.ok) setOwnerEmail('');
  };

  const visibleTabs = TAB_ITEMS.filter((item) => !(item.adminOnly && !isAdmin));
  const filteredPlayers = players.filter((p) => {
    const needle = playerFilter.trim().toLowerCase();
    if (!needle) return true;
    return (
      (p.displayName || '').toLowerCase().includes(needle) ||
      (p.email || '').toLowerCase().includes(needle) ||
      (p.heroName || '').toLowerCase().includes(needle)
    );
  });

  return (
    <div className="fixed inset-0 z-50 bg-[#060409]/95 backdrop-blur-md overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-3 sm:px-5 py-4 sm:py-6">
        {/* En-tête */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-amber-600/35">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/70 border border-amber-400/50 text-[10px] uppercase tracking-[0.2em] text-amber-300 font-bold">
              <Crown className="w-3 h-3" />
              Espace réservé
            </div>
            <h2 className="font-display text-xl sm:text-3xl font-black tracking-[0.1em] text-transparent bg-clip-text bg-gradient-to-b from-amber-50 via-amber-300 to-amber-600 mt-1.5">
              COURONNE D’ADMINISTRATION
            </h2>
            <div className="flex flex-wrap items-center gap-2 mt-1.5">
              <RoleBadge role={access.role} />
              <span className="text-[11px] text-stone-400 truncate">
                {access.displayName || 'Souverain'}
                {access.email ? ` · ${access.email}` : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isTeam && (
              <button
                type="button"
                onClick={() => void loadAll()}
                title="Actualiser"
                className="min-h-[38px] min-w-[38px] p-2 rounded-lg bg-black/70 hover:bg-amber-950/60 border border-amber-500/40 text-amber-300 flex items-center justify-center transition cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              title="Fermer l’espace"
              className="min-h-[38px] min-w-[38px] p-2 rounded-lg bg-black/70 hover:bg-red-950/60 border border-amber-500/40 hover:border-red-500/50 text-amber-200 hover:text-red-200 flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Accès non autorisé */}
        {!isTeam && (
          <div className="mt-6 obsidian-panel rounded-2xl border border-red-700/40 p-5 space-y-4 text-left">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-red-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-base font-bold text-amber-100 uppercase tracking-wider">
                  Accès protégé
                </h3>
                <p className="text-xs text-stone-300 leading-relaxed mt-1.5">
                  Cette salle est réservée à l’Administrateur du royaume et à son équipe de
                  modération. Votre compte possède le rôle{' '}
                  <strong className="text-amber-200">{ROLE_LABELS[access.role]}</strong>, qui ne
                  donne aucun droit sur cette zone. Les droits sont vérifiés sur le serveur : ils ne
                  peuvent pas être obtenus en modifiant la page.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-black/50 border border-amber-600/30">
              <div className="text-[11px] uppercase tracking-wider text-amber-300 font-bold mb-1.5">
                Vous êtes le propriétaire de S-Gravare ?
              </div>
              <p className="text-[11px] text-stone-400 leading-relaxed mb-2.5">
                Si votre compte est bien celui du créateur (e-mail propriétaire), vous pouvez
                confirmer ici votre rôle d’Administrateur.
              </p>
              <button
                type="button"
                disabled={claiming || !access.authenticated}
                onClick={() => void handleClaim()}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl gold-btn font-display font-bold text-xs uppercase tracking-wider text-amber-50 flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {claiming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crown className="w-4 h-4" />}
                <span>Confirmer mon rôle Administrateur</span>
              </button>
            </div>
          </div>
        )}

        {/* Espace d'équipe */}
        {isTeam && (
          <>
            {/* Compte suspendu */}
            {access.isSuspended && (
              <div className="mt-4 p-3.5 rounded-xl bg-red-950/50 border border-red-600/50 flex items-start gap-2.5 text-left">
                <Skull className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                <div className="text-xs text-red-100">
                  <div className="font-bold uppercase tracking-wider text-[11px]">
                    Compte suspendu
                  </div>
                  <p className="text-stone-300 mt-0.5">
                    {access.statusReason || 'Contactez l’administrateur du royaume.'}
                  </p>
                </div>
              </div>
            )}

            {/* Onglets */}
            <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1">
              {visibleTabs.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`shrink-0 min-h-[40px] px-3 py-2 rounded-lg border text-[11px] sm:text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer ${
                      active
                        ? 'bg-amber-500/20 border-amber-400/70 text-amber-100'
                        : 'bg-black/50 border-amber-800/40 text-stone-300 hover:border-amber-500/60 hover:text-amber-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            {error && (
              <div className="mt-3 p-3 rounded-xl bg-red-950/40 border border-red-600/40 text-[11px] text-red-100 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Vue d'ensemble */}
            {tab === 'overview' && (
              <section className="mt-4 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <StatCard
                    label="Joueurs inscrits"
                    value={overview?.total_players ?? '—'}
                    hint={`${overview?.new_today ?? 0} aujourd’hui`}
                    icon={Users}
                  />
                  <StatCard
                    label="Héros actifs"
                    value={overview?.heroes ?? '—'}
                    hint={`Niv. moyen ${overview?.avg_level ?? 0}`}
                    icon={Skull}
                  />
                  <StatCard
                    label="Équipe"
                    value={`${overview?.admins ?? 0} / ${overview?.moderators ?? 0}`}
                    hint="Admins / Modérateurs"
                    icon={Shield}
                  />
                  <StatCard
                    label="Sanctions"
                    value={`${overview?.suspended ?? 0} / ${overview?.muted ?? 0}`}
                    hint="Suspendus / Muets"
                    icon={AlertTriangle}
                  />
                  <StatCard
                    label="Chat"
                    value={overview?.chat_messages ?? '—'}
                    hint="Messages du royaume"
                    icon={MessageSquare}
                  />
                  <StatCard
                    label="Annonces"
                    value={overview?.announcements ?? '—'}
                    hint="Actives"
                    icon={BellRing}
                  />
                  <StatCard
                    label="Niveau record"
                    value={overview?.top_level ?? '—'}
                    hint="Héros le plus puissant"
                    icon={Crown}
                  />
                  <StatCard
                    label="Mon rôle"
                    value={ROLE_LABELS[access.role]}
                    hint={isAdmin ? 'Tous les droits' : 'Droits de modération'}
                    icon={ShieldCheck}
                  />
                </div>

                <div className="obsidian-panel rounded-xl border border-amber-700/35 p-4 text-left">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-200 mb-1.5">
                    Rappel des droits
                  </h3>
                  <ul className="text-[11px] text-stone-300 space-y-1.5 leading-relaxed">
                    <li>
                      <strong className="text-amber-200">Administrateur</strong> — rôles, annonces,
                      sanctions, suppression de messages, journal complet.
                    </li>
                    <li>
                      <strong className="text-sky-200">Modérateur</strong> — sanctions
                      (mute/suspension) et suppression de messages. Ne peut pas nommer d’autres
                      modérateurs ni toucher à l’administration.
                    </li>
                    <li>
                      <strong className="text-stone-200">Joueur</strong> — aucune visibilité sur cet
                      espace.
                    </li>
                  </ul>
                </div>
              </section>
            )}

            {/* Joueurs */}
            {tab === 'players' && (
              <section className="mt-4 space-y-2.5 text-left">
                <input
                  type="search"
                  value={playerFilter}
                  onChange={(e) => setPlayerFilter(e.target.value)}
                  placeholder="Rechercher un joueur, un e-mail ou un héros…"
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-black/60 border border-amber-700/40 text-xs text-amber-50 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                />

                {filteredPlayers.length === 0 && (
                  <div className="p-5 rounded-xl bg-black/40 border border-amber-800/30 text-center text-xs text-stone-400">
                    Aucun joueur pour le moment. Les comptes créés apparaîtront ici
                    automatiquement.
                  </div>
                )}

                {filteredPlayers.map((player) => {
                  const isSelf = Boolean(access.userId) && player.id === access.userId;
                  const busy = busyId === player.id;
                  return (
                    <div
                      key={player.id}
                      className="rounded-xl bg-black/50 border border-amber-800/35 p-3 sm:p-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-amber-100 truncate">
                              {player.displayName || player.email || 'Joueur'}
                            </span>
                            <RoleBadge role={player.role} />
                            {player.isSuspended && (
                              <span className="text-[10px] font-bold uppercase tracking-wider text-red-300 border border-red-500/50 bg-red-950/40 px-1.5 py-0.5 rounded">
                                Suspendu
                              </span>
                            )}
                            {player.isMuted && (
                              <span className="text-[10px] font-bold uppercase tracking-wider text-orange-200 border border-orange-500/50 bg-orange-950/30 px-1.5 py-0.5 rounded">
                                Muet
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                            {player.email || 'e-mail masqué'}
                          </div>
                          <div className="text-[11px] text-stone-500 mt-0.5">
                            {player.heroName
                              ? `${player.heroName} · Niv. ${player.heroLevel ?? 1} · ${player.heroPower ?? 0} PUI`
                              : 'Aucun héros créé'}
                            {' · inscrit le '}
                            {formatAdminDate(player.createdAt)}
                          </div>
                          {player.statusReason && (player.isSuspended || player.isMuted) && (
                            <div className="text-[10px] text-red-300/90 mt-1">
                              Motif : {player.statusReason}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {isAdmin && (
                            <select
                              value={player.role}
                              disabled={busy}
                              onChange={(e) =>
                                void handleRoleChange(player, e.target.value as PlayerRole)
                              }
                              className="min-h-[34px] px-2 py-1 rounded-lg bg-black/70 border border-amber-600/40 text-[11px] font-semibold text-amber-100 cursor-pointer"
                            >
                              <option value="player">Joueur</option>
                              <option value="moderator">Modérateur</option>
                              <option value="admin">Administrateur</option>
                            </select>
                          )}

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleStatus(player, { muted: !player.isMuted })}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-bold uppercase tracking-wider transition cursor-pointer disabled:opacity-50 ${
                              player.isMuted
                                ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-200'
                                : 'bg-black/60 border-orange-600/40 text-orange-200 hover:border-orange-400'
                            }`}
                          >
                            {player.isMuted ? 'Rendre la parole' : 'Mute'}
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleStatus(player, { suspended: !player.isSuspended })
                            }
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-bold uppercase tracking-wider transition cursor-pointer disabled:opacity-50 ${
                              player.isSuspended
                                ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-200'
                                : 'bg-red-950/40 border-red-600/50 text-red-200 hover:border-red-400'
                            }`}
                          >
                            {player.isSuspended ? 'Réintégrer' : 'Suspendre'}
                          </button>
                        </div>
                      </div>
                      {isSelf && (
                        <div className="text-[10px] text-stone-500 mt-1.5">
                          (votre propre compte)
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            )}

            {/* Annonces */}
            {tab === 'announcements' && (
              <section className="mt-4 space-y-3 text-left">
                {isAdmin ? (
                  <form
                    onSubmit={(e) => void handlePublish(e)}
                    className="obsidian-panel rounded-xl border border-amber-600/40 p-3.5 space-y-2.5"
                  >
                    <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-200 flex items-center gap-1.5">
                      <Megaphone className="w-4 h-4" />
                      Publier une annonce du royaume
                    </h3>
                    <input
                      type="text"
                      maxLength={80}
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      placeholder="Titre (ex. Maintenance ce soir)"
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-black/60 border border-amber-700/40 text-xs text-amber-50 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                    />
                    <textarea
                      rows={3}
                      maxLength={400}
                      value={annMessage}
                      onChange={(e) => setAnnMessage(e.target.value)}
                      placeholder="Message affiché aux joueurs…"
                      className="w-full px-3 py-2 rounded-lg bg-black/60 border border-amber-700/40 text-xs text-amber-50 placeholder:text-stone-500 focus:outline-none focus:border-amber-400 resize-y"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={annLevel}
                        onChange={(e) =>
                          setAnnLevel(e.target.value as AnnouncementRow['level'])
                        }
                        className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-black/70 border border-amber-600/40 text-[11px] font-semibold text-amber-100"
                      >
                        <option value="info">Information</option>
                        <option value="important">Important</option>
                        <option value="maintenance">Maintenance</option>
                      </select>
                      <button
                        type="submit"
                        className="min-h-[38px] px-4 py-1.5 rounded-lg gold-btn font-display font-bold text-[11px] uppercase tracking-wider text-amber-50 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Megaphone className="w-3.5 h-3.5" />
                        Publier
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="p-3 rounded-xl bg-sky-950/30 border border-sky-700/40 text-[11px] text-sky-100">
                    La publication d’annonces est réservée à l’Administrateur.
                  </div>
                )}

                {announcements.length === 0 && (
                  <div className="p-5 rounded-xl bg-black/40 border border-amber-800/30 text-center text-xs text-stone-400">
                    Aucune annonce publiée pour le moment.
                  </div>
                )}

                {announcements.map((ann) => (
                  <div
                    key={ann.id}
                    className={`rounded-xl border p-3 ${
                      ann.is_active
                        ? 'bg-black/50 border-amber-700/40'
                        : 'bg-black/30 border-stone-700/40 opacity-70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-amber-100">{ann.title}</span>
                          <span className="text-[10px] uppercase tracking-wider text-stone-400 border border-stone-600/50 rounded px-1.5 py-0.5">
                            {ann.level}
                          </span>
                          {!ann.is_active && (
                            <span className="text-[10px] uppercase tracking-wider text-stone-400">
                              archivée
                            </span>
                          )}
                        </div>
                        {editingAnnId === ann.id ? (
                          <div className="mt-2 space-y-1.5">
                            <input
                              type="text"
                              maxLength={80}
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg bg-black/70 border border-amber-600/50 text-[11px] text-amber-50 focus:outline-none focus:border-amber-400"
                            />
                            <textarea
                              rows={3}
                              maxLength={400}
                              value={editMessage}
                              onChange={(e) => setEditMessage(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-black/70 border border-amber-600/50 text-[11px] text-amber-50 focus:outline-none focus:border-amber-400 resize-y"
                            />
                            <div className="flex flex-wrap items-center gap-1.5">
                              <select
                                value={editLevel}
                                onChange={(e) =>
                                  setEditLevel(e.target.value as AnnouncementRow['level'])
                                }
                                className="min-h-[32px] px-2 py-1 rounded-lg bg-black/70 border border-amber-600/40 text-[10px] font-semibold text-amber-100"
                              >
                                <option value="info">Information</option>
                                <option value="important">Important</option>
                                <option value="maintenance">Maintenance</option>
                              </select>
                              <button
                                type="button"
                                disabled={busyId === ann.id}
                                onClick={() => void handleSaveAnnouncement(ann.id)}
                                className="min-h-[32px] px-3 py-1 rounded-lg gold-btn text-[10px] font-bold uppercase tracking-wider text-amber-50 cursor-pointer disabled:opacity-60"
                              >
                                Enregistrer
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingAnnId(null)}
                                className="min-h-[32px] px-3 py-1 rounded-lg bg-black/60 border border-stone-600/60 text-[10px] font-bold text-stone-300 cursor-pointer"
                              >
                                Annuler
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="text-[11px] text-stone-300 mt-1 leading-relaxed whitespace-pre-line">
                              {ann.message}
                            </p>
                            <div className="text-[10px] text-stone-500 mt-1">
                              {ann.author_name || 'Administration'} ·{' '}
                              {formatAdminDate(ann.created_at)}
                            </div>
                          </>
                        )}
                      </div>
                      {isAdmin && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditAnnouncement(ann)}
                            className="min-h-[30px] min-w-[30px] p-1.5 rounded-lg bg-black/60 border border-sky-600/45 text-sky-200 flex items-center justify-center cursor-pointer"
                            title="Modifier le texte"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const r = await setAnnouncementActive(ann.id, !ann.is_active);
                              onNotify(r.message);
                              if (r.ok) await loadAll();
                            }}
                            className="min-h-[30px] min-w-[30px] p-1.5 rounded-lg bg-black/60 border border-amber-600/40 text-amber-200 flex items-center justify-center cursor-pointer"
                            title={ann.is_active ? 'Archiver' : 'Réactiver'}
                          >
                            {ann.is_active ? (
                              <Hammer className="w-3.5 h-3.5" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const r = await deleteAnnouncement(ann.id);
                              onNotify(r.message);
                              if (r.ok) await loadAll();
                            }}
                            className="min-h-[30px] min-w-[30px] p-1.5 rounded-lg bg-black/60 border border-red-700/40 text-red-300 flex items-center justify-center cursor-pointer"
                            title="Supprimer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </section>
            )}

            {/* Chat */}
            {tab === 'chat' && (
              <section className="mt-4 space-y-2 text-left">
                {chat.length === 0 && (
                  <div className="p-5 rounded-xl bg-black/40 border border-amber-800/30 text-center text-xs text-stone-400">
                    Aucun message dans le chat du royaume.
                  </div>
                )}
                {chat.map((msg) => (
                  <div
                    key={msg.id}
                    className="rounded-lg bg-black/50 border border-amber-800/30 p-2.5 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-amber-200">
                        {msg.sender_name}
                        <span className="text-stone-500 font-normal"> · {msg.channel} · </span>
                        <span className="text-stone-500 font-normal">
                          {formatAdminDate(msg.created_at)}
                        </span>
                      </div>
                      <p className="text-xs text-stone-200 break-words">{msg.message}</p>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === msg.id}
                      onClick={() => void handleDeleteChat(msg.id)}
                      className="shrink-0 min-h-[30px] min-w-[30px] p-1.5 rounded-lg bg-red-950/40 border border-red-700/40 text-red-300 flex items-center justify-center cursor-pointer disabled:opacity-50"
                      title="Supprimer ce message"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </section>
            )}

            {/* Journal */}
            {tab === 'journal' && (
              <section className="mt-4 space-y-2 text-left">
                {journal.length === 0 && (
                  <div className="p-5 rounded-xl bg-black/40 border border-amber-800/30 text-center text-xs text-stone-400">
                    Aucune action enregistrée pour l’instant.
                  </div>
                )}
                {journal.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg bg-black/50 border border-stone-700/40 px-2.5 py-2 text-[11px]"
                  >
                    <span className="font-bold text-amber-200">{entry.actor_email || 'Équipe'}</span>
                    <span className="text-stone-400"> · {entry.action}</span>
                    {entry.target_label && (
                      <span className="text-stone-300"> → {entry.target_label}</span>
                    )}
                    <span className="text-stone-500"> · {formatAdminDate(entry.created_at)}</span>
                  </div>
                ))}
              </section>
            )}

            {/* Mon accès */}
            {tab === 'access' && (
              <section className="mt-4 space-y-3 text-left">
                <div className="obsidian-panel rounded-xl border border-amber-700/35 p-4">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-200 mb-2">
                    Votre identité de jeu
                  </h3>
                  <div className="space-y-1.5 text-[11px] text-stone-300">
                    <div>
                      <span className="text-stone-500">Pseudo : </span>
                      {access.displayName || '—'}
                    </div>
                    <div>
                      <span className="text-stone-500">E-mail : </span>
                      {access.email || '—'}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-stone-500">Rôle : </span>
                      <RoleBadge role={access.role} />
                    </div>
                    <div>
                      <span className="text-stone-500">Statut : </span>
                      {access.isSuspended
                        ? 'Suspendu'
                        : access.isMuted
                          ? 'Retrait de parole'
                          : 'Actif'}
                    </div>
                  </div>
                </div>

                {!isAdmin && (
                  <div className="rounded-xl bg-black/50 border border-amber-600/30 p-3.5">
                    <div className="text-[11px] uppercase tracking-wider text-amber-300 font-bold mb-1.5">
                      Devenir administrateur propriétaire
                    </div>
                    <p className="text-[11px] text-stone-400 leading-relaxed mb-2.5">
                      Cette action est réservée au compte propriétaire déclaré de S-Gravare. Toute
                      autre personne est refusée par le serveur.
                    </p>
                    <button
                      type="button"
                      disabled={claiming}
                      onClick={() => void handleClaim()}
                      className="w-full min-h-[42px] py-2.5 px-4 rounded-xl gold-btn font-display font-bold text-[11px] uppercase tracking-wider text-amber-50 flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                    >
                      {claiming ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Crown className="w-4 h-4" />
                      )}
                      Confirmer mon rôle Administrateur
                    </button>
                  </div>
                )}

                {isAdmin && (
                  <form
                    onSubmit={(e) => void handleAddOwner(e)}
                    className="rounded-xl bg-black/50 border border-amber-600/30 p-3.5 space-y-2"
                  >
                    <div className="text-[11px] uppercase tracking-wider text-amber-300 font-bold">
                      Ajouter un e-mail de confiance
                    </div>
                    <p className="text-[11px] text-stone-400 leading-relaxed">
                      Un compte créé avec cet e-mail pourra confirmer le rôle Administrateur.
                      Réservé au propriétaire.
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="email"
                        value={ownerEmail}
                        onChange={(e) => setOwnerEmail(e.target.value)}
                        placeholder="co-proprietaire@exemple.com"
                        className="flex-1 min-h-[40px] px-3 py-2 rounded-lg bg-black/60 border border-amber-700/40 text-xs text-amber-50 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="submit"
                        className="min-h-[40px] px-4 py-1.5 rounded-lg obsidian-card border-amber-500/45 font-display font-bold text-[11px] uppercase tracking-wider text-amber-100 cursor-pointer"
                      >
                        Ajouter
                      </button>
                    </div>
                  </form>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
};
