import React from 'react';
import {
  CLASSES,
  LINEAGES,
  getArenaRank,
  getHeroPortrait,
  normalizeLineageId,
} from '../data/loreAndClasses';
import { getMoralTitle, xpForNextLevel } from '../engine/statsAndCombat';
import { ComputedStats, GameSaveState, NavTab } from '../types/game';
import {
  Castle,
  Cloud,
  Crown,
  DoorOpen,
  Flame,
  Hammer,
  Home,
  QrCode,
  ScrollText,
  Skull,
  Smartphone,
  Swords,
  Users,
  Volume2,
  VolumeX,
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
}) => {
  const lineage = LINEAGES[normalizeLineageId(state.lineage)];
  const heroPortrait = getHeroPortrait(state.lineage, state.gender);
  const cls = CLASSES[state.classId] || CLASSES.executeur;
  const rank = getArenaRank(state.honor);
  const moralTitle = getMoralTitle(state);
  const nextXp = xpForNextLevel(state.level);
  const xpPct = Math.min(100, Math.round((state.xp / nextXp) * 100));

  return (
    <header className="obsidian-panel rounded-xl p-2.5 sm:p-3 mb-3 sticky top-1.5 z-30 backdrop-blur-md">
      {/* Row 1: Hero Identity + Power + Audio/Cloud/Layout Buttons */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-amber-700/25">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onSelectTab('hero')}
            className="relative w-11 h-11 rounded-lg overflow-hidden border border-amber-400/70 shrink-0 group cursor-pointer"
            title={`Voir ${state.heroName} (${lineage.name})`}
          >
            <img
              src={heroPortrait}
              alt={state.heroName}
              className="w-full h-full object-cover object-top group-hover:scale-105 transition"
            />
            <span className="absolute bottom-0 right-0 bg-black/85 text-[10px] font-bold text-amber-300 px-1 rounded-tl">
              Niv.{state.level}
            </span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {state.clanTag && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-500/40 text-amber-300">
                  [{state.clanTag}]
                </span>
              )}
              <span className="font-display font-bold text-sm sm:text-base text-amber-100 truncate">
                {state.heroName}
              </span>
              {state.isThroneKing && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500 text-black font-extrabold">
                  👑 ROI DU TRÔNE
                </span>
              )}
              <span className="text-[11px] text-amber-400/90 hidden md:inline">
                {moralTitle || `${rank.badge} ${rank.title}`}
              </span>
            </div>

            {/* Hero XP Progress Bar */}
            <div className="flex items-center gap-2 mt-1">
              <div className="w-24 sm:w-36 h-2 bg-black/80 rounded-full overflow-hidden border border-amber-900/50">
                <div
                  className="h-full bg-gradient-to-r from-amber-600 via-amber-400 to-yellow-200 transition-all duration-300"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
              <span className="text-[10px] text-stone-400 truncate">
                EXP {state.xp}/{nextXp} • {cls.name}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="px-2.5 py-1 rounded-lg bg-gradient-to-b from-amber-950/80 to-black border border-amber-500/50 text-right">
            <div className="text-[9px] uppercase tracking-wider text-amber-300/80">Puissance</div>
            <div className="font-display font-extrabold text-xs sm:text-sm text-amber-300 flex items-center gap-1">
              <Swords className="w-3.5 h-3.5 text-red-400" />
              {stats.power.toLocaleString('fr-FR')}
            </div>
          </div>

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
            <span className="hidden sm:inline">Cloud</span>
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            title={state.soundEnabled ? 'Couper les effets sonores' : 'Activer les effets sonores'}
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
            onClick={onReturnToTitle}
            title="Retour à l'Écran d'Accueil"
            className="p-2 rounded-lg obsidian-card text-stone-300 hover:text-amber-200 cursor-pointer"
          >
            <DoorOpen className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleMobileMode}
            title="Basculer entre le format Mobile Compact et Écran Large"
            className="p-2 rounded-lg obsidian-card text-amber-300 hover:text-amber-100 hidden md:flex items-center gap-1 text-[11px] cursor-pointer"
          >
            <Smartphone className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Row 2: Hero Stats Strip + Currencies */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-2 text-[11px]">
        <div className="col-span-2 flex items-center justify-between bg-black/45 px-2.5 py-1 rounded border border-stone-800/80">
          <span title="Force d'attaque" className="text-red-300 font-semibold">
            ⚔️ {stats.atk}
          </span>
          <span title="Points de Vie max" className="text-emerald-300 font-semibold">
            ❤️ {stats.maxHp}
          </span>
          <span title="Armure" className="text-sky-300 font-semibold">
            🛡️ {stats.def}
          </span>
          <span title="Chance Critique" className="text-amber-300 font-semibold">
            💥 {stats.crit}%
          </span>
        </div>

        <div className="col-span-2 flex items-center justify-between bg-black/45 px-2.5 py-1 rounded border border-stone-800/80">
          <span title="Pièces d'Argent Noir" className="text-stone-200 font-semibold">
            🪙 {state.silver.toLocaleString('fr-FR')}
          </span>
          <span title="Rubis d'Obsidienne (Or Maudit)" className="text-red-400 font-semibold">
            ♦️ {state.rubies}
          </span>
          <span title="Éclats d'Âme (Mercenaires, Montures & Bastion)" className="text-purple-300 font-semibold">
            🔮 {state.soulShards}
          </span>
          <button
            type="button"
            onClick={onRefillEnergy}
            title="Cliquer pour restaurer +30 Énergie (10 Rubis ou gratuit si < 10 Énergie)"
            className="text-amber-300 hover:text-amber-100 font-semibold flex items-center gap-0.5 cursor-pointer"
          >
            <Zap className="w-3 h-3 text-amber-400 fill-amber-400" />
            {state.energy}/{state.maxEnergy}
            <span className="ml-0.5 px-1 rounded bg-amber-700/40 text-[9px]">+</span>
          </button>
        </div>
      </div>

      {/* Row 3: Sanctuary 9-Tab Quick-Nav Strip */}
      <nav className="grid grid-cols-3 sm:grid-cols-9 gap-1 mt-2 pt-2 border-t border-amber-800/20">
        {[
          { id: 'sanctuary' as NavTab, label: 'Sanctuaire', icon: Home },
          { id: 'campaign' as NavTab, label: 'Histoire', icon: ScrollText },
          { id: 'arena' as NavTab, label: 'Arène/Trône', icon: Swords },
          { id: 'coliseum' as NavTab, label: 'Titans', icon: Skull },
          { id: 'hero' as NavTab, label: 'Forge/Gem', icon: Hammer },
          { id: 'mercenaries' as NavTab, label: 'Mercenaires', icon: Flame },
          { id: 'mounts' as NavTab, label: 'Montures', icon: Crown },
          { id: 'citadel' as NavTab, label: 'Bastion', icon: Castle },
          { id: 'clan' as NavTab, label: 'Clan/Chat', icon: Users },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const hasQuestReady =
            item.id === 'clan' && state.quests.some((q) => q.current >= q.target && !q.claimed);
          const hasRevengeReady =
            item.id === 'arena' &&
            ((state.defenseLogs || []).some((d) => !d.revenged) || state.throneStoredRubies >= 5);

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-[10px] font-semibold transition cursor-pointer ${
                active
                  ? 'bg-gradient-to-b from-amber-700/50 to-red-950/70 text-amber-200 border border-amber-400/60'
                  : 'bg-black/35 text-stone-300 hover:text-amber-200 border border-transparent hover:border-amber-700/40'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0 text-amber-400" />
              <span className="truncate">{item.label}</span>
              {(hasQuestReady || hasRevengeReady) && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse border border-black" />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
