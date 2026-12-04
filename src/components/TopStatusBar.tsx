import React, { useEffect, useRef, useState } from 'react';
import { CAMPAIGN_CHAPTERS, MERCENARIES } from '../data/content';
import {
  CLASSES,
  LINEAGES,
  getArenaRank,
  getHeroPortrait,
  normalizeLineageId,
} from '../data/loreAndClasses';
import { getMoralTitle, xpForNextLevel } from '../engine/statsAndCombat';
import { MAX_HERO_LEVEL } from '../engine/progression';
import { ComputedStats, GameSaveState, NavTab } from '../types/game';
import { PlayerRole } from '../services/adminService';
import { CloudSaveState } from '../services/cloudSaveService';
import { CloudSyncBadge } from './CloudSyncBadge';
import { isLiteRenderActive, setLiteRenderPreference } from '../lib/liteRender';
import {
  Castle,
  ChevronDown,
  ChevronRight,
  Cloud,
  Crown,
  DoorOpen,
  ShieldCheck,
  Hammer,
  Home,
  LayoutGrid,
  QrCode,
  Skull,
  SlidersHorizontal,
  Smartphone,
  Swords,
  Sword,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';

interface TopStatusBarProps {
  state: GameSaveState;
  stats: ComputedStats;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  compactMobileMode: boolean;
  onToggleMobileMode: () => void;
  onRefillEnergy: () => void;
  onToggleSound: () => void;
  onOpenCloudModal: () => void;
  onOpenShareModal: () => void;
  onReturnToTitle: () => void;
  playerRole?: PlayerRole;
  onOpenAdminSpace?: () => void;
  cloud?: CloudSaveState;
  onSyncNow?: () => void;
}

interface NavItemConfig {
  id: NavTab;
  mobileLabel: string;
  tabletLabel: string;
  desktopLabel: string;
  fullTitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const PRIMARY_NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'sanctuary',
    mobileLabel: 'Sanctuaire',
    tabletLabel: 'Sanctuaire',
    desktopLabel: 'Sanctuaire',
    fullTitle: 'Sanctuaire de Khar-Vael',
    icon: Home,
  },
  // LOT A1 : point d'entrée unique des quatre activités de combat.
  // Campagne, Arène, Fosse et Boss mondial s'atteignent depuis cette page.
  {
    id: 'combats',
    mobileLabel: 'Combats',
    tabletLabel: 'Combats',
    desktopLabel: 'Combats',
    fullTitle: 'Salle des Combats — Campagne, Arène, Fosse & Boss mondial',
    icon: Skull,
  },
  {
    id: 'hero',
    mobileLabel: 'Héros',
    tabletLabel: 'Héros',
    desktopLabel: 'Héros',
    fullTitle: 'Héros, Gemmes, Forge & Mercenaires',
    icon: Sword,
  },
];

export const SECONDARY_NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'mounts',
    mobileLabel: 'Compagnons',
    tabletLabel: 'Compagnons',
    desktopLabel: 'Compagnons',
    fullTitle: 'Compagnons élémentaires & Montures',
    icon: Crown,
  },
  {
    id: 'citadel',
    mobileLabel: 'Citadelle',
    tabletLabel: 'Citadelle',
    desktopLabel: 'Citadelle',
    fullTitle: 'Citadelle d’Obsidienne (Bastion)',
    icon: Castle,
  },
  {
    id: 'clan',
    mobileLabel: 'Clan / Taverne',
    tabletLabel: 'Clan',
    desktopLabel: 'Clan / Taverne',
    fullTitle: 'Clan de Guerre, Quêtes & Taverne',
    icon: Users,
  },
];

export const ALL_NAV_ITEMS: NavItemConfig[] = [
  ...PRIMARY_NAV_ITEMS,
  ...SECONDARY_NAV_ITEMS,
];

