import React from 'react';
import { CAMPAIGN_CHAPTERS } from '../data/content';
import { ComputedStats, GameSaveState, NavTab } from '../types/game';
import { ChevronRight, Flame, ScrollText, Skull, Swords } from 'lucide-react';
import { KingdomAnnouncements } from './KingdomAnnouncements';

interface SanctuaryHubProps {
  state: GameSaveState;
  stats: ComputedStats;
  onNavigate: (tab: NavTab) => void;
  onHarvestCitadel: () => void;
}

export const SanctuaryHub: React.FC<SanctuaryHubProps> = ({
  state,
  onNavigate,
}) => {
  const allStages = CAMPAIGN_CHAPTERS.flatMap((c) => c.stages);
  const nextStage =
    allStages.find((s) => !state.clearedStages.includes(s.id)) ||
    allStages[allStages.length - 1];

  const currentChapter =
    CAMPAIGN_CHAPTERS.find((c) => c.id === nextStage.chapterId) ||
    CAMPAIGN_CHAPTERS[0];

  const clearedCount = state.clearedStages.length;
  const totalStages = allStages.length;
  const campaignPct = Math.min(100, Math.round((clearedCount / totalStages) * 100));

  const bossHpPct = Math.max(
    1,
    Math.round((state.worldBossHp / state.worldBossMaxHp) * 100)
  );

  return (
    <div className="space-y-3">
      {/* Annonces officielles du royaume (publiées par l'Administration) */}
      <KingdomAnnouncements />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {/* 1. MODE HISTOIRE — CHRONIQUES DES TITANS */}
      <section className="obsidian-panel rounded-xl overflow-hidden flex flex-col justify-between">
        <div className="relative h-40 sm:h-48 w-full overflow-hidden">
          <img
            src="./assets/sanctuary-banner.jpg"
            alt="Mode Histoire — Chroniques de S-Gravare"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0a10] via-[#0d0a10]/45 to-black/25" />

          <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/80 border border-amber-500/45 text-[10px] uppercase tracking-wider text-amber-300 font-bold">
              <ScrollText className="w-3 h-3 text-amber-400" />
              Mode Histoire
            </span>
            <span className="px-2 py-0.5 rounded-full bg-amber-950/85 border border-amber-500/40 text-[10px] font-bold text-amber-200">
              Acte {currentChapter.id} / {CAMPAIGN_CHAPTERS.length}
            </span>
          </div>

          <div className="absolute bottom-2.5 left-3 right-3">
            <div className="text-[11px] text-amber-300/90 font-semibold truncate">
              {currentChapter.title}
            </div>
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-amber-100 leading-tight truncate">
              {nextStage.name}
            </h2>
          </div>
        </div>

        <div className="p-3.5 space-y-3 bg-[#110c14]/90 border-t border-amber-700/25">
          <p className="text-xs text-stone-300 line-clamp-2 leading-relaxed">
            {nextStage.subtitle}
          </p>

          {/* Story Progress Bar */}
          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-stone-400">
                Progression :{' '}
                <strong className="text-amber-200">
                  {clearedCount}/{totalStages} étapes
                </strong>
              </span>
              <span className="text-amber-300 font-semibold">
                ⚡ {nextStage.energyCost} Énergie • PR {nextStage.recommendedPower}
              </span>
            </div>
            <div className="w-full h-2 bg-black/85 rounded-full overflow-hidden border border-amber-900/50">
              <div
                className="h-full bg-gradient-to-r from-amber-600 via-amber-400 to-yellow-200 transition-all duration-300"
                style={{ width: `${campaignPct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('campaign')}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl crimson-btn font-display font-bold text-xs sm:text-sm uppercase tracking-wider text-amber-100 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Swords className="w-4 h-4 text-amber-300" />
            <span>Continuer l’Histoire</span>
            <ChevronRight className="w-4 h-4 text-amber-300" />
          </button>
        </div>
      </section>

      {/* 2. BOSS MONDIAL — EMPEREUR MALAKOR */}
      <section className="obsidian-panel rounded-xl overflow-hidden flex flex-col justify-between">
        <div className="relative h-40 sm:h-48 w-full overflow-hidden">
          <img
            src="./assets/titan-malakor.jpg"
            alt="Boss Mondial — Empereur Malakor"
            className="w-full h-full object-cover object-top"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0a10] via-[#0d0a10]/45 to-black/25" />

          <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-950/90 border border-red-500/50 text-[10px] uppercase tracking-wider text-red-200 font-bold">
              <Flame className="w-3 h-3 text-red-400" />
              Boss Mondial
            </span>
            <span className="px-2 py-0.5 rounded-full bg-black/85 border border-red-500/45 text-[10px] font-bold text-amber-300">
              PV {bossHpPct}%
            </span>
          </div>

          <div className="absolute bottom-2.5 left-3 right-3">
            <div className="text-[11px] text-red-300/90 font-semibold">
              Raid Souverain de S-Gravare
            </div>
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-amber-100 leading-tight">
              Empereur Malakor
            </h2>
          </div>
        </div>

        <div className="p-3.5 space-y-3 bg-[#130b11]/90 border-t border-red-800/30">
          <p className="text-xs text-stone-300 leading-relaxed">
            Unissez votre puissance pour briser l’Archonte du Soleil Noir et obtenir de l’Argent Noir, des Rubis et des reliques légendaires.
          </p>

          {/* World Boss HP Bar */}
          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-red-300 font-semibold">
                ❤️ {state.worldBossHp.toLocaleString('fr-FR')} /{' '}
                {state.worldBossMaxHp.toLocaleString('fr-FR')}
              </span>
              <span className="text-stone-400">
                Dégâts infligés :{' '}
                <strong className="text-amber-200">
                  {state.worldBossTotalDmgDealt.toLocaleString('fr-FR')}
                </strong>
              </span>
            </div>
            <div className="w-full h-2 bg-black/85 rounded-full overflow-hidden border border-red-900/60">
              <div
                className="h-full bg-gradient-to-r from-red-700 via-red-500 to-amber-400 transition-all duration-300"
                style={{ width: `${bossHpPct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('worldboss')}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl gold-btn font-display font-bold text-xs sm:text-sm uppercase tracking-wider text-amber-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Skull className="w-4 h-4" />
            <span>Attaquer le Boss Mondial</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </section>
      </div>
    </div>
  );
};
