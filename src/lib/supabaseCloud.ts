import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { ArenaRival, ChatMessage, ComputedStats, GameSaveState } from '../types/game';
import { normalizeGenderId, normalizeLineageId } from '../data/loreAndClasses';

const CLOUD_CFG_KEY = 'couronne_obsidienne_supabase_cfg_v1';

export interface SupabaseConnectionConfig {
  url: string;
  anonKey: string;
}

let cachedClient: SupabaseClient | null = null;
let cachedUrl = '';
let cachedKey = '';

export function getSavedSupabaseConfig(): SupabaseConnectionConfig {
  const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SUPABASE_URL || '';
  const envKey = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SUPABASE_ANON_KEY || '';
  try {
    const raw = localStorage.getItem(CLOUD_CFG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SupabaseConnectionConfig;
      if (parsed.url && parsed.anonKey) return parsed;
    }
  } catch {
    // ignore
  }
  return { url: envUrl, anonKey: envKey };
}

export function saveSupabaseConfig(cfg: SupabaseConnectionConfig) {
  localStorage.setItem(CLOUD_CFG_KEY, JSON.stringify(cfg));
  cachedClient = null;
}

export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey } = getSavedSupabaseConfig();
  if (!url || !anonKey) return null;
  if (cachedClient && cachedUrl === url && cachedKey === anonKey) {
    return cachedClient;
  }
  try {
    cachedClient = createClient(url.trim(), anonKey.trim());
    cachedUrl = url.trim();
    cachedKey = anonKey.trim();
    return cachedClient;
  } catch {
    return null;
  }
}

export async function getCurrentCloudUser(): Promise<User | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data } = await sb.auth.getUser();
  return data.user || null;
}

export async function syncHeroToCloud(state: GameSaveState, stats: ComputedStats): Promise<{ ok: boolean; error?: string }> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, error: 'Serveur Supabase non configuré.' };
  const { data: userData } = await sb.auth.getUser();
  const user = userData.user;
  if (!user) return { ok: false, error: 'Non connecté à un compte joueur.' };

  const { error } = await sb.from('heroes').upsert(
    {
      user_id: user.id,
      hero_name: state.heroName,
      clan_tag: state.clanTag || 'SOLO',
      lineage: state.lineage,
      class_id: state.classId,
      // Colonne publique : alimente la vue hero_public (portraits d'Arène).
      gender: state.gender,
      level: state.level,
      honor: state.honor,
      power: stats.power,
      atk: stats.atk,
      max_hp: stats.maxHp,
      def: stats.def,
      crit: stats.crit,
      save_json: state,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function loadHeroFromCloud(): Promise<{ save?: GameSaveState; error?: string }> {
  const sb = getSupabaseClient();
  if (!sb) return { error: 'Serveur Supabase non configuré.' };
  const { data: userData } = await sb.auth.getUser();
  if (!userData.user) return { error: 'Non connecté.' };

  const { data, error } = await sb
    .from('heroes')
    .select('save_json')
    .eq('user_id', userData.user.id)
    .maybeSingle();

  if (error) return { error: error.message };
  if (!data?.save_json) return { error: 'Aucune sauvegarde trouvée sur ce compte.' };
  return { save: data.save_json as GameSaveState };
}

/**
 * Colonnes publiques autorisées pour l'Arène et le classement.
 * Aucune ressource, aucun inventaire : uniquement de quoi afficher un rival.
 */
const PUBLIC_HERO_COLUMNS =
  'user_id, hero_name, clan_tag, lineage, class_id, gender, level, honor, power, atk, max_hp, def, crit';

type PublicHeroRow = Record<string, unknown>;

/**
 * S-GRAVARE — lecture publique d'Arène.
 *
 * La sauvegarde privée (`save_json`) n'est plus lisible depuis cette table.
 * La source normale est la vue `hero_public` (migration 0003).
 *
 * Tant que la migration n'est pas appliquée, la vue n'existe pas encore : on
 * retombe alors sur `heroes` en ne demandant QUE des colonnes publiques. Un
 * visiteur non connecté ne recevra rien (RLS propriétaire) — c'est le
 * comportement voulu : les rivaux en ligne sont réservés aux comptes.
 */
export async function fetchOnlineArenaPlayers(excludeUserId?: string): Promise<ArenaRival[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];

  const run = (source: 'hero_public' | 'heroes') => {
    let q = sb
      .from(source)
      .select(PUBLIC_HERO_COLUMNS)
      .order('honor', { ascending: false })
      .limit(15);
    if (excludeUserId) {
      q = q.neq('user_id', excludeUserId);
    }
    return q;
  };

  let { data, error } = await run('hero_public');
  if (error) {
    // Repli avant migration : mêmes colonnes publiques, sur la table d'origine.
    const fallback = await run('heroes');
    data = fallback.data;
    error = fallback.error;
  }

  if (error || !data) return [];

  return (data as PublicHeroRow[]).map((row) => {
    return {
      id: `online_${row.user_id}`,
      cloudUserId: row.user_id as string,
      name: row.hero_name as string,
      title: 'Joueur en Ligne',
      clanTag: (row.clan_tag as string) || 'SOLO',
      lineage: normalizeLineageId(row.lineage as string),
      gender: normalizeGenderId(row.gender as string),
      classId: (row.class_id as 'executeur' | 'rempart' | 'oracle') || 'executeur',
      level: Number(row.level) || 1,
      power: Number(row.power) || 200,
      hp: Number(row.max_hp) || 350,
      atk: Number(row.atk) || 45,
      def: Number(row.def) || 20,
      crit: Number(row.crit) || 12,
      honorReward: 55,
      silverReward: 220 + Number(row.level) * 65,
    };
  });
}

/* ------------------------------------------------------------------ */
/* PORTEFEUILLE DE CRISTAUX (migration 0004)                           */
/* ------------------------------------------------------------------ */

export type CrystalWalletRow = Record<string, number>;

/** Lit le portefeuille autoritaire du compte. `null` si indisponible. */
export async function fetchCrystalWallet(): Promise<CrystalWalletRow | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  try {
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) return null;

    const { data, error } = await sb
      .from('crystal_wallets')
      .select('crystal_id, quantity');

    if (error || !data) return null;

    const wallet: CrystalWalletRow = {};
    (data as { crystal_id: string; quantity: number }[]).forEach((row) => {
      wallet[row.crystal_id] = Number(row.quantity) || 0;
    });
    return wallet;
  } catch {
    return null;
  }
}

