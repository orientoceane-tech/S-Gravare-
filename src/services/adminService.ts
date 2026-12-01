import type { User } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabaseCloud';

/**
 * S-GRAVARE — Service de rôles & d'administration.
 *
 * Trois niveaux de droits, vérifiés CÔTÉ SERVEUR (fonctions Postgres + RLS) :
 *  - `admin`     : propriétaire du royaume (gestion des rôles, annonces, joueurs)
 *  - `moderator` : équipe de confiance (mute, suspension provisoire, suppression de messages)
 *  - `player`    : rôle par défaut à l'inscription (aucun accès aux outils d'équipe)
 *
 * Aucune donnée de rôle n'est décidée par le navigateur : l'interface ne fait
 * qu'afficher ce que le serveur autorise réellement.
 */

export type PlayerRole = 'player' | 'moderator' | 'admin';

export interface MyAccessState {
  authenticated: boolean;
  userId: string | null;
  role: PlayerRole;
  email: string | null;
  displayName: string | null;
  isSuspended: boolean;
  isMuted: boolean;
  statusReason: string | null;
}

export interface AdminPlayerRow {
  id: string;
  email: string | null;
  displayName: string | null;
  role: PlayerRole;
  isSuspended: boolean;
  isMuted: boolean;
  statusReason: string | null;
  createdAt: string;
  lastSeenAt: string;
  heroName: string | null;
  heroLevel: number | null;
  heroPower: number | null;
}

export interface AdminOverview {
  total_players: number;
  admins: number;
  moderators: number;
  suspended: number;
  muted: number;
  heroes: number;
  avg_level: number;
  top_level: number;
  chat_messages: number;
  new_today: number;
  announcements: number;
}

export interface AnnouncementRow {
  id: string;
  author_name: string | null;
  title: string;
  message: string;
  level: 'info' | 'important' | 'maintenance';
  is_active: boolean;
  created_at: string;
}

export interface ChatRow {
  id: string;
  sender_name: string;
  channel: string;
  message: string;
  created_at: string;
}

export interface JournalRow {
  id: string;
  actor_email: string | null;
  action: string;
  target_label: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface AdminResult<T = undefined> {
  ok: boolean;
  message: string;
  data?: T;
}

export const ROLE_LABELS: Record<PlayerRole, string> = {
  admin: 'Administrateur',
  moderator: 'Modérateur',
  player: 'Joueur',
};

export function isTeamRole(role: PlayerRole): boolean {
  return role === 'admin' || role === 'moderator';
}

function pickDisplayName(user: User): string | null {
  return (
    (user.user_metadata?.display_name as string | undefined) ||
    (user.user_metadata?.full_name as string | undefined) ||
    (user.email ? user.email.split('@')[0] : null)
  );
}

/**
 * Disponibilité réelle du service d'administration (serveur relié ou non).
 */
export function isAdminSpaceAvailable(): boolean {
  return Boolean(getSupabaseClient());
}

/**
 * Lit le rôle et le statut du joueur connecté, directement auprès du serveur.
 */
export async function getMyAccess(): Promise<MyAccessState> {
  const fallback: MyAccessState = {
    authenticated: false,
    userId: null,
    role: 'player',
    email: null,
    displayName: null,
    isSuspended: false,
    isMuted: false,
    statusReason: null,
  };

  const sb = getSupabaseClient();
  if (!sb) return fallback;

  try {
    const { data: userData } = await sb.auth.getUser();
    const user = userData.user;
    if (!user) return fallback;

    const { data, error } = await sb
      .from('profiles')
      .select('role, email, display_name, is_suspended, is_muted, status_reason')
      .eq('id', user.id)
      .maybeSingle();

    if (error || !data) {
      // Profil pas encore créé (première connexion) : rôle joueur par défaut.
      return {
        ...fallback,
        authenticated: true,
        userId: user.id,
        email: user.email ?? null,
        displayName: pickDisplayName(user),
      };
    }

    const role = (data.role as PlayerRole) || 'player';
    return {
      authenticated: true,
      userId: user.id,
      role,
      email: (data.email as string) ?? user.email ?? null,
      displayName: (data.display_name as string) ?? pickDisplayName(user),
      isSuspended: Boolean(data.is_suspended),
      isMuted: Boolean(data.is_muted),
      statusReason: (data.status_reason as string) ?? null,
    };
  } catch {
    return fallback;
  }
}

/**
 * Réservé au propriétaire du royaume (e-mail déclaré comme administrateur) :
 * confirme le rôle `admin` côté serveur. Une autre personne reçoit `NOT_OWNER`.
 */
export async function claimOwnerAdmin(): Promise<AdminResult> {
  const sb = getSupabaseClient();
  if (!sb) {
    return { ok: false, message: 'Le serveur des comptes n’est pas encore relié.' };
  }

  const { data, error } = await sb.rpc('claim_owner_admin');

  if (error) {
    return { ok: false, message: error.message };
  }

  if (data === 'ADMIN_CONFIRMED') {
    return { ok: true, message: 'Rôle Administrateur confirmé. Bienvenue, Souverain.' };
  }
  if (data === 'NOT_OWNER') {
    return {
      ok: false,
      message: 'Ce compte n’est pas le propriétaire déclaré de S-Gravare.',
    };
  }
  return { ok: false, message: 'Impossible de confirmer le rôle pour le moment.' };
}

export async function fetchAdminOverview(): Promise<AdminResult<AdminOverview>> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };

  const { data, error } = await sb.rpc('admin_overview');
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: '', data: data as AdminOverview };
}