function formatResourceCompact(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace('.0', '')}M`;
  }
  if (value >= 10_000) {
    return `${(value / 1_000).toFixed(1).replace('.0', '')}k`;
  }
  return value.toLocaleString('fr-FR');
}

export const TopStatusBar: React.FC<TopStatusBarProps> = ({
  state,
  stats,
  activeTab,
  onSelectTab,
  compactMobileMode,
  onToggleMobileMode,
  onRefillEnergy,
  onToggleSound,
  onOpenCloudModal,
  onOpenShareModal,
  onReturnToTitle,
  playerRole = 'player',
  onOpenAdminSpace,
  cloud,
  onSyncNow,
}) => {
  const [openPanel, setOpenPanel] = useState<'more' | 'details' | null>(null);
  const [liteRender, setLiteRender] = useState(() => isLiteRenderActive());

  const toggleLiteRender = () => {
    const next = !liteRender;
    setLiteRenderPreference(next ? 'on' : 'off');
    setLiteRender(next);
  };
  const headerRef = useRef<HTMLElement | null>(null);

  const lineage = LINEAGES[normalizeLineageId(state.lineage)];
  const heroPortrait = getHeroPortrait(state.lineage, state.gender);
  const cls = CLASSES[state.classId] || CLASSES.executeur;
  const rank = getArenaRank(state.honor);
  const moralTitle = getMoralTitle(state);
  const atMaxLevel = state.level >= MAX_HERO_LEVEL;
  const nextXp = xpForNextLevel(state.level);
  const xpPct = atMaxLevel ? 100 : Math.min(100, Math.round((state.xp / nextXp) * 100));

  // Notification indicators preserved from existing game state
  const claimableQuestsCount = state.quests.filter(
    (q) => q.current >= q.target && !q.claimed
  ).length;
  const hasQuestReady = claimableQuestsCount > 0;
  /*
   * LOT A1 : la Vengeance est retiree de l'interface, donc la premiere
   * condition -- des attaques subies non vengees -- n'a plus de destination.
   *
   * On CONSERVE la seconde : elle concerne le Trone d'Obsidienne, qui doit
   * rester strictement inchange en A1 (rubis accumules, retrait, +10% de
   * puissance). Eteindre la pastille entiere aurait supprime l'alerte
   * « tribut disponible », alors que le Trone, lui, reste accessible.
   */
  const hasThroneTributeReady = state.throneStoredRubies >= 5;
  const recruitableMercsCount = MERCENARIES.filter(
    (m) =>
      !state.mercenaries.some((om) => om.id === m.id) &&
      state.soulShards >= m.recruitShardCost
  ).length;
  const hasCitadelHarvest = state.citadelStoredSilver >= 120;
  const campaignCompleted = CAMPAIGN_CHAPTERS.every((c) =>
    c.stages.every((st) => state.clearedStages.includes(st.id))
  );

  // Pastilles : « quelque chose à faire maintenant » (pattern repris du jeu de référence)
  const hasBadgeForTab = (tabId: NavTab): boolean => {
    if (tabId === 'clan') return hasQuestReady;
    if (tabId === 'mercenaries') return recruitableMercsCount > 0;
    if (tabId === 'citadel') return hasCitadelHarvest;
    /*
     * LOT A1 : « combats » regroupe Campagne + Arène + Fosse + Boss mondial.
     * La pastille s'allume dès qu'un combat est possible, en reprenant
     * exactement les deux conditions qui existaient (Chroniques et Colisée).
     * Aucune règle nouvelle n'est introduite.
     */
    if (tabId === 'combats') {
      const campaignPlayable = state.energy > 0 && !campaignCompleted;
      const anyCombatPlayable = state.energy > 0;
      /*
       * Le Tribut du Trone allume aussi la pastille : depuis le LOT A1,
       * l'Arene n'est plus un onglet de la barre, donc une pastille posee
       * sur 'arena' ne serait JAMAIS affichee. Sans cette ligne, un joueur
       * occupe sur le Trone accumulerait des rubis sans aucun rappel.
       * Le Trone lui-meme n'est pas modifie : seule l'alerte change de place.
       */
      return campaignPlayable || anyCombatPlayable || hasThroneTributeReady;
    }
    // Arena : atteinte depuis Combats, plus depuis la barre. Conserve pour
    // le cas ou elle redeviendrait un onglet.
    if (tabId === 'arena') return hasThroneTributeReady;
    // Campagne : un combat est possible (énergie suffisante + étapes restantes)
    if (tabId === 'campaign') return state.energy > 0 && !campaignCompleted;
    // Fosse / Boss mondial : un adversaire est proposé
    if (tabId === 'pit' || tabId === 'worldboss') return state.energy > 0;
    return false;
  };

  /**
   * LOT A1 : Campagne, Arène, Fosse et Boss mondial ne sont plus dans la
   * barre. On garde un libelle lisible pour la barre de contexte, sans les
   * faire reapparaitre comme entrees de navigation.
   */
  const DESTINATION_LABELS: Partial<Record<NavTab, string>> = {
    combats: 'Combats',
    campaign: 'Campagne',
    arena: 'Arène',
    pit: 'Fosse sans fin',
    worldboss: 'Boss mondial',
  };

  const activeSecondaryItem =
    SECONDARY_NAV_ITEMS.find((item) => item.id === activeTab) ??
    (DESTINATION_LABELS[activeTab]
      ? {
          id: activeTab,
          mobileLabel: DESTINATION_LABELS[activeTab] as string,
          icon: Skull,
        }
      : undefined);
  const hasSecondaryBadge = SECONDARY_NAV_ITEMS.some((item) => hasBadgeForTab(item.id));

  const getSecondarySubtitle = (tabId: NavTab): string => {
    switch (tabId) {
      case 'hero':
        return `Héros & Forge • ${Object.values(state.equipped).filter(Boolean).length}/8 reliques`;
      case 'mercenaries':
        return recruitableMercsCount > 0
          ? `+${recruitableMercsCount} âme prête à sceller !`
          : `Pacte d’Obsidienne • ${state.mercenaries.filter((m) => m.deployed).length}/2 actifs`;
      case 'mounts':
        return `Compagnons • ${(state.companions || []).length}/4 esprits`;
      case 'citadel':
        return `Bastion • +${Math.floor(state.citadelStoredSilver)} 🪙 en réserve`;
      case 'clan':
        return claimableQuestsCount > 0
          ? `${claimableQuestsCount} quête${claimableQuestsCount > 1 ? 's' : ''} à réclamer !`
          : `Clan [${state.clanTag}] • Quêtes & Chat`;
      default:
        return '';
    }
  };

  // Close open panels on outside tap/click or Escape
  useEffect(() => {
    if (!openPanel) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenPanel(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPanel(null);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPanel]);

  const handleNavigate = (tab: NavTab) => {
    setOpenPanel(null);
    onSelectTab(tab);
  };

  // Visibility helpers: true mobile (< md) OR manual compactMobileMode toggle on PC
  const mobileOnlyBlock = compactMobileMode ? 'block' : 'block md:hidden';
  const mobileOnlyFlex = compactMobileMode ? 'flex' : 'flex md:hidden';
  const desktopOnlyFlex = compactMobileMode ? 'hidden' : 'hidden md:flex';
  const desktopOnlyGrid = compactMobileMode ? 'hidden' : 'hidden md:grid';

  return (
    <header
      ref={headerRef}
      className="obsidian-panel rounded-xl p-2 sm:p-3 mb-3 sticky top-1.5 z-30 sticky-safe"
    >
      {/* ===================================================================== */}
      {/* ROW 1: HERO IDENTITY (Portrait, Name, Level, XP) + POWER + ACTIONS     */}
      {/* ===================================================================== */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-amber-700/25">
        {/* Left: Portrait + Name + Level + XP Bar */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => handleNavigate('hero')}
            className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-lg overflow-hidden border border-amber-400/75 shrink-0 group cursor-pointer shadow-md"
            title={`Voir l'équipement de ${state.heroName} (${lineage.name})`}
          >
            <img
              src={heroPortrait}
              alt={state.heroName}
              loading="eager"
              decoding="async"
              draggable={false}
              className="w-full h-full object-cover object-top"
            />
            <span className="absolute bottom-0 right-0 bg-black/90 text-[9px] sm:text-[10px] font-bold text-amber-300 px-1 rounded-tl border-t border-l border-amber-500/40">
              Niv.{state.level}{atMaxLevel ? ' 👑' : ''}
            </span>
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              {state.clanTag && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-950/85 border border-amber-500/40 text-amber-300 shrink-0">
                  [{state.clanTag}]
                </span>
              )}
              <span className="font-display font-bold text-xs sm:text-base text-amber-100 truncate">
                {state.heroName}
              </span>
              {state.isThroneKing && (
                <span
                  title="Roi actuel du Trône d'Obsidienne"
                  className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500 text-black font-extrabold shrink-0"
                >
                  👑
                </span>
              )}
              {cloud && (
                <span className="hidden sm:inline-flex shrink-0">
                  <CloudSyncBadge cloud={cloud} onSyncNow={onSyncNow} />
                </span>
              )}
              <span
                className={`${
                  compactMobileMode ? 'hidden' : 'hidden lg:inline'
                } text-[11px] text-amber-400/90 truncate`}
              >
                • {moralTitle || `${rank.badge} ${rank.title}`}
              </span>
            </div>

            {/* XP Progress Bar */}
            <div className="flex items-center gap-1.5 sm:gap-2 mt-1 min-w-0">
              <div className="flex-1 min-w-[48px] max-w-[92px] sm:max-w-[144px] h-1.5 sm:h-2 bg-black/85 rounded-full overflow-hidden border border-amber-900/60">
                <div
                  className="h-full bg-gradient-to-r from-amber-600 via-amber-400 to-yellow-200 transition-all duration-300"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
              <span className="text-[10px] text-stone-300/90 whitespace-nowrap shrink-0">
                <span className={compactMobileMode ? 'inline' : 'inline sm:hidden'}>
                  {atMaxLevel ? `NIV. ${MAX_HERO_LEVEL} MAX` : `EXP ${xpPct}%`}
                </span>
                <span className={compactMobileMode ? 'hidden' : 'hidden sm:inline'}>
                  {atMaxLevel ? `Niveau maximum (${MAX_HERO_LEVEL})` : `EXP ${state.xp}/${nextXp}`}
                </span>
              </span>
              <span
                className={`${
                  compactMobileMode ? 'hidden' : 'hidden lg:inline'
                } text-[10px] text-stone-400 truncate`}
              >
                • {cls.name}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Power Badge + Mobile Details Toggle OR Desktop Tool Buttons */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Power Badge */}
          <div className="px-2 sm:px-2.5 py-1 rounded-lg bg-gradient-to-b from-amber-950/85 to-black border border-amber-500/50 text-right">
            <div className="text-[8px] sm:text-[9px] uppercase tracking-wider text-amber-300/80 leading-none">
              Puissance
            </div>
            <div className="font-display font-extrabold text-xs sm:text-sm text-amber-300 flex items-center justify-end gap-1 mt-0.5 leading-none">
              <Swords className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-red-400 shrink-0" />
              <span>{stats.power.toLocaleString('fr-FR')}</span>
            </div>
          </div>

          {/* MOBILE ONLY: Secondary Stats & Tools Consultable Panel Trigger (40x40px touch target) */}
          <button
            type="button"
            onClick={() => setOpenPanel(openPanel === 'details' ? null : 'details')}
            aria-expanded={openPanel === 'details'}
            aria-label="Afficher les informations secondaires du héros et les outils"
            title="Fiche rapide du Héros & Outils"
            className={`${mobileOnlyFlex} items-center justify-center w-10 h-10 rounded-lg border transition cursor-pointer ${
              openPanel === 'details'
                ? 'bg-amber-800/60 border-amber-400 text-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                : 'obsidian-card text-amber-300 hover:text-amber-100'
            }`}
          >
            {openPanel === 'details' ? (
              <X className="w-4 h-4" />
            ) : (
              <SlidersHorizontal className="w-4 h-4" />
            )}
          </button>

          {/* DESKTOP & TABLET ONLY: Direct Utility Buttons */}
          <div className={`${desktopOnlyFlex} items-center gap-1.5`}>
            {onOpenAdminSpace && (playerRole === 'admin' || playerRole === 'moderator') && (
              <button
                type="button"
                onClick={onOpenAdminSpace}
                title={
                  playerRole === 'admin'
                    ? 'Ouvrir la Couronne d’Administration'
                    : 'Ouvrir l’espace de Modération'
                }
                className={`p-2 rounded-lg border flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider cursor-pointer ${
                  playerRole === 'admin'
                    ? 'bg-amber-500/20 border-amber-400/70 text-amber-100 hover:bg-amber-500/30'
                    : 'bg-sky-500/15 border-sky-400/60 text-sky-100 hover:bg-sky-500/25'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span className="hidden lg:inline">
                  {playerRole === 'admin' ? 'Administration' : 'Modération'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenShareModal}
              title="Partager le lien court & QR Code"
              className="p-2 rounded-lg obsidian-card text-amber-300 hover:text-amber-100 flex items-center gap-1 text-[11px] cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenCloudModal}
              title="Compte Cloud Supabase & Transfert Mobile ↔ PC"
              className="p-2 rounded-lg obsidian-card text-sky-300 hover:text-white flex items-center gap-1 text-[11px] cursor-pointer"
            >
              <Cloud className="w-4 h-4" />
              <span className="hidden lg:inline">Cloud</span>
            </button>

            <button
              type="button"
              onClick={onToggleSound}
              title={
                state.soundEnabled ? 'Couper les effets sonores' : 'Activer les effets sonores'
              }
              className="p-2 rounded-lg obsidian-card text-amber-300 hover:text-amber-100 cursor-pointer"
            >
              {state.soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4 text-stone-500" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleLiteRender}
              title={
                liteRender
                  ? 'Rendu allégé activé — toucher pour réactiver les effets'
                  : 'Activer le rendu allégé (supprime le grain sur mobile)'
              }
              className={`p-2 rounded-lg obsidian-card cursor-pointer ${
                liteRender ? 'text-emerald-300' : 'text-stone-400'
              }`}
            >
              <Sparkles className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleMobileMode}
              title="Basculer entre l'aperçu Mobile Compact et Écran Large"
              className="p-2 rounded-lg obsidian-card text-amber-300 hover:text-amber-100 flex items-center gap-1 text-[11px] cursor-pointer"
            >
              <Smartphone className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onReturnToTitle}
              title="Retour à l'Écran d'Accueil"
              className="p-2 rounded-lg obsidian-card text-stone-300 hover:text-amber-200 cursor-pointer"
            >
              <DoorOpen className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* ROW 2: GAME RESOURCES (Always visible) + COMBAT STATS (Desktop)       */}
      {/* ===================================================================== */}
      <div
        className={`pt-1.5 sm:pt-2 text-[11px] ${
          compactMobileMode ? 'block' : 'grid grid-cols-1 md:grid-cols-12 gap-1.5'
        }`}
      >
        {/* Combat Stats Strip: Direct on Desktop/Tablet, in Consultable Panel on Mobile */}
        <div
          className={`${desktopOnlyFlex} md:col-span-6 items-center justify-between gap-2 bg-black/50 px-3 py-1.5 rounded-lg border border-stone-800/90`}
        >
          <span title="Force d'attaque" className="text-red-300 font-semibold whitespace-nowrap">
            ⚔️ {stats.atk}
          </span>
          <span title="Points de Vie max" className="text-emerald-300 font-semibold whitespace-nowrap">
            ❤️ {stats.maxHp}
          </span>
          <span title="Armure" className="text-sky-300 font-semibold whitespace-nowrap">
            🛡️ {stats.def}
          </span>
          <span title="Chance Critique" className="text-amber-300 font-semibold whitespace-nowrap">
            💥 {stats.crit}%
          </span>
        </div>

        {/* Game Resources Strip: Flexible single-line layout — zero truncation */}
        <div
          className={`${
            compactMobileMode ? 'w-full' : 'md:col-span-6'
          } resource-strip bg-black/50 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg border border-stone-800/90`}
        >
          <span
            title={`Pièces d'Argent Noir : ${state.silver.toLocaleString('fr-FR')}`}
            className="resource-chip text-stone-200"
          >
            🪙 {formatResourceCompact(state.silver)}
          </span>
          <span
            title={`Rubis d'Obsidienne : ${state.rubies.toLocaleString('fr-FR')}`}
            className="resource-chip text-red-400"
          >
            ♦️ {formatResourceCompact(state.rubies)}
          </span>
          <span
            title={`Éclats d'Âme : ${state.soulShards.toLocaleString('fr-FR')}`}
            className="resource-chip text-purple-300"
          >
            🔮 {formatResourceCompact(state.soulShards)}
          </span>
          <button
            type="button"
            onClick={onRefillEnergy}
            title="Restaurer +30 Énergie (10 Rubis ou gratuit si < 10 Énergie)"
            className="resource-chip text-amber-300 hover:text-amber-100 min-h-[30px] hover:bg-amber-950/40 transition cursor-pointer"
          >
            <Zap className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />
            <span>
              {state.energy}/{state.maxEnergy}
            </span>
            <span className="ml-0.5 px-1 rounded bg-amber-700/50 border border-amber-500/40 text-[9px] text-amber-100">
              +
            </span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* CONSULTABLE SECONDARY HERO INFO & TOOLS PANEL (Mobile / Compact Mode) */}
      {/* ===================================================================== */}
      {openPanel === 'details' && (
        <div className="mt-2 p-3 rounded-xl bg-[#0d0911]/98 border border-amber-500/45 shadow-2xl space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-amber-800/30">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-amber-200">
                {lineage.name} • {cls.name}
              </div>
              <div className="text-[10px] text-amber-400/90">
                {moralTitle || `${rank.badge} ${rank.title}`} ({state.honor} Honneur)
              </div>
            </div>
            <div className="text-[10px] text-stone-200 font-semibold shrink-0 bg-black/60 px-2 py-1 rounded border border-amber-900/40">
              {atMaxLevel
                ? `👑 Niveau ${MAX_HERO_LEVEL} — maximum`
                : `EXP ${state.xp.toLocaleString('fr-FR')} / ${nextXp.toLocaleString('fr-FR')}`}
            </div>
          </div>

          {/* 4 Detailed Combat Attributes */}
          <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]">
            <div className="bg-black/60 rounded-lg py-1.5 px-1 border border-stone-800">
              <div className="text-[9px] text-stone-400 uppercase">Force</div>
              <div className="text-red-300 font-bold">⚔️ {stats.atk}</div>
            </div>
            <div className="bg-black/60 rounded-lg py-1.5 px-1 border border-stone-800">
              <div className="text-[9px] text-stone-400 uppercase">PV Max</div>
              <div className="text-emerald-300 font-bold">❤️ {stats.maxHp}</div>
            </div>
            <div className="bg-black/60 rounded-lg py-1.5 px-1 border border-stone-800">
              <div className="text-[9px] text-stone-400 uppercase">Armure</div>
              <div className="text-sky-300 font-bold">🛡️ {stats.def}</div>
            </div>
            <div className="bg-black/60 rounded-lg py-1.5 px-1 border border-stone-800">
              <div className="text-[9px] text-stone-400 uppercase">Critique</div>
              <div className="text-amber-300 font-bold">💥 {stats.crit}%</div>
            </div>
          </div>

          {/* Exact Resource Totals */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-black/45 px-2.5 py-1.5 rounded-lg border border-stone-800/80 text-[10px] text-stone-300">
            <span>🪙 Argent : {state.silver.toLocaleString('fr-FR')}</span>
            <span>♦️ Rubis : {state.rubies.toLocaleString('fr-FR')}</span>
            <span>🔮 Éclats : {state.soulShards.toLocaleString('fr-FR')}</span>
          </div>

          {/* Secondary Utility Actions */}
          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => {
                setOpenPanel(null);
                onOpenCloudModal();
              }}
              className="min-h-[38px] py-2 px-2.5 rounded-lg obsidian-card text-xs font-semibold text-sky-200 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Compte Cloud</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpenPanel(null);
                onOpenShareModal();
              }}
              className="min-h-[38px] py-2 px-2.5 rounded-lg obsidian-card text-xs font-semibold text-amber-200 hover:text-amber-100 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Partager / QR</span>
            </button>

            {cloud && (
              <button
                type="button"
                onClick={() => {
                  setOpenPanel(null);
                  onSyncNow?.();
                }}
                className="min-h-[38px] py-2 px-2.5 rounded-lg obsidian-card flex items-center justify-center"
              >
                <CloudSyncBadge cloud={cloud} onSyncNow={onSyncNow} compact />
                <span className="ml-1.5 text-[11px] text-stone-300">
                  {cloud.status === 'synced' ? 'Sauvegarde en ligne' : 'Progression'}
                </span>
              </button>
            )}

            {onOpenAdminSpace && (playerRole === 'admin' || playerRole === 'moderator') && (
              <button
                type="button"
                onClick={() => {
                  setOpenPanel(null);
                  onOpenAdminSpace();
                }}
                className={`min-h-[38px] py-2 px-2.5 rounded-lg border text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer ${
                  playerRole === 'admin'
                    ? 'bg-amber-500/20 border-amber-400/70 text-amber-100'
                    : 'bg-sky-500/15 border-sky-400/60 text-sky-100'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{playerRole === 'admin' ? 'Espace Admin' : 'Modération'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleSound}
              className="min-h-[38px] py-2 px-2.5 rounded-lg obsidian-card text-xs font-semibold text-amber-200 hover:text-amber-100 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {state.soundEnabled ? (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Son : Activé</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  <span>Son : Coupé</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setOpenPanel(null);
                onReturnToTitle();
              }}
              className="min-h-[38px] py-2 px-2.5 rounded-lg obsidian-card text-xs font-semibold text-stone-200 hover:text-amber-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <DoorOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Écran d’Accueil</span>
            </button>
          </div>

          {compactMobileMode && (
            <button
              type="button"
              onClick={() => {
                setOpenPanel(null);
                onToggleMobileMode();
              }}
              className="w-full min-h-[36px] py-1.5 px-2.5 rounded-lg bg-black/50 border border-amber-700/40 text-[11px] font-semibold text-amber-300 hover:text-amber-100 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Revenir au mode Écran Large (PC)</span>
            </button>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* ROW 3A: MOBILE NAVIGATION (4 Direct Tabs + "Plus" Secondary Menu)     */}
      {/* ===================================================================== */}
      <nav
        aria-label="Navigation principale mobile"
        className={`${mobileOnlyBlock} mt-2 pt-2 border-t border-amber-800/25`}
      >
        <div className="grid grid-cols-4 gap-1">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id && openPanel !== 'more';
            const badge = hasBadgeForTab(item.id);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] py-1.5 px-0.5 rounded-xl text-[10px] min-[380px]:text-[11px] tracking-tight font-semibold transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                  active
                    ? 'nav-item-active text-amber-50 border-2 border-amber-400'
                    : 'bg-black/45 text-stone-300 hover:text-amber-200 border-2 border-stone-800/70 hover:border-amber-600/50'
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0 text-amber-400" />
                <span className="leading-tight whitespace-nowrap">{item.mobileLabel}</span>
                {badge && (
                  <span className="absolute top-1 right-1.5 w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse border border-black shadow-[0_0_6px_rgba(239,68,68,0.9)]" />
                )}
              </button>
            );
          })}

          {/* 5th Button: "Plus" Secondary Menu Trigger */}
          <button
            type="button"
            onClick={() => setOpenPanel(openPanel === 'more' ? null : 'more')}
            aria-expanded={openPanel === 'more'}
            aria-label="Ouvrir le menu Plus"
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] py-1.5 px-0.5 rounded-xl text-[10px] min-[380px]:text-[11px] tracking-tight font-semibold transition-all duration-150 active:scale-[0.97] cursor-pointer ${
              openPanel === 'more' || Boolean(activeSecondaryItem)
                ? 'nav-item-active text-amber-50 border-2 border-amber-400'
                : 'bg-black/45 text-stone-300 hover:text-amber-200 border-2 border-stone-800/70 hover:border-amber-600/50'
            }`}
          >
            <div className="flex items-center gap-0.5">
              <LayoutGrid className="w-4 h-4 shrink-0 text-amber-400" />
              <ChevronDown
                className={`w-3 h-3 text-amber-300 transition-transform duration-200 ${
                  openPanel === 'more' ? 'rotate-180' : ''
                }`}
              />
            </div>
            <span className="leading-tight whitespace-nowrap">Plus</span>
            {hasSecondaryBadge && (
              <span className="absolute top-1 right-1.5 w-2 h-2 rounded-full bg-red-500 animate-pulse border border-black" />
            )}
          </button>
        </div>

        {/* Active Secondary Section Indicator (when viewing one of the 5 "Plus" tabs) */}
        {activeSecondaryItem && openPanel !== 'more' && (
          <button
            type="button"
            onClick={() => setOpenPanel('more')}
            className="mt-1.5 w-full min-h-[32px] py-1 px-2.5 rounded-lg bg-amber-950/35 border border-amber-600/35 flex items-center justify-between text-[11px] text-amber-200 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <activeSecondaryItem.icon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                Section active : <strong className="text-amber-100">{activeSecondaryItem.mobileLabel}</strong>
              </span>
            </span>
            <span className="text-[10px] text-amber-400 shrink-0">Plus ▾</span>
          </button>
        )}

        {/* "PLUS" SECONDARY MENU PANEL (5 Grouped Tabs — Uncut Labels & Icons) */}
        {openPanel === 'more' && (
          <div className="mt-2 p-2.5 rounded-xl bg-[#0d0911]/98 border border-amber-500/50 shadow-2xl space-y-1.5">
            <div className="flex items-center justify-between px-1 pb-1 border-b border-amber-800/30">
              <span className="font-display text-[11px] uppercase tracking-wider text-amber-300 font-bold">
                Plus — Quartiers de S-Gravare
              </span>
              <button
                type="button"
                onClick={() => setOpenPanel(null)}
                className="text-stone-400 hover:text-amber-200 p-1 cursor-pointer"
                aria-label="Fermer le menu Plus"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              {SECONDARY_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const badge = hasBadgeForTab(item.id);

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full min-h-[52px] rounded-lg p-2.5 flex items-center justify-between gap-2.5 text-left transition border cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-amber-900/55 via-[#1c1320] to-red-950/55 border-amber-400/75 text-amber-100'
                        : 'sanctuary-menu-row text-stone-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative w-9 h-9 rounded-lg bg-black/70 border border-amber-500/40 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4 text-amber-400" />
                        {badge && (
                          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse border border-black" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-display font-bold text-xs sm:text-sm text-amber-100">
                          {item.mobileLabel}
                        </div>
                        <div className="text-[11px] text-amber-300/85">
                          {getSecondarySubtitle(item.id)}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-amber-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* ===================================================================== */}
      {/* ROW 3B: TABLET & DESKTOP NAVIGATION (6 entrees : 3 principales + 3     */}
      {/* secondaires. LOT A1 : Campagne, Arene, Fosse et Boss mondial passent   */}
      {/* par la page Combats.                                                   */}
      {/* ===================================================================== */}
      <nav
        aria-label="Navigation principale ordinateur"
        className={`${desktopOnlyGrid} grid-cols-6 gap-1 lg:gap-1.5 mt-2 pt-2 border-t border-amber-800/25`}
      >
        {ALL_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const badge = hasBadgeForTab(item.id);

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              title={item.fullTitle}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] py-1.5 px-1 rounded-lg text-[10px] lg:text-[11px] font-semibold transition cursor-pointer ${
                active
                  ? 'bg-gradient-to-b from-amber-700/55 to-red-950/75 text-amber-100 border border-amber-400/70 shadow-[0_0_12px_rgba(245,158,11,0.22)]'
                  : 'bg-black/40 text-stone-300 hover:text-amber-200 border border-stone-800/60 hover:border-amber-700/45'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0 text-amber-400" />
              <span className="leading-tight whitespace-nowrap lg:hidden">
                {item.tabletLabel}
              </span>
              <span className="leading-tight whitespace-nowrap hidden lg:inline">
                {item.desktopLabel}
              </span>
              {badge && (
                <span className="absolute top-1 right-1.5 w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse border border-black" />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