/**
 * Reprise de l'existant : transfère une seule fois le stock local vers la base.
 * Refusé si le portefeuille serveur contient déjà des cristaux, pour ne jamais
 * écraser un stock qui aurait progressé côté serveur.
 */
export async function syncCrystalWallet(
  local: Record<string, number>
): Promise<CrystalWalletRow | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  try {
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) return null;

    const existing = await fetchCrystalWallet();
    if (!existing) return null;
    const already = Object.values(existing).reduce((a, b) => a + b, 0);
    if (already > 0) return existing;

    // La reprise passe désormais par `claim_initial_crystals` (migration 0008).
    // L'ancienne boucle `apply_crystal_op('grant')` a été retirée de la base :
    // elle permettait de se créditer 50 cristaux autant de fois qu'on voulait.
    //
    // La nouvelle fonction est ATOMIQUE et UNIQUE : elle ne s'ouvre qu'une
    // fois par compte et plafonne chaque catégorie. On n'envoie donc que les
    // catégories réellement connues.
    const payload: Record<string, number> = {};
    for (const [crystalId, rawAmount] of Object.entries(local)) {
      const amount = Math.floor(Number(rawAmount) || 0);
      if (!CRYSTALS_TIER_BY_ID[crystalId] || amount <= 0) continue;
      payload[crystalId] = amount;
    }
    if (Object.keys(payload).length === 0) return existing;

    const { error } = await sb.rpc('claim_initial_crystals', {
      p_wallet: payload,
    });
    if (error) return null;
    return await fetchCrystalWallet();
  } catch {
    return null;
  }
}

/** Correspondance inverse id de cristal → catégorie. */
const CRYSTALS_TIER_BY_ID: Record<string, number> = {
  crystal_fer: 1,
  crystal_acier: 2,
  crystal_ambre: 3,
  crystal_royal: 4,
  crystal_maudit: 5,
  crystal_mythique: 6,
};

/* ------------------------------------------------------------------ */
/* RESSOURCES AUTORITAIRES (migration 0006)                            */
/* ------------------------------------------------------------------ */

/** Ressources dont la quantité réelle vit en base. */
export type ResourceId = 'silver' | 'rubies' | 'soulShards' | 'honor' | 'gold';

export type ResourceWalletRow = Partial<Record<ResourceId, number>>;

/** Lit le portefeuille autoritaire. `null` si la base n'est pas disponible. */
export async function fetchResourceWallet(): Promise<ResourceWalletRow | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  try {
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) return null;

    const { data, error } = await sb
      .from('player_resources')
      .select('resource_id, amount');

    if (error || !data) return null;

    const wallet: ResourceWalletRow = {};
    (data as { resource_id: string; amount: number }[]).forEach((row) => {
      wallet[row.resource_id as ResourceId] = Number(row.amount) || 0;
    });
    return wallet;
  } catch {
    return null;
  }
}

/**
 * Reprise de l'existant, UNE SEULE FOIS pour tout le compte.
 *
 * On appelle `claim_initial_resources`, qui est ATOMIQUE et encadrée :
 *  • si le serveur porte déjà des valeurs, elle ne modifie RIEN et renvoie
 *    l'état réel (`already: true`) ;
 *  • sinon elle reprend le stock local, en le plafonnant, pour qu'une
 *    sauvegarde locale truquée ne puisse pas injecter une fortune.
 *
 * Le client ne peut donc jamais réécrire un solde déjà existant.
 */
