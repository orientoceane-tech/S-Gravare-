import React, { useEffect, useMemo, useState } from 'react';
import { ArenaView } from './components/ArenaView';
import { CampaignView } from './components/CampaignView';
import { CharacterCreation } from './components/CharacterCreation';
import { CitadelView } from './components/CitadelView';
import { ClanTavernView } from './components/ClanTavernView';
import { CloudAccountModal } from './components/CloudAccountModal';
import { CombatHub } from './components/CombatHub';
import { PitView } from './components/PitView';
import { WorldBossView } from './components/WorldBossView';
import { CombatResultPayload, CombatScreen } from './components/CombatScreen';
import { HeroRosterView } from './components/HeroRosterView';
import {
  CAPS,
  MAX_HERO_LEVEL,
  applyXpGain,
  checkRefine,
  isMaxHeroLevel,
  refineCapForLevel,
} from './engine/progression';
import {
  MERC_GRADE_META,
  clampCompanionStage,
  RACE_FRAGMENT_META,
  checkGradeUp,
  getMercRace,
  mercFragmentCost,
} from './data/mercenaries';
import {
  CRYSTALS,
  CRYSTALS_PER_FUSION,
  CRYSTAL_SHOP_PRICE,
  DISMANTLE_YIELD,
  MAX_AWAKENING,
  MYTHIC_EQUIPMENT_CRYSTAL_PRICE,
  crystalKey,
  crystalTierFromKey,
  fusionTarget,
  getAwakeningStep,
  type CrystalTier,
} from './data/crystals';
import { MountsView } from './components/MountsView';
import { CompanionsView } from './components/CompanionsView';
import { SanctuaryHub } from './components/SanctuaryHub';
import { ShareGameModal } from './components/ShareGameModal';
import { AdminSpace } from './components/AdminSpace';
import { TitleScreen } from './components/TitleScreen';
import { TopStatusBar } from './components/TopStatusBar';
import {
  MYTHIC_CATEGORY_LOCKED,
  MYTHIC_EQUIPMENT_CATALOG,
  MYTHIC_LOCK_MESSAGE,
  MYTHIC_MERCENARIES,
} from './data/mythicMercenaries';
import {
  CITADEL_BUILDINGS_META,
  GEM_META,
  MERCENARIES,
  RARITY_META,
  RIVAL_FORTRESSES,
  WAR_MOUNTS,
  generateEquipmentItem,
  rarityToLegacy,
} from './data/content';
import {
  LINEAGES,
  getArenaRank,
  getHeroPortrait,
  normalizeGenderId,
  normalizeLineageId,
} from './data/loreAndClasses';
import { playSfx } from './engine/soundEffects';
import {
  STORAGE_KEY,
  computeHeroStats,
  createBlankSaveState,
  initializeHeroSave,
  loadSaveFromStorage,
  parseGemKey,
  persistSaveToStorage,
  upgradeLegacySave,
  xpForNextLevel,
} from './engine/statsAndCombat';
import {
  fetchCloudChatMessages,
  getSupabaseClient,
  postCloudChatMessage,
  subscribeToCloudChat,
  syncHeroToCloud,
} from './lib/supabaseCloud';
import {
  normalizeWallet,
  type CrystalOp,
  type CrystalWallet,
} from './data/crystals';
import {
  fetchCrystalWallet,
  fetchResourceWallet,
  syncCrystalWallet,
  syncResourceWallet,
  type ResourceWalletRow,
} from './lib/supabaseCloud';
import { getMyAccess, MyAccessState, PlayerRole } from './services/adminService';
import { useCloudSave } from './hooks/useCloudSave';
import {
  ActiveCombatContext,
  ArenaRival,
  CampaignStage,
  CitadelBuildingState,
  ClassId,
  CompanionElement,
  DefenseLogEntry,
  EquipSlot,
  EquipmentItem,
  GameSaveState,
  GemColor,
  GenderId,
  HeroTraining,
  LineageId,
  NavTab,
  Rarity,
  StoryDialogueLine,
} from './types/game';

/* ------------------------------------------------------------------ */
/* A1a — RÉSULTAT TYPÉ D'UN APPEL SERVEUR DE RÉCOMPENSE                */
/*                                                                    */
/* Les RPC 0011 et 0012 ne lèvent AUCUNE exception SQL : vérifié, zéro */
/* RAISE EXCEPTION. Un refus métier est TOUJOURS un `ok:false` portant */
/* un code connu. Tout le reste est INCERTAIN — on ne bloque jamais un */
/* crédit sur une incertitude.                                        */
/*                                                                    */
/* LIMITE ASSUMÉE D'A1a — À LIRE AVANT TOUTE CONCLUSION               */
/*                                                                    */
/* A1a ne protège PAS contre la réponse perdue. Si le serveur valide   */
/* une récompense et que la réponse ne parvient pas au client, l'appel */
/* tombe en `unreachable` et le repli local crédite à nouveau.         */
/*                                                                    */
/* Résultat possible : un crédit en base ET un crédit dans la          */
/* sauvegarde. Le serveur reste idempotent (claim_ledger, clé          */
/* primaire) : il ne créditera jamais deux fois. Seule la copie locale */
/* peut doubler.                                                      */
/*                                                                    */
/* A1a RÉDUIT la surface d'abus. Il ne ferme pas cette porte. C'est la */
/* conception d'A2 — serveur seul à écrire les soldes — qui la ferme.  */
/* ------------------------------------------------------------------ */
type CallOutcome<T> =
  | { status: 'ok'; data: T }
  | { status: 'refused'; code: string }
  | { status: 'unreachable' };

type QuestRewardPayload = {
  silver: number;
  rubies: number;
  shards: number;
  crystals: Record<string, number>;
  wallet?: ResourceWalletRow;
};

type MoralRewardPayload = {
  rubies: number;
  shards: number;
  wallet?: ResourceWalletRow;
};

/**
 * Codes de refus métier émis par 0010, 0011 et 0012.
 * Vérifié dans les migrations : ce sont les seuls `error` possibles.
 * SALE_TOO_LARGE appartient à sell_items et n'est pas traité par A1a,
 * mais il figure ici pour qu'A1b ne le classe pas par erreur en panne.
 */
const BUSINESS_REFUSALS = new Set<string>([
  'ALREADY_CLAIMED', 'ALREADY_DECIDED', 'AUTH_REQUIRED', 'BAD_CHOICE',
  'BAD_MODE', 'ITEM_EQUIPPED', 'ITEM_NOT_FOUND', 'NOT_A_BOSS_STAGE',
  'NOT_RECYCLABLE', 'NO_ITEMS', 'NO_VALIDATION_RULE', 'QUEST_NOT_IN_SAVE',
  'SAVE_NOT_FOUND', 'STAGE_NOT_CLEARED', 'TOO_MANY_ITEMS', 'UNKNOWN_QUEST',
  'UNKNOWN_STAGE', 'SALE_TOO_LARGE',
]);

/** Messages affichés au joueur en cas de refus explicite. */
const REFUSAL_LABELS: Record<string, string> = {
  ALREADY_CLAIMED: 'Récompense déjà réclamée.',
  ALREADY_DECIDED: 'Ce choix a déjà été fait pour cette étape.',
  STAGE_NOT_CLEARED: 'Cette étape n’est pas encore terminée.',
  QUEST_NOT_IN_SAVE: 'Quête introuvable sur ce compte.',
  NO_VALIDATION_RULE: 'Quête non validable par le serveur.',
  UNKNOWN_QUEST: 'Quête inconnue du serveur.',
  NOT_A_BOSS_STAGE: 'Cette étape n’accorde pas d’Éclat moral.',
};

const isNumberField = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

/**
 * Contrat de `claim_quest_reward` (0011) : `silver`, `rubies` et `shards`
 * sont toujours présents et numériques. Une réponse `ok:true` qui les omet
 * n'est pas un gain de zéro : c'est une réponse tronquée.
 */
const isValidQuestPayload = (p: any): p is QuestRewardPayload =>
  p !== null &&
  typeof p === 'object' &&
  isNumberField(p.silver) &&
  isNumberField(p.rubies) &&
  isNumberField(p.shards);

/**
 * Contrat de `claim_moral_reward` (0012) : `rubies` et `shards` sont des
 * CASE, donc toujours présents, valant 0 ou le montant.
 */
const isValidMoralPayload = (p: any): p is MoralRewardPayload =>
  p !== null &&
  typeof p === 'object' &&
  isNumberField(p.rubies) &&
  isNumberField(p.shards);

/**
 * Classe une réponse RPC en trois issues.
 *
 * - `ok`          : `ok:true` ET tous les champs du contrat présents.
 * - `refused`     : `ok:false` ET code de refus connu.
 * - `unreachable` : tout le reste — erreur de transport, erreur
 *                   PostgreSQL, code inconnu, réponse tronquée, absence
 *                   de réponse. Dans ce cas le repli local s'applique :
 *                   on préfère une sur-créditation possible à une perte
 *                   certaine.
 */
function classifyRpc<T>(
  error: unknown,
  payload: unknown,
  isValidSuccess: (p: any) => p is T
): CallOutcome<T> {
  // 1. Erreur de transport, PostgreSQL ou interne : la fonction n'a pas abouti.
  if (error) return { status: 'unreachable' };

  if (!payload || typeof payload !== 'object') return { status: 'unreachable' };
  const p = payload as { ok?: unknown; error?: unknown };

  // 2. Refus explicite : uniquement si le code est connu.
  if (p.ok === false) {
    return typeof p.error === 'string' && BUSINESS_REFUSALS.has(p.error)
      ? { status: 'refused', code: p.error }
      : { status: 'unreachable' };
  }

  // 3. Succès : le contrat doit être intégralement satisfait.
  if (p.ok === true) {
    return isValidSuccess(p)
      ? { status: 'ok', data: p }
      : { status: 'unreachable' };
  }

  // `ok` ni vrai ni faux : réponse mal formée.
  return { status: 'unreachable' };
}