export async function fetchAdminPlayers(): Promise<AdminResult<AdminPlayerRow[]>> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };

  const { data, error } = await sb.rpc('admin_list_players');
  if (error) return { ok: false, message: error.message };

  const rows = (data as Array<Record<string, unknown>>) || [];
  return {
    ok: true,
    message: '',
    data: rows.map((row) => ({
      id: String(row.id),
      email: (row.email as string) ?? null,
      displayName: (row.display_name as string) ?? null,
      role: ((row.role as PlayerRole) || 'player') as PlayerRole,
      isSuspended: Boolean(row.is_suspended),
      isMuted: Boolean(row.is_muted),
      statusReason: (row.status_reason as string) ?? null,
      createdAt: String(row.created_at ?? ''),
      lastSeenAt: String(row.last_seen_at ?? ''),
      heroName: (row.hero_name as string) ?? null,
      heroLevel: row.hero_level === null || row.hero_level === undefined ? null : Number(row.hero_level),
      heroPower: row.hero_power === null || row.hero_power === undefined ? null : Number(row.hero_power),
    })),
  };
}

/** Réservé à l'Administrateur. */
export async function updatePlayerRole(
  userId: string,
  role: PlayerRole
): Promise<AdminResult> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };

  const { error } = await sb.rpc('admin_set_role', { target: userId, new_role: role });
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: `Rôle mis à jour : ${ROLE_LABELS[role]}.` };
}

/** Réservé à l'équipe (modérateurs et administrateurs). */
export async function updatePlayerStatus(
  userId: string,
  status: { suspended: boolean; muted: boolean; reason?: string }
): Promise<AdminResult> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };

  const { error } = await sb.rpc('admin_set_status', {
    target: userId,
    suspended: status.suspended,
    muted: status.muted,
    reason: status.reason ?? null,
  });
  if (error) return { ok: false, message: error.message };

  const label = status.suspended ? 'compte suspendu' : status.muted ? 'joueur réduit au silence' : 'joueur rétabli';
  return { ok: true, message: `Statut appliqué : ${label}.` };
}

export async function fetchAnnouncements(
  activeOnly = false
): Promise<AdminResult<AnnouncementRow[]>> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };

  let query = sb
    .from('announcements')
    .select('id, author_name, title, message, level, is_active, created_at')
    .order('created_at', { ascending: false })
    .limit(30);

  if (activeOnly) query = query.eq('is_active', true);

  const { data, error } = await query;
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: '', data: (data as AnnouncementRow[]) || [] };
}

/** Réservé à l'Administrateur (contrôlé par la politique RLS du serveur). */
export async function publishAnnouncement(input: {
  title: string;
  message: string;
  level: AnnouncementRow['level'];
}): Promise<AdminResult> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };

  const title = input.title.trim();
  const message = input.message.trim();
  if (!title || !message) {
    return { ok: false, message: 'Un titre et un message sont nécessaires.' };
  }

  const { data: userData } = await sb.auth.getUser();
  if (!userData.user) return { ok: false, message: 'Session expirée, reconnectez-vous.' };

  const { error } = await sb.from('announcements').insert({
    author_id: userData.user.id,
    author_name: pickDisplayName(userData.user),
    title,
    message,
    level: input.level,
  });

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: 'Annonce publiée dans le royaume.' };
}

export async function setAnnouncementActive(
  id: string,
  active: boolean
): Promise<AdminResult> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };

  const { error } = await sb.from('announcements').update({ is_active: active }).eq('id', id);
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: active ? 'Annonce réactivée.' : 'Annonce archivée.' };
}

export async function updateAnnouncement(
  id: string,
  input: { title: string; message: string; level: AnnouncementRow['level'] }
): Promise<AdminResult> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };

  const title = input.title.trim();
  const message = input.message.trim();
  if (title.length < 3) return { ok: false, message: 'Titre trop court (3 caractères min).' };
  if (message.length < 5) return { ok: false, message: 'Message trop court (5 caractères min).' };

  const { error } = await sb
    .from('announcements')
    .update({ title, message, level: input.level, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: 'Annonce modifiée.' };
}

export async function deleteAnnouncement(id: string): Promise<AdminResult> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };

  const { error } = await sb.from('announcements').delete().eq('id', id);
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: 'Annonce supprimée.' };
}

export async function fetchRecentChat(
  limit = 60
): Promise<AdminResult<ChatRow[]>> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };

  const { data, error } = await sb
    .from('chat_messages')
    .select('id, sender_name, channel, message, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: '', data: (data as ChatRow[]) || [] };
}

export async function deleteChatMessage(id: string): Promise<AdminResult> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };

  const { error } = await sb.rpc('admin_delete_chat', { chat_id: id });
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: 'Message supprimé du chat.' };
}

export async function fetchJournal(limit = 40): Promise<AdminResult<JournalRow[]>> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };

  const { data, error } = await sb
    .from('admin_actions')
    .select('id, actor_email, action, target_label, details, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: '', data: (data as JournalRow[]) || [] };
}

/** Réservé à l'Administrateur : ajoute un e-mail de confiance comme co-propriétaire. */
export async function addOwnerEmail(email: string): Promise<AdminResult> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Serveur non configuré.' };

  const { error } = await sb.rpc('admin_add_owner_email', { candidate: email.trim() });
  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: 'E-mail ajouté : ce compte pourra confirmer le rôle Administrateur.',
  };
}

export function formatAdminDate(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