export async function syncResourceWallet(
  local: ResourceWalletRow
): Promise<ResourceWalletRow | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  try {
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) return null;

    const { data, error } = await sb.rpc('claim_initial_resources', {
      p_silver: Math.max(0, Math.floor(Number(local.silver) || 0)),
      p_rubies: Math.max(0, Math.floor(Number(local.rubies) || 0)),
      p_shards: Math.max(0, Math.floor(Number(local.soulShards) || 0)),
      p_honor: Math.max(0, Math.floor(Number(local.honor) || 0)),
    });
    if (error || !data) return null;
    const payload = data as {
      ok?: boolean;
      already?: boolean;
      wallet?: ResourceWalletRow;
    };
    if (!payload.ok) return null;
    return payload.wallet || null;
  } catch {
    return null;
  }
}

/**
 * Dépense autoritaire d'une ressource.
 * Renvoie le portefeuille à jour, ou `null` en cas de refus / d'indisponibilité.
 */
export async function spendResource(
  resource: ResourceId,
  amount: number
): Promise<ResourceWalletRow | null> {
  const sb = getSupabaseClient();
  if (!sb || amount <= 0) return null;
  try {
    const { data, error } = await sb.rpc('apply_resource_op', {
      p_resource: resource,
      p_amount: Math.floor(amount),
      p_op: 'spend',
    });
    if (error || !data) return null;
    const payload = data as { ok?: boolean; wallet?: ResourceWalletRow };
    if (!payload.ok) return null;
    return payload.wallet || null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* HISTORIQUE DE SAUVEGARDES (migration 0003)                          */
/* ------------------------------------------------------------------ */

export interface SaveSnapshot {
  id: string;
  heroLevel: number | null;
  reason: string;
  createdAt: number;
  version: number;
}

interface SnapshotRow {
  id: string;
  hero_level: number | null;
  reason: string | null;
  created_at: string;
  save_json?: Partial<GameSaveState> | null;
}

/**
 * Liste les sauvegardes archivées du compte connecté (10 plus récentes).
 * Ne lit pas `save_json` : seulement les métadonnées d'affichage.
 */
export async function listSaveSnapshots(): Promise<SaveSnapshot[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data: userData } = await sb.auth.getUser();
  if (!userData.user) return [];

  const { data, error } = await sb
    .from('save_snapshots')
    .select('id, hero_level, reason, created_at')
    .order('created_at', { ascending: false })
    .limit(10);

  if (error || !data) return [];

  return (data as SnapshotRow[]).map((row) => ({
    id: row.id,
    heroLevel: row.hero_level,
    reason: row.reason || 'autosave',
    createdAt: Date.parse(row.created_at) || 0,
    version: 0,
  }));
}

/**
 * Récupère le contenu d'une sauvegarde archivée précise.
 * La RLS garantit qu'un joueur ne peut lire que les siennes.
 */
export async function loadSaveSnapshot(
  id: string
): Promise<{ save?: Partial<GameSaveState>; error?: string }> {
  const sb = getSupabaseClient();
  if (!sb) return { error: 'Serveur non configuré.' };
  const { data: userData } = await sb.auth.getUser();
  if (!userData.user) return { error: 'Aucun compte connecté.' };

  const { data, error } = await sb
    .from('save_snapshots')
    .select('save_json')
    .eq('id', id)
    .maybeSingle<SnapshotRow>();

  if (error) return { error: error.message };
  if (!data?.save_json) return { error: 'Sauvegarde introuvable.' };
  return { save: data.save_json };
}

export async function postCloudChatMessage(
  senderName: string,
  badge: string,
  channel: 'Monde' | 'Clan',
  message: string
): Promise<{ ok: boolean; error?: string }> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, error: 'Serveur non configuré.' };

  const { error } = await sb.from('chat_messages').insert({
    sender_name: senderName,
    badge,
    channel,
    message,
    highlight: false,
  });

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** Abonnement temps réel au chat du royaume (Module B). */
export function subscribeToCloudChat(
  onMessage: (message: ChatMessage) => void
): () => void {
  const sb = getSupabaseClient();
  if (!sb) return () => {};

  const channel = sb
    .channel('sgravare_tavern')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'chat_messages' },
      (payload) => {
        const row = payload.new as Record<string, unknown>;
        if (!row?.id) return;
        onMessage({
          id: row.id as string,
          sender: row.sender_name as string,
          badge: (row.badge as string) || 'Joueur',
          channel: (row.channel as 'Monde' | 'Clan' | 'Système') || 'Monde',
          text: row.message as string,
          timestamp: new Date(row.created_at as string).toLocaleTimeString('fr-FR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          highlight: Boolean(row.highlight),
        });
      }
    )
    .subscribe();

  return () => {
    void sb.removeChannel(channel);
  };
}

export async function fetchCloudChatMessages(): Promise<ChatMessage[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data } = await sb
    .from('chat_messages')
    .select('id, sender_name, badge, channel, message, highlight, created_at')
    .order('created_at', { ascending: false })
    .limit(25);

  if (!data) return [];
  return data.map((m) => ({
    id: m.id as string,
    sender: m.sender_name as string,
    badge: m.badge as string,
    channel: (m.channel as 'Monde' | 'Clan' | 'Système') || 'Monde',
    text: m.message as string,
    timestamp: new Date(m.created_at as string).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    highlight: Boolean(m.highlight),
  }));
}