export function App() {
  const [state, setState] = useState<GameSaveState>(() => loadSaveFromStorage());
  const [screenMode, setScreenMode] = useState<'title' | 'create' | 'game'>('title');
  const [activeTab, setActiveTab] = useState<NavTab>('sanctuary');
  const [compactMobileMode, setCompactMobileMode] = useState<boolean>(false);
  const [showCloudModal, setShowCloudModal] = useState<boolean>(false);
  const [showShareModal, setShowShareModal] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showAdminSpace, setShowAdminSpace] = useState<boolean>(false);
  const [access, setAccess] = useState<MyAccessState | null>(null);

  const refreshAccess = React.useCallback(() => {
    getMyAccess()
      .then((next) => setAccess(next))
      .catch(() => setAccess(null));
  }, []);

  useEffect(() => {
    refreshAccess();
  }, [refreshAccess]);

  const playerRole: PlayerRole = access?.role ?? 'player';

  // Active Combat Session
  const [combatCtx, setCombatCtx] = useState<ActiveCombatContext | null>(null);
  const [combatIntroDialogue, setCombatIntroDialogue] = useState<
    StoryDialogueLine[] | undefined
  >(undefined);
  const [combatVictoryDialogue, setCombatVictoryDialogue] = useState<
    StoryDialogueLine[] | undefined
  >(undefined);
  const [lastLootDrop, setLastLootDrop] = useState<EquipmentItem | null>(null);
  const [leveledUpTo, setLeveledUpTo] = useState<number | null>(null);
  const [pendingMoralStageId, setPendingMoralStageId] = useState<string | null>(
    null
  );

  const stats = useMemo(() => computeHeroStats(state), [state]);

  const showToast = (msg: string) => {
    setToast(msg);
  };

  // Sauvegarde en ligne (Module A) : restauration de la partie du compte et
  // enregistrement automatique après chaque évolution.
  const { cloud, standing, syncNow, importSave } = useCloudSave({
    save: state,
    onApplyCloudSave: (next) => {
      setState(next);
      if (next.created && screenMode === 'title') {
        setScreenMode('game');
      }
    },
    onNotify: showToast,
  });

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Persist save automatically
  useEffect(() => {
    persistSaveToStorage(state);
  }, [state]);

  // Chat du royaume : chargement puis réception en direct (Module B)
  useEffect(() => {
    fetchCloudChatMessages().then((msgs) => {
      if (msgs.length > 0) {
        setState((prev) => ({ ...prev, chatLog: msgs }));
      }
    });

    const unsubscribe = subscribeToCloudChat((incoming) => {
      setState((prev) => {
        if (prev.chatLog.some((m) => m.id === incoming.id)) return prev;
        return { ...prev, chatLog: [incoming, ...prev.chatLog].slice(0, 40) };
      });
    });

    return unsubscribe;
  }, []);

  // Real-time Citadel production, Throne Rubies & Energy regen ticker (every 5 seconds)
  useEffect(() => {
    if (!state.created) return;
    const interval = setInterval(() => {
      setState((prev) => {
        const mineLvl = prev.citadelBuildings.find((b) => b.id === 'mine')?.level || 1;
        const wellLvl =
          prev.citadelBuildings.find((b) => b.id === 'soulwell')?.level || 1;

        const silverPer5s = (mineLvl * 90) / 12;
        const shardsPer5s = (wellLvl * 2) / 12;
        const throneRubiesPer5s = prev.isThroneKing ? 0.5 : 0;
        const nextEnergy = Math.min(prev.maxEnergy, prev.energy + 1);

        return {
          ...prev,
          energy: nextEnergy,
          citadelStoredSilver: Math.min(15000, prev.citadelStoredSilver + silverPer5s),
          citadelStoredShards: Math.min(400, prev.citadelStoredShards + shardsPer5s),
          throneStoredRubies: Math.min(
            200,
            (prev.throneStoredRubies || 0) + throneRubiesPer5s
          ),
          lastCitadelTick: Date.now(),
        };
      });
    }, 5000);
    return () => clearInterval(interval);
  }, [state.created]);

  const handleCreateHero = (
    name: string,
    lineage: LineageId,
    classId: ClassId,
    gender: GenderId,
    heroId: string
  ) => {
    const fresh = { ...initializeHeroSave(name, lineage, classId, gender), heroId };
    setState(fresh);
    setActiveTab('sanctuary');
    setScreenMode('game');
    playSfx('victory', true);
    showToast(
      `🔥 Bienvenue à S-Gravare, ${fresh.heroName} (${LINEAGES[fresh.lineage].name}) !`
    );
  };

  // Le héros, sa race et sa classe sont définitifs depuis l'Étape B.
  // Seul le nom d'affichage reste modifiable.
  const handleUpdateHeroIdentity = (
    name: string,
    _lineage: LineageId,
    _gender: GenderId,
    _classId: ClassId
  ) => {
    const nextName = name.trim();
    if (!nextName) {
      showToast('⚠️ Le nom du héros ne peut pas être vide.');
      return;
    }
    setState((prev) => ({ ...prev, heroName: nextName }));
    playSfx('forge', state.soundEnabled);
    showToast(`✨ Nom mis à jour : ${nextName}. Race, classe et héros restent verrouillés.`);
  };

  const handleToggleSound = () => {
    setState((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  };

  const handleRefillEnergy = () => {
    if (state.energy >= state.maxEnergy) {
      showToast('⚡ Votre Énergie est déjà au maximum !');
      return;
    }
    if (state.energy < 10) {
      setState((prev) => ({
        ...prev,
        energy: Math.min(prev.maxEnergy, prev.energy + 30),
      }));
      showToast('⚡ Grâce du Sanctuaire : +30 Énergie offerte gratuitement !');
      return;
    }
    if (state.rubies < 10) {
      showToast('♦️ Il faut 10 Rubis (ou être sous 10 Énergie pour un soin gratuit).');
      return;
    }
    setState((prev) => ({
      ...prev,
      rubies: prev.rubies - 10,
      energy: Math.min(prev.maxEnergy, prev.energy + 35),
    }));
    showToast('⚡ Élixir d’Obsidienne bu : +35 Énergie !');
  };

  const spendEnergy = (amount: number): boolean => {
    if (state.energy < amount) {
      showToast(
        `⚡ Énergie insuffisante (${state.energy}/${amount}). Cliquez sur l'éclair en haut pour recharger !`
      );
      return false;
    }
    setState((prev) => ({ ...prev, energy: prev.energy - amount }));
    return true;
  };

  // 1. Start Campaign Stage
  const handleStartCampaignStage = (stage: CampaignStage, nightmare: boolean) => {
    if (!spendEnergy(stage.energyCost)) return;
    const mult = nightmare ? 1.65 : 1.0;
    const rewardMult = nightmare ? 1.8 : 1.0;
    const isActBoss = stage.enemies.some((e) => e.isBoss);

    setLastLootDrop(null);
    setLeveledUpTo(null);
    setPendingMoralStageId(null);
    setCombatIntroDialogue(!nightmare ? stage.introDialogue : undefined);
    setCombatVictoryDialogue(!nightmare ? stage.victoryDialogue : undefined);

    setCombatCtx({
      mode: 'campaign',
      title: `${stage.name}${nightmare ? ' [CAUCHEMAR]' : ''}`,
      subtitle: stage.subtitle,
      stageId: stage.id,
      isActBoss,
      nightmare,
      enemies: stage.enemies.map((e) => ({
        ...e,
        hp: Math.round(e.hp * mult),
        atk: Math.round(e.atk * mult),
        def: Math.round(e.def * mult),
      })),
      rewards: {
        xp: Math.round(stage.rewards.xp * rewardMult),
        silver: Math.round(stage.rewards.silver * rewardMult),
        rubies: Math.round(stage.rewards.rubies * rewardMult),
        soulShards: Math.round(stage.rewards.soulShards * rewardMult),
        dropChance: stage.rewards.dropChance,
        guaranteedRarity: stage.rewards.guaranteedRarity,
      },
    });
  };

  // 2. Start Arena Duel
  const handleFightArenaRival = (rival: ArenaRival) => {
    if (!spendEnergy(4)) return;
    setLastLootDrop(null);
    setLeveledUpTo(null);
    setPendingMoralStageId(null);
    setCombatIntroDialogue(undefined);
    setCombatVictoryDialogue(undefined);

    setCombatCtx({
      mode: 'arena',
      title: `Duel d’Arène contre [${rival.clanTag}] ${rival.name}`,
      subtitle: `${rival.title} • Puissance ${rival.power}`,
      arenaRival: rival,
      enemies: [
        {
          id: rival.id,
          name: rival.name,
          title: `[${rival.clanTag}] ${rival.title}`,
          portrait: getHeroPortrait(rival.lineage, rival.gender),
          level: rival.level,
          hp: rival.hp,
          atk: rival.atk,
          def: rival.def,
          crit: rival.crit,
          isBoss: false,
        },
      ],
      rewards: {
        xp: 65 + rival.level * 18,
        silver: rival.silverReward,
        rubies: 6,
        soulShards: 6,
        honor: rival.honorReward,
        dropChance: 0.4,
      },
    });
  };

  // 2b. Revenge Arena Duel (1.5x Rewards)
  const handleRevengeLog = (entry: DefenseLogEntry) => {
    if (!spendEnergy(4)) return;
    setLastLootDrop(null);
    setLeveledUpTo(null);
    setPendingMoralStageId(null);
    setCombatIntroDialogue(undefined);
    setCombatVictoryDialogue(undefined);

    setCombatCtx({
      mode: 'revenge',
      title: `VENGEANCE contre [${entry.attackerClan}] ${entry.attackerName}`,
      subtitle: `Lavez l'affront • Butin x1.5 !`,
      arenaRival: {
        id: entry.id,
        defenseLogId: entry.id,
        name: entry.attackerName,
        title: 'Assaillant',
        clanTag: entry.attackerClan,
        lineage: normalizeLineageId(entry.attackerLineage),
        gender: normalizeGenderId(entry.attackerGender),
        classId: entry.attackerClass,
        level: entry.attackerLevel,
        power: entry.attackerPower,
        hp: Math.round(entry.attackerPower * 1.1),
        atk: Math.round(entry.attackerPower * 0.13),
        def: Math.round(entry.attackerPower * 0.07),
        crit: 12,
        honorReward: 65,
        silverReward: Math.round((180 + state.level * 65) * 1.5),
      },
      enemies: [
        {
          id: entry.id,
          name: entry.attackerName,
          title: `[${entry.attackerClan}] Rival`,
          portrait: getHeroPortrait(entry.attackerLineage, entry.attackerGender),
          level: entry.attackerLevel,
          hp: Math.round(entry.attackerPower * 1.1),
          atk: Math.round(entry.attackerPower * 0.13),
          def: Math.round(entry.attackerPower * 0.07),
          crit: 12,
        },
      ],
      rewards: {
        xp: 110 + state.level * 25,
        silver: Math.round((180 + state.level * 65) * 1.5),
        rubies: 12,
        soulShards: 12,
        honor: 65,
        dropChance: 0.65,
      },
    });
  };

  // 2c. Challenge Obsidian Throne ("King of the Hill")
  const handleChallengeThrone = () => {
    if (!spendEnergy(6)) return;
    const kingPower = Math.max(420, state.throneKingPower);
    setLastLootDrop(null);
    setLeveledUpTo(null);
    setPendingMoralStageId(null);
    setCombatIntroDialogue(undefined);
    setCombatVictoryDialogue(undefined);

    setCombatCtx({
      mode: 'throne',
      title: `Assaut du Trône d’Obsidienne`,
      subtitle: `Détrônez [${state.throneKingClan}] ${state.throneKingName} !`,
      enemies: [
        {
          id: 'throne_king_boss',
          name: state.throneKingName,
          title: `Roi Actuel du Trône [${state.throneKingClan}]`,
          portrait: './assets/hero-humain-m.jpg',
          level: Math.max(3, state.level + 1),
          hp: Math.round(kingPower * 1.25),
          atk: Math.round(kingPower * 0.145),
          def: Math.round(kingPower * 0.08),
          crit: 16,
          isBoss: true,
          specialMoveName: 'Décret Royal d’Obsidienne',
        },
      ],
      rewards: {
        xp: 200 + state.level * 30,
        silver: 550 + state.level * 80,
        rubies: 30,
        soulShards: 25,
        honor: 90,
        dropChance: 0.85,
        guaranteedRarity: 'purple',
      },
    });
  };

  const handleClaimThroneRubies = () => {
    const r = Math.floor(state.throneStoredRubies || 0);
    if (r <= 0) {
      showToast('👑 Le tribut royal accumule des Rubis chaque minute sur le Trône.');
      return;
    }
    setState((prev) => ({
      ...prev,
      rubies: prev.rubies + r,
      honor: prev.honor + r * 2,
      throneStoredRubies: 0,
    }));
    showToast(`👑 Tribut Royal récolté : +${r} ♦️ Rubis & +${r * 2} 🏆 Honneur !`);
  };

  // 3. Start World Boss Raid
  const handleAttackWorldBoss = () => {
    if (!spendEnergy(8)) return;
    setLastLootDrop(null);
    setLeveledUpTo(null);
    setPendingMoralStageId(null);
    setCombatIntroDialogue(undefined);
    setCombatVictoryDialogue(undefined);

    setCombatCtx({
      mode: 'worldboss',
      title: 'Raid Mondial : Empereur Malakor',
      subtitle: 'Infligez un maximum de dégâts avant de succomber !',
      enemies: [
        {
          id: 'wb_malakor',
          name: 'Empereur Malakor (Titan Mondial)',
          title: 'Souverain du Soleil Noir',
          portrait: './assets/titan-malakor.jpg',
          level: Math.max(15, state.level + 5),
          hp: Math.max(2500, state.worldBossHp),
          atk: Math.round(85 + state.level * 24),
          def: Math.round(35 + state.level * 8),
          crit: 22,
          isBoss: true,
          specialMoveName: 'Jugement de la Couronne Brisée',
        },
      ],
      rewards: {
        xp: 220 + state.level * 35,
        silver: 550 + state.level * 90,
        rubies: 20,
        soulShards: 22,
        dropChance: 0.9,
      },
    });
  };

  // 4. Start Endless Pit Floor
  const handleEnterPitFloor = () => {
    if (!spendEnergy(6)) return;
    const fl = state.pitFloor;
    const scale = Math.pow(1.2, fl - 1);

    setLastLootDrop(null);
    setLeveledUpTo(null);
    setPendingMoralStageId(null);
    setCombatIntroDialogue(undefined);
    setCombatVictoryDialogue(undefined);

    const portraits = [
      './assets/titan-gorgoroth.jpg',
      './assets/titan-seraphine.jpg',
      './assets/titan-kragmor.jpg',
    ];

    setCombatCtx({
      mode: 'pit',
      title: `La Fosse sans Fond — Étage ${fl}`,
      subtitle: fl % 5 === 0 ? 'Gardien Abyssal d’Étage !' : 'Horde des Profondeurs',
      enemies: [
        {
          id: `pit_guardian_${fl}`,
          name:
            fl % 5 === 0
              ? `Archonte Abyssal d’Étage ${fl}`
              : `Sentinelle du Gouffre #${fl}`,
          title: `Gardien de la Fosse`,
          portrait: portraits[fl % portraits.length],
          level: fl + 1,
          hp: Math.round(420 * scale),
          atk: Math.round(42 * scale),
          def: Math.round(18 * scale),
          crit: 14,
          isBoss: fl % 5 === 0,
          specialMoveName: 'Onde Abyssale',
        },
      ],
      rewards: {
        xp: 120 + fl * 40,
        silver: 180 + fl * 95,
        rubies: 8 + fl * 2,
        soulShards: 10 + fl * 4,
        dropChance: fl % 5 === 0 ? 1.0 : 0.55,
        guaranteedRarity: fl % 5 === 0 ? 'legendary' : undefined,
      },
    });
  };

  // 5. Raid Rival Citadel
  const handleRaidFortress = (fortId: string) => {
    const fort = RIVAL_FORTRESSES.find((f) => f.id === fortId);
    if (!fort) return;
    if (!spendEnergy(6)) return;

    const targetPower = Math.round(stats.power * fort.powerRatio);
    const scaledSilver = Math.round(fort.silverLoot * (1 + state.level * 0.15));

    setLastLootDrop(null);
    setLeveledUpTo(null);
    setPendingMoralStageId(null);
    setCombatIntroDialogue(undefined);
    setCombatVictoryDialogue(undefined);

    setCombatCtx({
      mode: 'raid',
      title: `Siège : ${fort.fortressName}`,
      subtitle: `Garnison du ${fort.lordName}`,
      raidTargetName: fort.fortressName,
      raidSilverLoot: scaledSilver,
      raidShardLoot: fort.shardLoot,
      enemies: [
        {
          id: `fort_lord_${fort.id}`,
          name: fort.lordName,
          title: `Seigneur de ${fort.fortressName}`,
          portrait: fort.portrait,
          level: Math.max(1, state.level),
          hp: Math.round(targetPower * 1.18),
          atk: Math.round(targetPower * 0.135),
          def: Math.round(targetPower * 0.075),
          crit: 14,
          isBoss: true,
          specialMoveName: 'Volée des Remparts',
        },
      ],
      rewards: {
        xp: 140 + state.level * 25,
        silver: scaledSilver,
        rubies: 10,
        soulShards: fort.shardLoot,
        dropChance: 0.45,
      },
    });
  };

  // Handle Battle Completion
  const handleFinishCombat = (res: CombatResultPayload) => {
    if (!combatCtx) return;

    setState((prev) => {
      const next = { ...prev };

      if (!res.victory) {
        if (combatCtx.mode === 'arena') {
          next.arenaStreak = 0;
        }
        return next;
      }

      // Bonus Runic Gem chance on victory (45%)
      if (Math.random() < 0.45) {
        const colors: GemColor[] = ['ruby', 'emerald', 'sapphire', 'amethyst'];
        const c = colors[Math.floor(Math.random() * colors.length)];
        const gKey = `${c}_1`;
        next.gemsInventory = {
          ...next.gemsInventory,
          [gKey]: (next.gemsInventory[gKey] || 0) + 1,
        };
      }

      // Generate Equipment loot drop
      if (Math.random() <= combatCtx.rewards.dropChance) {
        let forcedRarity: Rarity | undefined = combatCtx.rewards.guaranteedRarity;
        if (!forcedRarity && combatCtx.mode === 'worldboss') {
          forcedRarity = Math.random() > 0.68 ? 'legendary' : 'purple';
        }
        // Butin de combat conservé, mais qualité plafonnée selon le niveau.
        const dropped = generateEquipmentItem(
          prev.level,
          forcedRarity,
          undefined,
          prev.heroId || undefined
        );
        setLastLootDrop(dropped);
        next.inventory = [dropped, ...next.inventory];

        if (dropped.rarity === 'legendary' || dropped.rarity === 'mythic') {
          next.chatLog = [
            {
              id: `loot_${Date.now()}`,
              sender: 'Système',
              badge: '🎁 RELIQUE',
              channel: 'Système',
              text: `${prev.heroName} vient d'obtenir [${dropped.name}] (${RARITY_META[dropped.rarity].label}) !`,
              timestamp: 'À l’instant',
              highlight: true,
            },
            ...next.chatLog.slice(0, 25),
          ];
        }
      }

      // Grant currencies & XP (plafonné au niveau 50 par progression.ts)
      const progressed = applyXpGain(prev.level, prev.xp, combatCtx.rewards.xp);
      const leveled = progressed.leveledTo;
      if (leveled) {
        setLeveledUpTo(leveled);
        playSfx('levelup', prev.soundEnabled);
        next.energy = Math.max(next.energy, next.maxEnergy);
      }
      if (progressed.capped && prev.level < MAX_HERO_LEVEL) {
        showToast(`👑 Niveau ${MAX_HERO_LEVEL} atteint — plafond actuel du royaume !`);
      }

      next.level = progressed.level;
      next.xp = progressed.xp;
      next.silver += combatCtx.rewards.silver;
      next.rubies += combatCtx.rewards.rubies;
      next.soulShards += combatCtx.rewards.soulShards;

      if (combatCtx.mode === 'campaign' && combatCtx.stageId) {
        if (!next.clearedStages.includes(combatCtx.stageId)) {
          next.clearedStages = [...next.clearedStages, combatCtx.stageId];
        }
        if (
          combatCtx.isActBoss &&
          !(next.decidedBossShards || []).includes(combatCtx.stageId)
        ) {
          setPendingMoralStageId(combatCtx.stageId);
        }
        if (
          combatCtx.nightmare &&
          !next.nightmareClearedStages.includes(combatCtx.stageId)
        ) {
          next.nightmareClearedStages = [
            ...next.nightmareClearedStages,
            combatCtx.stageId,
          ];
        }
        next.quests = next.quests.map((q) =>
          q.category === 'campaign' ? { ...q, current: q.current + 1 } : q
        );
      } else if (combatCtx.mode === 'arena') {
        next.honor += combatCtx.rewards.honor || 30;
        next.arenaWins += 1;
        next.arenaStreak += 1;
        // Occasional simulated rival counter-attack in defense log
        if (Math.random() < 0.35 && combatCtx.arenaRival) {
          next.defenseLogs = [
            {
              id: `def_${Date.now()}`,
              attackerName: combatCtx.arenaRival.name,
              attackerClan: combatCtx.arenaRival.clanTag,
              attackerLineage: combatCtx.arenaRival.lineage,
              attackerGender: combatCtx.arenaRival.gender || 'homme',
              attackerClass: combatCtx.arenaRival.classId,
              attackerLevel: combatCtx.arenaRival.level,
              attackerPower: Math.round(combatCtx.arenaRival.power * 1.05),
              wonDefense: false,
              revenged: false,
              timestamp: 'À l’instant',
            },
            ...(next.defenseLogs || []).slice(0, 8),
          ];
        }
        next.quests = next.quests.map((q) =>
          q.category === 'arena' ? { ...q, current: q.current + 1 } : q
        );
      } else if (combatCtx.mode === 'revenge') {
        next.honor += combatCtx.rewards.honor || 60;
        next.arenaWins += 1;
        if (combatCtx.arenaRival?.defenseLogId) {
          next.defenseLogs = (next.defenseLogs || []).map((d) =>
            d.id === combatCtx.arenaRival?.defenseLogId ? { ...d, revenged: true } : d
          );
        }
      } else if (combatCtx.mode === 'throne') {
        next.isThroneKing = true;
        next.throneStoredRubies = 6;
        next.honor += combatCtx.rewards.honor || 90;
        next.chatLog = [
          {
            id: `throne_${Date.now()}`,
            sender: 'Système',
            badge: '👑 TRÔNE',
            channel: 'Système',
            text: `${prev.heroName} [${prev.clanTag}] a renversé le Roi et s'empare du Trône d'Obsidienne !`,
            timestamp: 'À l’instant',
            highlight: true,
          },
          ...next.chatLog.slice(0, 25),
        ];
      } else if (combatCtx.mode === 'worldboss') {
        const remaining = next.worldBossHp - res.totalDamageDealt;
        next.worldBossTotalDmgDealt += res.totalDamageDealt;
        next.worldBossAttacksToday += 1;
        if (remaining <= 0) {
          const nextMax = Math.round(next.worldBossMaxHp * 1.5);
          next.worldBossMaxHp = nextMax;
          next.worldBossHp = nextMax;
          next.rubies += 80;
        } else {
          next.worldBossHp = remaining;
        }
        next.quests = next.quests.map((q) =>
          q.category === 'boss' ? { ...q, current: q.current + 1 } : q
        );
      } else if (combatCtx.mode === 'pit') {
        next.pitFloor += 1;
      } else if (combatCtx.mode === 'raid') {
        next.raidsWon += 1;
      }

      // Opportunistic silent cloud sync if logged in
      syncHeroToCloud(next, computeHeroStats(next)).catch(() => {});

      return next;
    });
  };

  /**
   * Choix moral au serveur (LOT L4).
   *
   * Le client n'envoie que l'étape et le choix. Le serveur vérifie que
   * l'étape est un boss d'acte réellement terminé et refuse un second choix.
   * Renvoie `null` en cas d'échec, pour retomber sur le calcul local.
   */
  const callMoralReward = async (
    stageId: string,
    choice: 'purity' | 'corruption'
  ): Promise<CallOutcome<MoralRewardPayload>> => {
    const sb = getSupabaseClient();
    if (!sb) return { status: 'unreachable' };
    try {
      const { data: userData } = await sb.auth.getUser();
      if (!userData.user) return { status: 'unreachable' };
      const { data, error } = await sb.rpc('claim_moral_reward', {
        p_stage_id: stageId,
        p_choice: choice,
      });
      const outcome = classifyRpc<MoralRewardPayload>(
        error,
        data,
        isValidMoralPayload
      );
      if (outcome.status !== 'ok') return outcome;
      const r = outcome.data;
      return {
        status: 'ok',
        data: { rubies: r.rubies, shards: r.shards, wallet: r.wallet },
      };
    } catch {
      return { status: 'unreachable' };
    }
  };

  const handleChooseMoralAlignment = (
    stageId: string,
    choice: 'purity' | 'corruption'
  ) => {
    void (async () => {
      // LOT L4 : le serveur choisit le montant, vérifie que l'étape est un
      // boss d'acte réellement terminé, et refuse un second choix.
      const outcome = await callMoralReward(stageId, choice);

      // A1a — refus explicite : aucun crédit, aucun point d'alignement.
      // Aucune exclusion ici : le choix moral n'a pas de composante
      // quotidienne, donc aucun risque de faux positif lié au fuseau.
      if (outcome.status === 'refused') {
        showToast(`⚠️ ${REFUSAL_LABELS[outcome.code] ?? 'Choix refusé.'}`);
        setPendingMoralStageId(null);
        return;
      }

      const server = outcome.status === 'ok' ? outcome.data : null;
      if (server) applyResourceWallet(server.wallet || null);

      const rubiesGain = server ? server.rubies : choice === 'purity' ? 25 : 0;
      const shardsGain = server ? server.shards : choice === 'corruption' ? 20 : 0;

      setState((prev) => ({
        ...prev,
        purityPoints: prev.purityPoints + (choice === 'purity' ? 1 : 0),
        corruptionPoints:
          prev.corruptionPoints + (choice === 'corruption' ? 1 : 0),
        rubies: prev.rubies + rubiesGain,
        soulShards: prev.soulShards + shardsGain,
        decidedBossShards: [...(prev.decidedBossShards || []), stageId],
      }));
      setPendingMoralStageId(null);
      playSfx('levelup', state.soundEnabled);
      showToast(
        choice === 'purity'
          ? '☀️ Éclat Purifié : +4% PV/Armure définitifs & +25 Rubis !'
          : '🌑 Éclat Dévoré : +5% Force/+1.5% Crit définitifs & +20 Éclats !'
      );
    })();
  };

  // Equipment, Gems & Forge Handlers
  const handleEquipItem = (item: EquipmentItem) => {
    playSfx('click', state.soundEnabled);
    setState((prev) => {
      const currentlyEquipped = prev.equipped[item.slot];
      const nextBag = prev.inventory.filter((i) => i.id !== item.id);
      if (currentlyEquipped) {
        nextBag.push(currentlyEquipped);
      }
      return {
        ...prev,
        equipped: {
          ...prev.equipped,
          [item.slot]: item,
        },
        inventory: nextBag,
      };
    });
    showToast(`⚔️ [${item.name}] équipé !`);
  };

  /* ------------------------------------------------------------------ */
  /* ÉVEIL — cristaux                                                    */
  /* ------------------------------------------------------------------ */

  /** Démantèle un équipement non équipé en cristaux de sa catégorie. */
  const handleDismantleItem = (itemId: string) => {
    const target = state.inventory.find((i) => i.id === itemId);
    if (!target) return;
    // Le démantèlement raisonne sur l'ancienne échelle de rareté, que la base
    // connaît : c'est elle qui décide du rendement, pas le client.
    const legacy = rarityToLegacy(target.rarity);
    const yieldDef = DISMANTLE_YIELD[legacy];
    const key = crystalKey(yieldDef.tier);
    void callCrystalRpc('dismantle', undefined, undefined, legacy).then(applyWallet);
    setState((prev) => ({
      ...prev,
      inventory: prev.inventory.filter((i) => i.id !== itemId),
      crystalInventory: {
        ...prev.crystalInventory,
        [key]: (prev.crystalInventory[key] || 0) + yieldDef.amount,
      },
    }));
    playSfx('forge', state.soundEnabled);
    showToast(
      `💠 ${target.name} démantelé : +${yieldDef.amount} ${CRYSTALS[yieldDef.tier].name}.`
    );
  };

  /** Fusionne 5 cristaux d'une catégorie en 1 cristal de la catégorie supérieure. */
  const handleFuseCrystals = (tier: CrystalTier) => {
    const target = fusionTarget(tier);
    if (!target) {
      showToast('🛑 La catégorie mythique ne peut pas être fusionnée.');
      return;
    }
    const key = crystalKey(tier);
    const owned = state.crystalInventory[key] || 0;
    if (owned < CRYSTALS_PER_FUSION) {
      showToast(
        `💠 Il faut ${CRYSTALS_PER_FUSION} ${CRYSTALS[tier].name} (vous en avez ${owned}).`
      );
      return;
    }
    const targetKey = crystalKey(target);
    void callCrystalRpc('fuse', tier).then(applyWallet);
    setState((prev) => ({
      ...prev,
      crystalInventory: {
        ...prev.crystalInventory,
        [key]: (prev.crystalInventory[key] || 0) - CRYSTALS_PER_FUSION,
        [targetKey]: (prev.crystalInventory[targetKey] || 0) + 1,
      },
    }));
    playSfx('levelup', state.soundEnabled);
    showToast(`✨ Fusion réussie : ${CRYSTALS[target].name} obtenu !`);
  };

  /** Achète un cristal en argent (catégories 1 à 3 uniquement). */
  /* ------------------------------------------------------------------ */
  /* PHASE 2 — CRISTAUX ET GEMMES, AUTORITÉ SERVEUR                      */
  /* ------------------------------------------------------------------ */

  /**
   * Applique une opération de cristaux au serveur avant de toucher au jeu.
   *
   * Tant que la migration 0003 n'est pas déployée, la fonction n'existe pas
   * côté base : on renvoie `null`, et le jeu garde son comportement local
   * d'origine. Une fois la migration active, la base fait foi : un client qui
   * tente de distribuer des cristaux sans fonds est refusé.
   */
  const callCrystalRpc = async (
    op: CrystalOp,
    tier?: CrystalTier,
    amount?: number,
    extra?: string
  ): Promise<CrystalWallet | null> => {
    const sb = getSupabaseClient();
    if (!sb) return null;
    try {
      const { data: userData } = await sb.auth.getUser();
      if (!userData.user) return null;

      const { data, error } = await sb.rpc('apply_crystal_op', {
        p_op: op,
        p_tier: tier ?? null,
        p_amount: amount ?? null,
        p_extra: extra ?? null,
      });
      if (error) return null;
      const payload = data as { ok?: boolean; wallet?: CrystalWallet } | null;
      if (!payload?.ok || !payload.wallet) return null;
      return payload.wallet;
    } catch {
      return null;
    }
  };

  /** Fusionne un portefeuille local avec le portefeuille autoritaire du serveur. */
  const applyWallet = (wallet: CrystalWallet | null) => {
    if (!wallet) return;
    setState((prev) => ({
      ...prev,
      crystalInventory: normalizeWallet(wallet, prev.crystalInventory),
    }));
  };

  /**
   * Première synchronisation du portefeuille.
   *
   * Le serveur n'a de valeur que s'il a déjà été alimenté. Un joueur existant
   * possède des cristaux dans sa sauvegarde, pas en base : on lui envoie une
   * seule fois son stock, puis la base devient la référence.
   */
  useEffect(() => {
    if (!state.created) return;
    let done = false;
    void (async () => {
      if (done) return;
      done = true;
      const server = await fetchCrystalWallet();
      if (!server) return; // migration absente ou compte hors ligne : aucun effet
      const serverTotal = Object.values(server).reduce((a, b) => a + b, 0);
      const localTotal = Object.values(state.crystalInventory || {}).reduce((a, b) => a + b, 0);

      if (serverTotal === 0 && localTotal > 0) {
        // Reprise de l'existant : on transfère le stock local une seule fois.
        const synced = await syncCrystalWallet(state.crystalInventory);
        applyWallet(synced);
        return;
      }
      // Le serveur fait foi.
      setState((prev) => ({
        ...prev,
        crystalInventory: normalizeWallet(server, prev.crystalInventory),
      }));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.created]);

  /**
   * Applique le portefeuille de ressources du serveur SANS JAMAIS APPAUVRIR.
   *
   * POURQUOI C'EST UN MAXIMUM ET NON UN REMPLACEMENT
   * Les gains d'une partie (combat, quête, récompense) sont encore ajoutés au
   * solde local, et seuls les cristaux passent intégralement par le serveur.
   * Remplacer le solde local par la valeur du serveur effacerait donc tout
   * l'argent gagné depuis la dernière synchronisation : le joueur rechargerait
   * sa page et verrait sa bourse revenir en arrière.
   *
   * On ne retient donc que la valeur la PLUS HAUTE. Conséquence assumée : un
   * solde local gonflé artificiellement reste visible tant que les gains ne
   * passent pas tous par `grant_combat_rewards`. C'est le compromis retenu
   * ici, car perdre la progression réelle est bien plus grave que tolérer un
   * solde gonflé — et ce second point se règle en branchant les récompenses
   * de combat sur la base, pas en écrasant les soldes des joueurs.
   */
  const applyResourceWallet = (wallet: ResourceWalletRow | null) => {
    if (!wallet) return;
    setState((prev) => {
      const next = { ...prev };
      const raise = (key: 'silver' | 'rubies' | 'soulShards' | 'honor') => {
        const server = wallet[key];
        if (typeof server !== 'number') return; // absent : on ne touche à rien
        if (server > prev[key]) next[key] = server; // on ne baisse jamais
      };
      raise('silver');
      raise('rubies');
      raise('soulShards');
      raise('honor');
      return next;
    });
  };

  /**
   * Première synchronisation des ressources (migration 0006).
   *
   * Même principe que les cristaux : un joueur existant possède son argent dans
   * sa sauvegarde, pas en base. On envoie son stock une seule fois, puis la
   * base devient la référence et le client ne peut plus s'auto-créditer.
   */
  useEffect(() => {
    if (!state.created) return;
    let done = false;
    void (async () => {
      if (done) return;
      done = true;
      const server = await fetchResourceWallet();
      if (!server) return; // migration absente ou hors ligne : aucun effet
      const serverTotal =
        (server.silver || 0) +
        (server.rubies || 0) +
        (server.soulShards || 0) +
        (server.honor || 0);
      const localTotal =
        state.silver + state.rubies + state.soulShards + state.honor;

      if (serverTotal === 0 && localTotal > 0) {
        const synced = await syncResourceWallet({
          silver: state.silver,
          rubies: state.rubies,
          soulShards: state.soulShards,
          honor: state.honor,
        });
        applyResourceWallet(synced);
        return;
      }
      applyResourceWallet(server);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.created]);

  const handleBuyCrystal = (tier: CrystalTier) => {
    const price = CRYSTAL_SHOP_PRICE[tier];
    if (!price) {
      showToast('🔒 Seules les catégories basses sont vendues en boutique.');
      return;
    }
    if (state.silver < price) {
      showToast(`🪙 Il manque de l'argent (${price} requis).`);
      return;
    }
    const key = crystalKey(tier);
    // Le serveur applique l'opération ; le local ne sert que de repli.
    void callCrystalRpc('buy', tier).then(applyWallet);
    setState((prev) => ({
      ...prev,
      silver: prev.silver - price,
      crystalInventory: {
        ...prev.crystalInventory,
        [key]: (prev.crystalInventory[key] || 0) + 1,
      },
    }));
    showToast(`💠 ${CRYSTALS[tier].name} acheté.`);
  };

  /** Éveille une relique du héros. */
  const handleAwakenItem = (slot: EquipSlot) => {
    const item = state.equipped[slot];
    if (!item) {
      showToast('Aucune relique équipée sur cet emplacement.');
      return;
    }
    const level = item.awakening || 0;
    if (level >= MAX_AWAKENING) {
      showToast(`🛑 ${item.name} est déjà au maximum d'Éveil.`);
      return;
    }
    const step = getAwakeningStep(level);
    if (!step) return;
    const key = crystalKey(step.crystalTier);
    const owned = state.crystalInventory[key] || 0;
    if (owned < step.amount) {
      showToast(
        `💠 ${step.amount} ${CRYSTALS[step.crystalTier].name} requis (vous en avez ${owned}).`
      );
      return;
    }
    if (state.silver < step.silverCost) {
      showToast(`🪙 ${step.silverCost} Argent requis pour cet Éveil.`);
      return;
    }

    playSfx('levelup', state.soundEnabled);
    void callCrystalRpc('consume', step.crystalTier, step.amount).then(applyWallet);
    setState((prev) => {
      const prevItem = prev.equipped[slot];
      if (!prevItem) return prev;
      return {
        ...prev,
        silver: prev.silver - step.silverCost,
        crystalInventory: {
          ...prev.crystalInventory,
          [key]: (prev.crystalInventory[key] || 0) - step.amount,
        },
        equipped: {
          ...prev.equipped,
          [slot]: { ...prevItem, awakening: (prevItem.awakening || 0) + 1 },
        },
      };
    });
    showToast(`✨ Éveil réussi ! ${item.name} atteint l'Éveil ${level + 1}.`);
  };

  /**
   * Vente au serveur (LOT L1).
   *
   * Renvoie le résultat serveur si l'appel a réussi, `null` sinon — auquel
   * cas l'appelant retombe sur le calcul local d'origine. Ce repli est
   * volontaire : aucune vente ne doit être bloquée si le serveur est
   * injoignable, conformément à la règle « ne désactiver aucune
   * fonctionnalité avant que son remplacement soit opérationnel ».
   *
   * Le serveur ne reçoit QUE la liste des identifiants et le mode. Il relit
   * lui-même la rareté, le prix et le nombre d'Éclats : aucun montant ne
   * vient du client.
   */
  const callSellItems = async (
    ids: string[],
    mode: 'single' | 'bulk'
  ): Promise<{ silver: number; shards: number; wallet?: ResourceWalletRow } | null> => {
    const sb = getSupabaseClient();
    if (!sb || ids.length === 0) return null;
    try {
      const { data: userData } = await sb.auth.getUser();
      if (!userData.user) return null;
      const { data, error } = await sb.rpc('sell_items', {
        p_items: ids,
        p_mode: mode,
      });
      if (error) return null;
      const payload = data as {
        ok?: boolean;
        silver?: number;
        shards?: number;
        wallet?: ResourceWalletRow;
      } | null;
      if (!payload?.ok) return null;
      return {
        silver: Number(payload.silver) || 0,
        shards: Number(payload.shards) || 0,
        wallet: payload.wallet,
      };
    } catch {
      return null;
    }
  };

  const handleSellItem = (itemId: string) => {
    const target = state.inventory.find((i) => i.id === itemId);
    if (!target) return;
    void (async () => {
      const server = await callSellItems([itemId], 'single');
      if (server) {
        applyResourceWallet(server.wallet || null);
        setState((prev) => ({
          ...prev,
          inventory: prev.inventory.filter((i) => i.id !== itemId),
        }));
        showToast(`🪙 Vendu pour +${server.silver} Argent.`);
        return;
      }
      // Repli local : comportement identique à avant le raccordement.
      setState((prev) => ({
        ...prev,
        silver: prev.silver + target.sellValue,
        inventory: prev.inventory.filter((i) => i.id !== itemId),
      }));
      showToast(`🪙 Vendu pour +${target.sellValue} Argent.`);
    })();
  };

  const handleSellAllCommonRare = () => {
    const sellable = state.inventory.filter(
      (i) => i.rarity === 'white' || i.rarity === 'green'
    );
    if (sellable.length === 0) return;
    const totalSilver = sellable.reduce((s, i) => s + i.sellValue, 0);
    const totalShards = sellable.length * 2;
    const ids = sellable.map((i) => i.id);
    void (async () => {
      const server = await callSellItems(ids, 'bulk');
      if (server) {
        applyResourceWallet(server.wallet || null);
        setState((prev) => ({
          ...prev,
          inventory: prev.inventory.filter(
            (i) => i.rarity !== 'white' && i.rarity !== 'green'
          ),
        }));
        showToast(
          `♻️ ${ids.length} objets recyclés : +${server.silver} 🪙 & +${server.shards} 🔮 !`
        );
        return;
      }
      // Repli local : comportement identique à avant le raccordement.
      setState((prev) => ({
        ...prev,
        silver: prev.silver + totalSilver,
        soulShards: prev.soulShards + totalShards,
        inventory: prev.inventory.filter(
          (i) => i.rarity !== 'white' && i.rarity !== 'green'
        ),
      }));
      showToast(
        `♻️ ${sellable.length} objets recyclés : +${totalSilver} 🪙 & +${totalShards} 🔮 !`
      );
    })();
  };

  const handleBuyGemPouch = () => {
    if (state.silver < 280) return;
    const colors: GemColor[] = ['ruby', 'emerald', 'sapphire', 'amethyst'];
    const c = colors[Math.floor(Math.random() * colors.length)];
    const tier = Math.random() > 0.85 ? 2 : 1;
    const gKey = `${c}_${tier}`;
    playSfx('forge', state.soundEnabled);
    setState((prev) => ({
      ...prev,
      silver: prev.silver - 280,
      gemsInventory: {
        ...prev.gemsInventory,
        [gKey]: (prev.gemsInventory[gKey] || 0) + 1,
      },
    }));
    showToast(`💎 Obtenu : ${GEM_META[c].icon} ${GEM_META[c].name} Rang ${tier} !`);
  };

  const handleSocketGem = (slot: EquipSlot, gemKey: string) => {
    const available = state.gemsInventory[gemKey] || 0;
    if (available <= 0) return;
    playSfx('forge', state.soundEnabled);
    setState((prev) => {
      const prevGem = prev.socketedGems?.[slot];
      const nextGems = {
        ...prev.gemsInventory,
        [gemKey]: (prev.gemsInventory[gemKey] || 1) - 1,
      };
      if (prevGem) {
        nextGems[prevGem] = (nextGems[prevGem] || 0) + 1;
      }
      return {
        ...prev,
        gemsInventory: nextGems,
        socketedGems: {
          ...prev.socketedGems,
          [slot]: gemKey,
        },
      };
    });
    showToast('💎 Gemme runique sertie avec succès !');
  };

  const handleFuseGems = (gemKey: string) => {
    const parsed = parseGemKey(gemKey);
    if (!parsed || parsed.tier >= 5) return;
    const count = state.gemsInventory[gemKey] || 0;
    if (count < 3) return;
    const nextKey = `${parsed.color}_${parsed.tier + 1}`;
    playSfx('levelup', state.soundEnabled);
    setState((prev) => ({
      ...prev,
      gemsInventory: {
        ...prev.gemsInventory,
        [gemKey]: prev.gemsInventory[gemKey] - 3,
        [nextKey]: (prev.gemsInventory[nextKey] || 0) + 1,
      },
    }));
    showToast(
      `✨ Fusion réussie : ${GEM_META[parsed.color].name} s'élève au Rang ${
        parsed.tier + 1
      } !`
    );
  };

  const handleTrainStat = (statKey: keyof HeroTraining) => {
    const currentLvl = state.training[statKey];
    if (currentLvl >= CAPS.training) {
      showToast(`🛑 Entraînement au maximum (${CAPS.training} niveaux).`);
      return;
    }
    const cost = Math.round(90 * Math.pow(1.12, currentLvl));
    if (state.silver < cost) return;
    playSfx('click', state.soundEnabled);
    setState((prev) => ({
      ...prev,
      silver: prev.silver - cost,
      training: {
        ...prev.training,
        [statKey]: prev.training[statKey] + 1,
      },
    }));
    showToast('💪 Entraînement accompli ! Vos statistiques augmentent.');
  };

  /**
   * Raffinage d'une relique — règle validée par le créateur.
   *
   *  • AUCUN taux d'échec : le raffinage réussit toujours.
   *  • Coût en argent, jamais en cristaux.
   *  • Plafond lié au niveau du héros (voir refineCapForLevel).
   *
   * C'est ce qui le distingue de l'Éveil : les deux réussissent toujours,
   * mais le raffinage donne des statistiques brutes tandis que l'Éveil
   * débloque des classes de relique.
   */
  const handleRefineSlot = (slot: EquipSlot): { ok: boolean; msg: string } => {
    const item = state.equipped[slot];
    if (!item) {
      return { ok: false, msg: 'Aucune relique équipée sur cet emplacement.' };
    }

    const check = checkRefine(item.refineLevel, state.level, state.silver);

    if (!check.allowed) {
      if (check.reason === 'already-max') {
        return { ok: false, msg: `Raffinage maximum atteint (+${CAPS.refine}).` };
      }
      if (check.reason === 'level-cap') {
        return {
          ok: false,
          msg: `Raffinage limité à +${check.cap} à votre niveau ${state.level}. Progressez pour aller plus loin.`,
        };
      }
      return { ok: false, msg: 'Argent insuffisant.' };
    }

    playSfx('forge', state.soundEnabled);
    setState((prev) => {
      const current = prev.equipped[slot];
      if (!current) return prev;
      return {
        ...prev,
        silver: prev.silver - check.cost,
        equipped: {
          ...prev.equipped,
          [slot]: { ...current, refineLevel: current.refineLevel + 1 },
        },
        quests: prev.quests.map((q) =>
          q.category === 'forge' ? { ...q, current: q.current + 1 } : q
        ),
      };
    });

    return {
      ok: true,
      msg: `🔥 [${item.name}] raffinée au rang +${item.refineLevel + 1} !`,
    };
  };

  // Mercenary Handlers
  // ------------------------------------------------------------------
  // CATÉGORIE MYTHIQUE (indépendante des races Humain / Démon / Triad)
  // ------------------------------------------------------------------
  const handleRecruitMythicMerc = (mercId: string) => {
    if (MYTHIC_CATEGORY_LOCKED) {
      showToast(`🔒 ${MYTHIC_LOCK_MESSAGE}`);
      return;
    }
    const def = MYTHIC_MERCENARIES.find((m) => m.id === mercId);
    if (!def || def.statut !== 'valide') return;
    if ((state.mythicMercenaries || []).some((m) => m.id === mercId)) return;
    if (state.rubies < 200) {
      showToast('💎 200 diamants requis pour sceller un pacte mythique.');
      return;
    }
    playSfx('levelup', state.soundEnabled);
    setState((prev) => {
      const list = prev.mythicMercenaries || [];
      return {
        ...prev,
        rubies: prev.rubies - 200,
        mythicMercenaries: [...list, { id: mercId, level: 1, stars: 5, deployed: false }],
        mythicEquipment: {
          ...(prev.mythicEquipment || {}),
          [mercId]: MYTHIC_EQUIPMENT_CATALOG.map((item) => ({
            slot: item.slot,
            level: 0,
            acquired: false,
          })),
        },
      };
    });
    showToast(`✨ Pacte mythique scellé : ${def.name} rejoint votre garde !`);
  };

  const handleToggleDeployMythicMerc = (mercId: string) => {
    if (MYTHIC_CATEGORY_LOCKED) {
      showToast(`🔒 ${MYTHIC_LOCK_MESSAGE}`);
      return;
    }
    setState((prev) => {
      if (!(prev.mythicMercenaries || []).some((m) => m.id === mercId)) return prev;
      return {
        ...prev,
        mythicMercenaries: (prev.mythicMercenaries || []).map((m) =>
          m.id === mercId ? { ...m, deployed: !m.deployed } : m
        ),
      };
    });
  };

  const handleLevelUpMythicMerc = (mercId: string) => {
    if (MYTHIC_CATEGORY_LOCKED) {
      showToast(`🔒 ${MYTHIC_LOCK_MESSAGE}`);
      return;
    }
    const target = (state.mythicMercenaries || []).find((m) => m.id === mercId);
    if (!target) return;
    if (target.level >= CAPS.mercenaryLevel) {
      showToast(`🛑 Mercenaire au niveau maximum (${CAPS.mercenaryLevel}).`);
      return;
    }
    const cost = Math.round(400 * Math.pow(1.32, target.level - 1));
    if (state.silver < cost) return;
    setState((prev) => ({
      ...prev,
      silver: prev.silver - cost,
      mythicMercenaries: (prev.mythicMercenaries || []).map((m) =>
        m.id === mercId ? { ...m, level: m.level + 1 } : m
      ),
    }));
  };

  /**
   * Débite `amount` cristaux en consommant d'abord les catégories les plus
   * basses. Renvoie le nouvel inventaire (inchangé si insuffisant).
   */
  const spendCrystals = (wallet: Record<string, number>, amount: number) => {
    let remaining = amount;
    const next: Record<string, number> = { ...wallet };
    for (const tier of [1, 2, 3, 4, 5, 6] as CrystalTier[]) {
      if (remaining <= 0) break;
      const key = crystalKey(tier);
      const have = next[key] || 0;
      const take = Math.min(have, remaining);
      next[key] = have - take;
      remaining -= take;
    }
    return next;
  };

  const handleBuyMythicEquipment = (mercId: string, slot: string) => {
    if (MYTHIC_CATEGORY_LOCKED) {
      showToast(`🔒 ${MYTHIC_LOCK_MESSAGE}`);
      return;
    }
    const equipDef = MYTHIC_EQUIPMENT_CATALOG.find((e) => e.slot === slot);
    if (!equipDef) return;
    // Prix fixé par le créateur : 200 cristaux (et non plus des diamants).
    const crystalTotal = Object.values(state.crystalInventory || {}).reduce(
      (sum, n) => sum + n,
      0
    );
    if (crystalTotal < MYTHIC_EQUIPMENT_CRYSTAL_PRICE) {
      showToast(
        `💠 ${MYTHIC_EQUIPMENT_CRYSTAL_PRICE} cristaux requis pour ${equipDef.name} (vous en avez ${crystalTotal}).`
      );
      return;
    }
    playSfx('levelup', state.soundEnabled);
    setState((prev) => {
      const owned = prev.mythicEquipment?.[mercId] || [];
      const already = owned.find((e) => e.slot === equipDef.slot);
      if (already?.acquired) return prev;
      const nextList = already
        ? owned.map((e) => (e.slot === equipDef.slot ? { ...e, acquired: true, level: 1 } : e))
        : [...owned, { slot: equipDef.slot, level: 1, acquired: true }];
      // Débit des cristaux en commençant par les catégories les plus basses.
      const wallet = spendCrystals(prev.crystalInventory, MYTHIC_EQUIPMENT_CRYSTAL_PRICE);
      return {
        ...prev,
        crystalInventory: wallet,
        mythicEquipment: { ...(prev.mythicEquipment || {}), [mercId]: nextList },
      };
    });
    showToast(
      `⚒️ ${equipDef.name} acquis pour ${MYTHIC_EQUIPMENT_CRYSTAL_PRICE} cristaux — lié à ce mercenaire.`
    );
  };

  /** Éveil de l'équipement d'un mercenaire (propre à ce mercenaire). */
  const handleAwakenMythicEquipment = (mercId: string, slot: string) => {
    if (MYTHIC_CATEGORY_LOCKED) {
      showToast(`🔒 ${MYTHIC_LOCK_MESSAGE}`);
      return;
    }
    const owned = (state.mythicEquipment?.[mercId] || []).find(
      (e) => e.slot === slot && e.acquired
    );
    if (!owned) {
      showToast('Cet équipement mythique doit d’abord être acquis.');
      return;
    }
    const level = owned.awakening || 0;
    if (level >= MAX_AWAKENING) {
      showToast('🛑 Équipement mythique déjà au maximum d’Éveil.');
      return;
    }
    const step = getAwakeningStep(level);
    if (!step) return;
    const key = crystalKey(step.crystalTier);
    const have = state.crystalInventory[key] || 0;
    if (have < step.amount) {
      showToast(
        `💠 ${step.amount} ${CRYSTALS[step.crystalTier].name} requis (vous en avez ${have}).`
      );
      return;
    }
    if (state.silver < step.silverCost) {
      showToast(`🪙 ${step.silverCost} Argent requis.`);
      return;
    }

    playSfx('levelup', state.soundEnabled);
    setState((prev) => {
      const list = prev.mythicEquipment?.[mercId] || [];
      return {
        ...prev,
        silver: prev.silver - step.silverCost,
        crystalInventory: {
          ...prev.crystalInventory,
          [key]: (prev.crystalInventory[key] || 0) - step.amount,
        },
        mythicEquipment: {
          ...(prev.mythicEquipment || {}),
          [mercId]: list.map((e) =>
            e.slot === slot ? { ...e, awakening: (e.awakening || 0) + 1 } : e
          ),
        },
      };
    });
    showToast(`✨ Éveil mythique : palier ${level + 1} atteint.`);
  };

  const handleUpgradeMythicEquipment = (mercId: string, slot: string) => {
    if (MYTHIC_CATEGORY_LOCKED) {
      showToast(`🔒 ${MYTHIC_LOCK_MESSAGE}`);
      return;
    }
    const equipDef = MYTHIC_EQUIPMENT_CATALOG.find((e) => e.slot === slot);
    if (!equipDef) return;
    const owned = (state.mythicEquipment?.[mercId] || []).find((e) => e.slot === slot);
    if (!owned?.acquired) return;
    const cost = 150 * owned.level;
    if (state.rubies < cost) {
      showToast(`💎 ${cost} diamants requis pour améliorer ${equipDef.name}.`);
      return;
    }
    playSfx('levelup', state.soundEnabled);
    setState((prev) => ({
      ...prev,
      rubies: prev.rubies - cost,
      mythicEquipment: {
        ...(prev.mythicEquipment || {}),
        [mercId]: (prev.mythicEquipment?.[mercId] || []).map((e) =>
          e.slot === slot ? { ...e, level: e.level + 1 } : e
        ),
      },
    }));
  };

  /**
   * Recrutement d'un mercenaire par FRAGMENTS DE RACE.
   *
   * Règle validée : le recrutement se paie avec les fragments de la race du
   * mercenaire (Humain / Démon / Triad). On n'invente aucun solde : tant que
   * les fragments ne sont pas distribués par les quêtes, le coût déjà validé
   * en Éclats d'Âme reste accepté en repli, pour ne bloquer personne. Le
   * mercenaire démarre au grade S, comme avant.
   */
  const handleRecruitMerc = (mercId: string) => {
    const def = MERCENARIES.find((m) => m.id === mercId);
    if (!def) return;
    const race = getMercRace(mercId);
    const fragmentCost = mercFragmentCost(def.recruitShardCost);
    const fragments = state.mercFragments?.[race] || 0;
    const paysWithFragments = fragments >= fragmentCost;
    const paysWithShards = state.soulShards >= def.recruitShardCost;

    if (!paysWithFragments && !paysWithShards) {
      showToast(
        `🔒 ${fragmentCost} ${RACE_FRAGMENT_META[race].label} requis (vous en avez ${fragments}).`
      );
      return;
    }

    playSfx('levelup', state.soundEnabled);
    setState((prev) => {
      const canDeploy = prev.mercenaries.filter((m) => m.deployed).length < 2;
      return {
        ...prev,
        soulShards: paysWithFragments
          ? prev.soulShards
          : prev.soulShards - def.recruitShardCost,
        mercFragments: paysWithFragments
          ? {
              ...(prev.mercFragments || {}),
              [race]: (prev.mercFragments?.[race] || 0) - fragmentCost,
            }
          : prev.mercFragments,
        mercenaries: [
          ...prev.mercenaries,
          { id: mercId, level: 1, stars: 1, deployed: canDeploy, grade: 'S' as const },
        ],
      };
    });
    showToast(`👻 Pacte scellé ! ${def.name} rejoint votre garde !`);
  };

  /**
   * Passage de grade S → SS.
   * Purement honorifique : étoiles et niveau sont conservés tels quels.
   */
  const handlePromoteMercGrade = (mercId: string) => {
    const target = state.mercenaries.find((m) => m.id === mercId);
    if (!target) return;
    const race = getMercRace(mercId);
    const fragments = state.mercFragments?.[race] || 0;
    const check = checkGradeUp(target.grade, target.level, fragments);
    if (!check.allowed) {
      if (check.reason === 'max') showToast('🛑 Ce mercenaire est déjà au grade SS.');
      else if (check.reason === 'level')
        showToast(`🔒 Grade SS accessible au niveau ${MERC_GRADE_META.SS.minLevel}.`);
      else
        showToast(
          `🔒 ${check.cost} ${RACE_FRAGMENT_META[race].label} requis pour le grade SS.`
        );
      return;
    }
    playSfx('levelup', state.soundEnabled);
    setState((prev) => ({
      ...prev,
      mercFragments: {
        ...(prev.mercFragments || {}),
        [race]: (prev.mercFragments?.[race] || 0) - check.cost,
      },
      mercenaries: prev.mercenaries.map((m) =>
        m.id === mercId ? { ...m, grade: 'SS' as const } : m
      ),
    }));
    showToast('⭐ Grade SS atteint : pacte d’élite scellé.');
  };

  const handleToggleDeployMerc = (mercId: string) => {
    setState((prev) => {
      const target = prev.mercenaries.find((m) => m.id === mercId);
      if (!target) return prev;
      if (!target.deployed) {
        const deployedCount = prev.mercenaries.filter((m) => m.deployed).length;
        if (deployedCount >= 2) {
          showToast('⚠️ Maximum 2 Mercenaires actifs simultanément. Retirez-en un d’abord.');
          return prev;
        }
      }
      return {
        ...prev,
        mercenaries: prev.mercenaries.map((m) =>
          m.id === mercId ? { ...m, deployed: !m.deployed } : m
        ),
      };
    });
  };

  const handleLevelUpMerc = (mercId: string) => {
    const target = state.mercenaries.find((m) => m.id === mercId);
    if (!target) return;
    if (target.level >= CAPS.mercenaryLevel) {
      showToast(`🛑 Mercenaire au niveau maximum (${CAPS.mercenaryLevel}).`);
      return;
    }
    // Règle validée : le mercenaire ne peut pas dépasser le niveau du héros.
    if (target.level >= state.level) {
      showToast(
        `🔒 Un mercenaire ne peut pas dépasser votre niveau (${state.level}). Progressez d’abord.`
      );
      return;
    }
    const cost = Math.round(120 * Math.pow(1.14, target.level - 1));
    if (state.silver < cost) return;
    setState((prev) => ({
      ...prev,
      silver: prev.silver - cost,
      mercenaries: prev.mercenaries.map((m) =>
        m.id === mercId ? { ...m, level: m.level + 1 } : m
      ),
    }));
  };

  const handlePromoteStarMerc = (mercId: string) => {
    const target = state.mercenaries.find((m) => m.id === mercId);
    if (!target || target.stars >= CAPS.mercenaryStar) return;
    const cost = target.stars * 30;
    if (state.soulShards < cost) return;
    playSfx('levelup', state.soundEnabled);
    setState((prev) => ({
      ...prev,
      soulShards: prev.soulShards - cost,
      mercenaries: prev.mercenaries.map((m) =>
        m.id === mercId ? { ...m, stars: m.stars + 1 } : m
      ),
    }));
    showToast('⭐ Éveil Astral réussi ! La puissance du Mercenaire bondit !');
  };

  /* ---------------------------------------------------------------- */
  /* COMPAGNONS ÉLÉMENTAIRES — PUREMENT VISUELS                        */
  /* ---------------------------------------------------------------- */

  /** Coût de capture d'un compagnon (aucun effet sur la puissance). */
  const COMPANION_UNLOCK_COST = 120;

  const handleUnlockCompanion = (element: CompanionElement) => {
    const list = state.companions || [];
    if (list.some((c) => c.element === element)) return;
    if (state.soulShards < COMPANION_UNLOCK_COST) {
      showToast(`🔮 ${COMPANION_UNLOCK_COST} Éclats d’Âme requis pour ce compagnon.`);
      return;
    }
    playSfx('levelup', state.soundEnabled);
    setState((prev) => ({
      ...prev,
      soulShards: prev.soulShards - COMPANION_UNLOCK_COST,
      companions: [
        ...(prev.companions || []),
        { element, stage: 1 as const, obtainedAt: Date.now() },
      ],
      activeCompanionElement: prev.activeCompanionElement || element,
    }));
    showToast('✨ Un compagnon élémentaire vous suit désormais.');
  };

  const handleSelectCompanion = (element: CompanionElement | null) => {
    setState((prev) => ({ ...prev, activeCompanionElement: element }));
  };

  const handleEvolveCompanion = (element: CompanionElement) => {
    const target = (state.companions || []).find((c) => c.element === element);
    if (!target || target.stage >= 3) return;
    playSfx('forge', state.soundEnabled);
    setState((prev) => ({
      ...prev,
      companions: (prev.companions || []).map((c) =>
        c.element === element ? { ...c, stage: clampCompanionStage(c.stage + 1) } : c
      ),
    }));
    showToast('✨ Votre compagnon évolue d’un stade (effet visuel).');
  };

  // Mounts Handlers
  const handleUnlockMount = (mountId: string) => {
    const def = WAR_MOUNTS.find((m) => m.id === mountId);
    if (
      !def ||
      state.soulShards < def.unlockShardCost ||
      state.rubies < def.unlockRubyCost
    )
      return;
    playSfx('levelup', state.soundEnabled);
    setState((prev) => ({
      ...prev,
      soulShards: prev.soulShards - def.unlockShardCost,
      rubies: prev.rubies - def.unlockRubyCost,
      mounts: [...(prev.mounts || []), { id: mountId, level: 1, stars: 1 }],
      activeMountId: mountId,
    }));
    showToast(`🐉 ${def.name} est dompté et devient votre monture active !`);
  };

  const handleSelectMount = (mountId: string) => {
    setState((prev) => ({ ...prev, activeMountId: mountId }));
    showToast('🐉 Monture équipée !');
  };

  const handleFeedMount = (mountId: string) => {
    const target = (state.mounts || []).find((m) => m.id === mountId);
    if (!target) return;
    if (target.level >= CAPS.mountLevel) {
      showToast(`🛑 Monture au niveau maximum (${CAPS.mountLevel}).`);
      return;
    }
    const cost = Math.round(150 * Math.pow(1.3, target.level - 1));
    if (state.silver < cost) return;
    playSfx('click', state.soundEnabled);
    setState((prev) => ({
      ...prev,
      silver: prev.silver - cost,
      mounts: prev.mounts.map((m) =>
        m.id === mountId ? { ...m, level: m.level + 1 } : m
      ),
    }));
  };

  const handleAscendMount = (mountId: string) => {
    const target = (state.mounts || []).find((m) => m.id === mountId);
    if (!target || target.stars >= 5) return;
    const cost = target.stars * 35;
    if (state.soulShards < cost) return;
    playSfx('levelup', state.soundEnabled);
    setState((prev) => ({
      ...prev,
      soulShards: prev.soulShards - cost,
      mounts: prev.mounts.map((m) =>
        m.id === mountId ? { ...m, stars: m.stars + 1 } : m
      ),
    }));
    showToast('🐉 Éveil de Monture réussi !');
  };

  // Citadel Handlers
  const handleHarvestCitadel = () => {
    const s = Math.floor(state.citadelStoredSilver);
    const sh = Math.floor(state.citadelStoredShards);
    if (s <= 0 && sh <= 0) {
      showToast('Le coffre du Bastion se remplit progressivement chaque minute.');
      return;
    }
    playSfx('click', state.soundEnabled);
    setState((prev) => ({
      ...prev,
      silver: prev.silver + s,
      soulShards: prev.soulShards + sh,
      citadelStoredSilver: 0,
      citadelStoredShards: 0,
    }));
    showToast(`🏰 Récolté au Bastion : +${s} 🪙 Argent & +${sh} 🔮 Éclats !`);
  };

  const handleUpgradeCitadelBuilding = (id: CitadelBuildingState['id']) => {
    const meta = CITADEL_BUILDINGS_META.find((b) => b.id === id);
    const cur = state.citadelBuildings.find((b) => b.id === id);
    if (!meta || !cur) return;
    if (cur.level >= CAPS.citadelBuilding) {
      showToast(`🏰 ${meta.name} au niveau maximum (${CAPS.citadelBuilding}).`);
      return;
    }
    const silverCost = Math.round(meta.baseSilverCost * Math.pow(1.45, cur.level - 1));
    const shardCost = Math.round(meta.baseShardCost * Math.pow(1.35, cur.level - 1));
    if (state.silver < silverCost || state.soulShards < shardCost) return;

    playSfx('forge', state.soundEnabled);
    setState((prev) => ({
      ...prev,
      silver: prev.silver - silverCost,
      soulShards: prev.soulShards - shardCost,
      citadelBuildings: prev.citadelBuildings.map((b) =>
        b.id === id ? { ...b, level: b.level + 1 } : b
      ),
      quests: prev.quests.map((q) =>
        q.category === 'citadel' ? { ...q, current: q.current + 1 } : q
      ),
    }));
    showToast(`🏰 ${meta.name} amélioré au Niveau ${cur.level + 1} !`);
  };

  // Clan, Quests & Chat
  /**
   * Réclamation de quête au serveur (LOT L3).
   *
   * Le serveur choisit SEUL le montant (`quest_catalog`), vérifie l'objectif
   * sur les compteurs réels et refuse un doublon. Le client n'envoie que
   * l'identifiant de la quête : aucun montant ne transite.
   *
   * Renvoie `null` si l'appel échoue, pour retomber sur le calcul local.
   */
  const callClaimQuest = async (
    questId: string
  ): Promise<CallOutcome<QuestRewardPayload>> => {
    const sb = getSupabaseClient();
    if (!sb) return { status: 'unreachable' };
    try {
      const { data: userData } = await sb.auth.getUser();
      if (!userData.user) return { status: 'unreachable' };
      const { data, error } = await sb.rpc('claim_quest_reward', {
        p_quest_id: questId,
      });
      const outcome = classifyRpc<QuestRewardPayload>(
        error,
        data,
        isValidQuestPayload
      );
      if (outcome.status !== 'ok') return outcome;
      const r = outcome.data;
      return {
        status: 'ok',
        data: {
          silver: r.silver,
          rubies: r.rubies,
          shards: r.shards,
          crystals: (r.crystals as Record<string, number>) || {},
          wallet: r.wallet,
        },
      };
    } catch {
      return { status: 'unreachable' };
    }
  };

  const handleClaimQuest = (questId: string) => {
    const q = state.quests.find((item) => item.id === questId);
    if (!q || q.claimed || q.current < q.target) return;

    void (async () => {
      const outcome = await callClaimQuest(questId);
      playSfx('victory', state.soundEnabled);

      // A1a — refus explicite sur une quête PERMANENTE : aucun crédit local.
      //
      // Les quêtes quotidiennes sont exclues de cette neutralisation : le
      // jour du client est calculé en heure locale (`todayKey`), celui du
      // serveur en UTC (0011:126). À Antananarivo (UTC+3), entre 21 h UTC
      // et minuit local, les deux tombent sur des jours différents — un
      // refus y serait un faux positif pendant 2 à 3 heures chaque nuit.
      // Elles conservent donc exactement le comportement antérieur.
      if (outcome.status === 'refused' && !q.daily) {
        showToast(`⚠️ ${REFUSAL_LABELS[outcome.code] ?? 'Récompense refusée.'}`);
        return;
      }

      const server = outcome.status === 'ok' ? outcome.data : null;

      // Montants et cristaux : ceux du SERVEUR s'il a répondu.
      const rewardSilver = server ? server.silver : q.rewardSilver;
      const rewardRubies = server ? server.rubies : q.rewardRubies;
      const rewardShards = server ? server.shards : q.rewardShards;
      const crystals = server ? server.crystals : q.rewardCrystals || {};

      if (server) applyResourceWallet(server.wallet || null);

      setState((prev) => {
        const inventory = { ...prev.crystalInventory };
        Object.entries(crystals).forEach(([key, amount]) => {
          inventory[key] = (inventory[key] || 0) + (amount || 0);
        });
        return {
          ...prev,
          silver: prev.silver + rewardSilver,
          rubies: prev.rubies + rewardRubies,
          soulShards: prev.soulShards + rewardShards,
          crystalInventory: inventory,
          quests: prev.quests.map((item) =>
            item.id === questId ? { ...item, claimed: true } : item
          ),
        };
      });

      const crystalLine = Object.entries(crystals)
        .map(([key, amount]) => `+${amount} ${CRYSTALS[crystalTierFromKey(key)].name}`)
        .join(', ');
      showToast(
        `🎁 Quête validée : +${rewardSilver} 🪙, +${rewardRubies} ♦️, +${rewardShards} 🔮${
          crystalLine ? `, ${crystalLine}` : ''
        } !`
      );
    })();
  };

  const handleDonateClan = () => {
    if (state.silver < 300) return;
    setState((prev) => {
      const nextContrib = prev.clanContribution + 100;
      const nextLvl = 1 + Math.floor(nextContrib / 300);
      return {
        ...prev,
        silver: prev.silver - 300,
        clanContribution: nextContrib,
        clanLevel: nextLvl,
      };
    });
    showToast('🔥 Offrande versée au Clan ! La bannière se renforce.');
  };

  const handleSwitchClan = (name: string, tag: string) => {
    setState((prev) => ({
      ...prev,
      clanName: name,
      clanTag: tag,
    }));
    showToast(`🛡️ Vous portez désormais la bannière [${tag}] ${name} !`);
  };

  const handleSendChat = (text: string, channel: 'Monde' | 'Clan') => {
    // Un joueur réduit au silence par la modération ne peut pas écrire (Module B).
    if (standing.muted) {
      showToast(
        `🔇 Vous êtes réduit au silence par la modération${
          standing.reason ? ` (${standing.reason})` : ''
        }.`
      );
      return;
    }

    const rank = getArenaRank(state.honor);
    // Badge officiel visible par tous : 👑 administrateur, 🛡️ modérateur, sinon rang.
    const roleBadge =
      playerRole === 'admin' ? '👑 ADMIN' : playerRole === 'moderator' ? '🛡️ MOD' : null;
    const badge = roleBadge ? `${roleBadge} Niv.${state.level}` : `${rank.badge} Niv.${state.level}`;

    setState((prev) => ({
      ...prev,
      chatLog: [
        {
          id: `msg_${Date.now()}`,
          sender: prev.heroName,
          badge,
          channel,
          text,
          timestamp: 'À l’instant',
        },
        ...prev.chatLog.slice(0, 30),
      ],
    }));

    postCloudChatMessage(state.heroName, badge, channel, text)
      .then((res) => {
        if (!res.ok) {
          showToast(`⚠️ Message gardé en local : ${res.error || 'serveur injoignable'}`);
        }
      })
      .catch(() => {
        showToast('⚠️ Message gardé en local (serveur injoignable).');
      });
  };

  const handleResetSave = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(createBlankSaveState());
    setCombatCtx(null);
    setScreenMode('title');
  };

  const globalModalsAndToast = (
    <>
      {showCloudModal && (
        <CloudAccountModal
          state={state}
          stats={stats}
          onClose={() => setShowCloudModal(false)}
          onImportSave={(imported) => {
            const upgraded = upgradeLegacySave(imported);
            if (upgraded.created) {
              setScreenMode('game');
            }
            void importSave(upgraded);
          }}
          onNotify={showToast}
          onRequestSyncNow={syncNow}
        />
      )}

      {showShareModal && (
        <ShareGameModal onClose={() => setShowShareModal(false)} />
      )}

      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#26171d] via-[#1a1218] to-[#26171d] border border-amber-400 text-xs sm:text-sm font-semibold text-amber-100 shadow-2xl whitespace-nowrap max-w-[92vw] truncate">
          {toast}
        </div>
      )}
    </>
  );

  if (screenMode === 'title') {
    return (
      <>
        {globalModalsAndToast}
        <TitleScreen
          state={state}
          stats={stats}
          onContinueGame={() => {
            refreshAccess();
            if (state.created) {
              playSfx('hit', state.soundEnabled);
              setScreenMode('game');
            } else {
              setScreenMode('create');
            }
          }}
          onStartNewCharacter={() => setScreenMode('create')}
          onOpenCloudModal={() => setShowCloudModal(true)}
          onOpenShareModal={() => setShowShareModal(true)}
          onToggleSound={handleToggleSound}
        />
      </>
    );
  }

  if (screenMode === 'create' || !state.created) {
    return (
      <>
        {globalModalsAndToast}
        <CharacterCreation
          onComplete={handleCreateHero}
          onBackToTitle={() => setScreenMode('title')}
        />
      </>
    );
  }

  return (
    <div
      className={`min-h-screen mx-auto px-2.5 sm:px-4 py-2 sm:py-4 transition-all ${
        compactMobileMode ? 'max-w-[480px]' : 'max-w-4xl'
      }`}
    >
      {globalModalsAndToast}

      {standing.suspended && (
        <div className="mb-2 px-3 py-2 rounded-lg bg-red-950/60 border border-red-600/60 text-[11px] text-red-100 flex items-start gap-2">
          <span className="shrink-0">⛔</span>
          <span>
            <strong className="uppercase tracking-wider">Compte suspendu</strong> —{' '}
            {standing.reason || 'contactez l’administration du royaume.'}
          </span>
        </div>
      )}

      {showAdminSpace && (
        <AdminSpace
          access={
            access ?? {
              authenticated: false,
              userId: null,
              role: 'player',
              email: null,
              displayName: null,
              isSuspended: false,
              isMuted: false,
              statusReason: null,
            }
          }
          onClose={() => setShowAdminSpace(false)}
          onNotify={showToast}
          onAccessChanged={refreshAccess}
        />
      )}

      {/* Persistent Sanctuary Top Bar */}
      <TopStatusBar
        state={state}
        stats={stats}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (combatCtx) setCombatCtx(null);
          setActiveTab(tab);
        }}
        compactMobileMode={compactMobileMode}
        onToggleMobileMode={() => setCompactMobileMode((v) => !v)}
        onRefillEnergy={handleRefillEnergy}
        onToggleSound={handleToggleSound}
        onOpenCloudModal={() => setShowCloudModal(true)}
        onOpenShareModal={() => setShowShareModal(true)}
        onReturnToTitle={() => {
          setCombatCtx(null);
          setScreenMode('title');
        }}
        playerRole={playerRole}
        onOpenAdminSpace={() => setShowAdminSpace(true)}
        cloud={cloud}
        onSyncNow={() => void syncNow()}
      />

      {/* Main Content Area: Active Combat OR Selected Hub Tab */}
      <main className="pb-12">
        {combatCtx ? (
          <CombatScreen
            state={state}
            stats={stats}
            context={combatCtx}
            introDialogue={combatIntroDialogue}
            victoryDialogue={combatVictoryDialogue}
            lastLootDrop={lastLootDrop}
            leveledUpTo={leveledUpTo}
            pendingMoralStageId={pendingMoralStageId}
            onChooseMoralAlignment={handleChooseMoralAlignment}
            onFinishCombat={handleFinishCombat}
            onCloseAfterSummary={() => {
              setCombatCtx(null);
              setLastLootDrop(null);
              setLeveledUpTo(null);
              setPendingMoralStageId(null);
            }}
          />
        ) : (
          <>
            {activeTab === 'sanctuary' && (
              <SanctuaryHub
                state={state}
                stats={stats}
                onNavigate={setActiveTab}
                onHarvestCitadel={handleHarvestCitadel}
              />
            )}

            {activeTab === 'combats' && (
              <CombatHub state={state} onNavigate={setActiveTab} />
            )}

            {activeTab === 'campaign' && (
              <CampaignView
                state={state}
                stats={stats}
                onStartStage={handleStartCampaignStage}
              />
            )}

            {activeTab === 'arena' && (
              <ArenaView
                state={state}
                stats={stats}
                onFightRival={handleFightArenaRival}
                onChallengeThrone={handleChallengeThrone}
                onClaimThroneRubies={handleClaimThroneRubies}
              />
            )}

            {activeTab === 'pit' && (
              <PitView
                state={state}
                stats={stats}
                onEnterPitFloor={handleEnterPitFloor}
              />
            )}

            {activeTab === 'worldboss' && (
              <WorldBossView
                state={state}
                onAttackWorldBoss={handleAttackWorldBoss}
              />
            )}

            {(activeTab === 'hero' || activeTab === 'mercenaries') && (
              <HeroRosterView
                state={state}
                stats={stats}
                onEquipItem={handleEquipItem}
                onSellItem={handleSellItem}
                onDismantleItem={handleDismantleItem}
                onSellAllCommonRare={handleSellAllCommonRare}
                onTrainStat={handleTrainStat}
                onRefineSlot={handleRefineSlot}
                onBuyGemPouch={handleBuyGemPouch}
                onSocketGem={handleSocketGem}
                onFuseGems={handleFuseGems}
                onUpdateHeroIdentity={handleUpdateHeroIdentity}
                onRecruit={handleRecruitMerc}
                onToggleDeploy={handleToggleDeployMerc}
                onPromoteGrade={handlePromoteMercGrade}
                onLevelUpMerc={handleLevelUpMerc}
                onPromoteStar={handlePromoteStarMerc}
                onRecruitMythic={handleRecruitMythicMerc}
                onToggleDeployMythic={handleToggleDeployMythicMerc}
                onLevelUpMythic={handleLevelUpMythicMerc}
                onBuyMythicEquipment={handleBuyMythicEquipment}
                onUpgradeMythicEquipment={handleUpgradeMythicEquipment}
                onAwakenMythicEquipment={handleAwakenMythicEquipment}
                onAwakenItem={handleAwakenItem}
                onFuseCrystals={handleFuseCrystals}
                onBuyCrystal={handleBuyCrystal}
              />
            )}

            {activeTab === 'mounts' && (
              <div className="space-y-4">
                <CompanionsView
                  state={state}
                  onUnlockCompanion={handleUnlockCompanion}
                  onSelectCompanion={handleSelectCompanion}
                  onEvolveCompanion={handleEvolveCompanion}
                />
                <div className="border-t border-amber-900/40 pt-4">
                  <div className="text-[11px] uppercase tracking-wider text-amber-400 font-bold mb-2">
                    🐉 Écurie Impériale (conservée)
                  </div>
                  <MountsView
                    state={state}
                    onUnlockMount={handleUnlockMount}
                    onSelectMount={handleSelectMount}
                    onFeedMount={handleFeedMount}
                    onAscendMount={handleAscendMount}
                  />
                </div>
              </div>
            )}

            {activeTab === 'citadel' && (
              <CitadelView
                state={state}
                stats={stats}
                onHarvest={handleHarvestCitadel}
                onUpgradeBuilding={handleUpgradeCitadelBuilding}
                onRaidFortress={handleRaidFortress}
              />
            )}

            {activeTab === 'clan' && (
              <ClanTavernView
                state={state}
                onClaimQuest={handleClaimQuest}
                onDonateClan={handleDonateClan}
                onSwitchClan={handleSwitchClan}
                onSendChat={handleSendChat}
                onResetSave={handleResetSave}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
export default App;
