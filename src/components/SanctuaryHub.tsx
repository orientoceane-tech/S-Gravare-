import React from 'react';
import { CAMPAIGN_CHAPTERS, MERCENARIES } from '../data/content';
import { MENTOR_NPCS, getArenaRank } from '../data/loreAndClasses';
import { ComputedStats, GameSaveState, NavTab } from '../types/game';
import {
  Castle,
  ChevronRight,
  Flame,
  Hammer,
  MessageSquare,
  ScrollText,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';

interface SanctuaryHubProps {
  state: GameSaveState;
  stats: ComputedStats;
  onNavigate: (tab: NavTab) => void;
  onHarvestCitadel: () => void;
}

export const SanctuaryHub: React.FC<SanctuaryHubProps> = ({
  state,
  stats,
  onNavigate,
  onHarvestCitadel,
}) => {
  const rank = getArenaRank(state.honor);
  const allStages = CAMPAIGN_CHAPTERS.flatMap((c) => c.stages);
  const nextStage =
    allStages.find((s) => !state.clearedStages.includes(s.id)) ||
    allStages[allStages.length - 1];

  const recruitableMercs = MERCENARIES.filter(
    (m) =>
      !state.mercenaries.some((om) => om.id === m.id) &&
      state.soulShards >= m.recruitShardCost
  ).length;

  const claimableQuests = state.quests.filter(
    (q) => q.current >= q.target && !q.claimed
  ).length;

  const bossHpPct = Math.max(
    1,
    Math.round((state.worldBossHp / state.worldBossMaxHp) * 100)
  );

  const equippedCount = Object.values(state.equipped).filter(Boolean).length;

  return (
    <div className="space-y-3">
      {/* Sanctuary Visual Header Banner */}
      <div className="obsidian-panel rounded-xl overflow-hidden">
        <div className="relative h-36 sm:h-44 w-full">
          <img
            src="./assets/sanctuary-banner.jpg"
            alt="Sanctuaire de Khar-Vael"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0a10] via-[#0d0a10]/45 to-transparent" />
          <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-black/75 border border-amber-500/40 text-[10px] uppercase tracking-wider text-amber-300 font-semibold">
              🌑 Sanctuaire de Khar-Vael
            </span>
            {state.citadelStoredSilver >= 60 && (
              <button
                type="button"
                onClick={onHarvestCitadel}
                className="px-2.5 py-1 rounded-full gold-btn text-[11px] font-bold text-amber-50 flex items-center gap-1 animate-pulse cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                Récolter +{Math.floor(state.citadelStoredSilver)} 🪙 / +{Math.floor(state.citadelStoredShards)} 🔮
              </button>
            )}
          </div>

          <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-amber-100 leading-tight">
                Couronne d’Obsidienne
              </h2>
              <p className="text-xs text-stone-300">
                Étape actuelle : <span className="text-amber-300 font-semibold">{nextStage.name}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('campaign')}
              className="px-3.5 py-1.5 rounded-lg crimson-btn text-xs font-bold text-amber-100 uppercase tracking-wide shrink-0 cursor-pointer"
            >
              Combattre →
            </button>
          </div>
        </div>

        {/* World Boss Live Alert Strip (Tiwar / FallenSouls Event Bar) */}
        <button
          type="button"
          onClick={() => onNavigate('coliseum')}
          className="w-full px-3 py-2 bg-gradient-to-r from-red-950/85 via-[#1d1118] to-amber-950/60 border-t border-red-500/35 flex items-center justify-between gap-3 text-left hover:brightness-110 transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="./assets/titan-malakor.jpg"
              alt="Malakor"
              className="w-9 h-9 rounded-md object-cover border border-red-400/60 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase px-1.5 py-0.2 rounded bg-red-600 text-white">
                  BOSS MONDIAL
                </span>
                <span className="text-xs font-bold text-amber-100 truncate">
                  Empereur Malakor • PV {bossHpPct}%
                </span>
              </div>
              <div className="w-40 sm:w-56 h-1.5 bg-black/80 rounded-full overflow-hidden mt-1 border border-red-900/60">
                <div
                  className="h-full bg-gradient-to-r from-red-600 to-amber-400"
                  style={{ width: `${bossHpPct}%` }}
                />
              </div>
            </div>
          </div>
          <span className="text-xs font-bold text-amber-300 shrink-0 flex items-center">
            Raid <ChevronRight className="w-4 h-4" />
          </span>
        </button>
      </div>

      {/* Mentor Story Guidance Banner */}
      <div className="obsidian-card rounded-xl p-3 flex items-center gap-3">
        <img
          src={MENTOR_NPCS.vespera.portrait}
          alt={MENTOR_NPCS.vespera.name}
          className="w-11 h-11 rounded-full object-cover object-top border border-amber-500/50 shrink-0"
        />
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-bold text-amber-400">
            {MENTOR_NPCS.vespera.name} — <span className="text-stone-400 font-normal">{MENTOR_NPCS.vespera.title}</span>
          </div>
          <p className="text-xs text-stone-200 leading-snug mt-0.5">
            {state.clearedStages.length === 0
              ? '« Bienvenue à Khar-Vael, Porteur d’Éclat. Lancez la Campagne pour briser Gorgoroth ou testez votre lame dans l’Arène Sanglante ! »'
              : `« Vous avez libéré ${state.clearedStages.length}/15 terres maudites. Renforcez vos reliques chez Torvald et scellez de nouveaux Mercenaires ! »`}
          </p>
        </div>
      </div>

      {/* Iconic Overmobile (tiwar.fr / mrush.fr) Stacked Menu List */}
      <div className="space-y-2">
        {/* 1. Arène Sanglante */}
        <button
          type="button"
          onClick={() => onNavigate('arena')}
          className="w-full tiwar-menu-row rounded-xl p-3 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-red-900/90 to-stone-950 border border-red-400/50 flex items-center justify-center shrink-0">
              <Swords className="w-5 h-5 text-red-300" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-amber-100 flex items-center gap-2">
                <span>Arène Sanglante & Trône</span>
                <span className="text-[10px] font-sans px-1.5 py-0.5 rounded bg-red-950/90 border border-red-500/40 text-red-200">
                  {state.isThroneKing ? '👑 ROI ACTIF' : 'PvP & Vengeance'}
                </span>
              </div>
              <p className="text-xs text-stone-400 truncate">
                {rank.badge} {rank.title} ({state.honor} Honneur) • {state.arenaWins} victoires
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-amber-300 hidden sm:inline">Combattre</span>
            <ChevronRight className="w-4 h-4 text-amber-400" />
          </div>
        </button>

        {/* 2. Campagne & Chroniques */}
        <button
          type="button"
          onClick={() => onNavigate('campaign')}
          className="w-full tiwar-menu-row rounded-xl p-3 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-amber-900/80 to-stone-950 border border-amber-400/50 flex items-center justify-center shrink-0">
              <ScrollText className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-amber-100 flex items-center gap-2">
                <span>Chroniques des Titans</span>
                <span className="text-[10px] font-sans px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-500/40 text-amber-200">
                  5 Actes
                </span>
              </div>
              <p className="text-xs text-stone-400 truncate">
                Progression : {state.clearedStages.length}/15 étapes • Prochaine : {nextStage.name}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-400 shrink-0" />
        </button>

        {/* 3. Pacte des Mercenaires (FallenSouls Core) */}
        <button
          type="button"
          onClick={() => onNavigate('mercenaries')}
          className="w-full tiwar-menu-row rounded-xl p-3 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-purple-900/80 to-stone-950 border border-purple-400/50 flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5 text-purple-300" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-amber-100 flex items-center gap-2">
                <span>Pacte des Mercenaires</span>
                {recruitableMercs > 0 && (
                  <span className="text-[10px] font-sans px-1.5 py-0.5 rounded-full bg-purple-600 text-white font-bold">
                    +{recruitableMercs} Âme prête !
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-400 truncate">
                {state.mercenaries.filter((m) => m.deployed).length}/2 alliés déployés • Puissance escouade +{stats.mercPower}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-400 shrink-0" />
        </button>

        {/* 3b. Écurie des Montures Maudites (V2) */}
        <button
          type="button"
          onClick={() => onNavigate('mounts')}
          className="w-full tiwar-menu-row rounded-xl p-3 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-yellow-900/80 to-stone-950 border border-yellow-400/50 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5 text-yellow-300" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-amber-100 flex items-center gap-2">
                <span>Écurie des Montures Maudites</span>
                <span className="text-[10px] font-sans px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-500/40 text-amber-200">
                  +{(stats.mountPower || 0)} PR
                </span>
              </div>
              <p className="text-xs text-stone-400 truncate">
                {(state.mounts || []).length}/3 créatures domptées • Loup de Cendre, Destrier d’Os & Wyrm d’Obsidienne
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-400 shrink-0" />
        </button>

        {/* 4. Héros, Entraînement & Forge Maudite (Tiwar + FallenSouls) */}
        <button
          type="button"
          onClick={() => onNavigate('hero')}
          className="w-full tiwar-menu-row rounded-xl p-3 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-orange-900/80 to-stone-950 border border-orange-400/50 flex items-center justify-center shrink-0">
              <Hammer className="w-5 h-5 text-orange-300" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-amber-100 flex items-center gap-2">
                <span>Héros, Entraînement & Forge</span>
                {state.inventory.length > 0 && (
                  <span className="text-[10px] font-sans px-1.5 py-0.5 rounded bg-stone-800 border border-amber-500/40 text-amber-300">
                    Sac : {state.inventory.length}
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-400 truncate">
                {equippedCount}/8 reliques • Panoplies Titans ({stats.activeSets.length}) • Gemmes & Forge +15
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-400 shrink-0" />
        </button>

        {/* 5. Colisée des Titans & Fosse sans Fond */}
        <button
          type="button"
          onClick={() => onNavigate('coliseum')}
          className="w-full tiwar-menu-row rounded-xl p-3 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-rose-950 to-stone-950 border border-rose-400/50 flex items-center justify-center shrink-0">
              <Skull className="w-5 h-5 text-rose-300" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-amber-100">
                Colisée des Titans & Fosse sans Fond
              </div>
              <p className="text-xs text-stone-400 truncate">
                Boss Mondial Malakor & Caverne Étage {state.pitFloor} (Butin Légendaire)
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-400 shrink-0" />
        </button>

        {/* 6. Citadelle d'Obsidienne (FallenSouls Stronghold) */}
        <button
          type="button"
          onClick={() => onNavigate('citadel')}
          className="w-full tiwar-menu-row rounded-xl p-3 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-emerald-950 to-stone-950 border border-emerald-400/50 flex items-center justify-center shrink-0">
              <Castle className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-amber-100 flex items-center gap-2">
                <span>Citadelle d’Obsidienne</span>
                <span className="text-[10px] font-sans px-1.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-500/40 text-emerald-200">
                  +{Math.floor(state.citadelStoredSilver)} 🪙
                </span>
              </div>
              <p className="text-xs text-stone-400 truncate">
                5 Bâtiments actifs • Production passive & Pillages de Bastions rivaux
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-400 shrink-0" />
        </button>

        {/* 7. Clan de Guerre, Quêtes & Taverne */}
        <button
          type="button"
          onClick={() => onNavigate('clan')}
          className="w-full tiwar-menu-row rounded-xl p-3 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-sky-950 to-stone-950 border border-sky-400/50 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 text-sky-300" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm sm:text-base text-amber-100 flex items-center gap-2">
                <span>Clan de Guerre, Quêtes & Taverne</span>
                {claimableQuests > 0 && (
                  <span className="text-[10px] font-sans px-1.5 py-0.5 rounded-full bg-red-600 text-white font-bold">
                    {claimableQuests} Récompense{claimableQuests > 1 ? 's' : ''} !
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-400 truncate">
                Clan [{state.clanTag}] {state.clanName} (Niv.{state.clanLevel}) • Quêtes & Chat en direct
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-400 shrink-0" />
        </button>
      </div>

      {/* Live Tavern Preview (Overmobile world chat vibe) */}
      <div className="obsidian-panel rounded-xl p-3">
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5" /> Taverne du Sanctuaire (En direct)
          </div>
          <button
            type="button"
            onClick={() => onNavigate('clan')}
            className="text-[11px] text-amber-400 hover:underline cursor-pointer"
          >
            Ouvrir le Chat →
          </button>
        </div>
        <div className="space-y-1.5">
          {state.chatLog.slice(0, 3).map((m) => (
            <div
              key={m.id}
              className={`text-xs px-2.5 py-1.5 rounded bg-black/45 border ${
                m.highlight ? 'border-red-500/40 text-amber-200' : 'border-stone-800/80 text-stone-300'
              }`}
            >
              <span className="text-[10px] px-1 py-0.2 rounded bg-amber-950/80 text-amber-300 mr-1.5 font-semibold">
                {m.badge}
              </span>
              <span className="font-bold text-amber-100 mr-1.5">{m.sender} :</span>
              <span>{m.text}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
