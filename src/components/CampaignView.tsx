import React, { useState } from 'react';
import { CAMPAIGN_CHAPTERS, RARITY_META } from '../data/content';
import { CampaignStage, ComputedStats, GameSaveState } from '../types/game';
import { CheckCircle2, Flame, Lock, ScrollText, Skull, Swords, Zap } from 'lucide-react';

interface CampaignViewProps {
  state: GameSaveState;
  stats: ComputedStats;
  onStartStage: (stage: CampaignStage, nightmare: boolean) => void;
}

export const CampaignView: React.FC<CampaignViewProps> = ({
  state,
  stats,
  onStartStage,
}) => {
  const [selectedAct, setSelectedAct] = useState<number>(() => {
    for (const ch of CAMPAIGN_CHAPTERS) {
      if (ch.stages.some((s) => !state.clearedStages.includes(s.id))) {
        return ch.id;
      }
    }
    return 1;
  });
  const [nightmareMode, setNightmareMode] = useState(false);

  const chapter =
    CAMPAIGN_CHAPTERS.find((c) => c.id === selectedAct) || CAMPAIGN_CHAPTERS[0];

  const isStageUnlocked = (stage: CampaignStage): boolean => {
    const allStages = CAMPAIGN_CHAPTERS.flatMap((c) => c.stages);
    const idx = allStages.findIndex((s) => s.id === stage.id);
    if (idx <= 0) return true;
    return state.clearedStages.includes(allStages[idx - 1].id);
  };

  return (
    <div className="space-y-3">
      {/* Act Selector Tabs */}
      <div className="obsidian-panel rounded-xl p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <ScrollText className="w-5 h-5 text-amber-400" />
            <h2 className="text-base sm:text-lg font-extrabold text-amber-100">
              Chroniques de la Couronne Brisée
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setNightmareMode(!nightmareMode)}
            className={`px-3 py-1 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition cursor-pointer ${
              nightmareMode
                ? 'bg-red-950/90 border-red-400 text-red-200 shadow-[0_0_12px_rgba(239,68,68,0.3)]'
                : 'bg-black/50 border-stone-700 text-stone-300 hover:border-amber-500/50'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-red-400" />
            {nightmareMode ? 'Mode Cauchemar ACTIF (x1.8 Butin)' : 'Activer Mode Cauchemar'}
          </button>
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {CAMPAIGN_CHAPTERS.map((ch) => {
            const firstStageUnlocked = isStageUnlocked(ch.stages[0]);
            const completedAll = ch.stages.every((s) =>
              state.clearedStages.includes(s.id)
            );
            const active = selectedAct === ch.id;

            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setSelectedAct(ch.id)}
                className={`py-2 px-1.5 rounded-lg border text-center transition cursor-pointer ${
                  active
                    ? 'bg-amber-950/60 border-amber-400 text-amber-100'
                    : firstStageUnlocked
                    ? 'bg-black/45 border-stone-700/70 text-stone-300 hover:border-amber-600/50'
                    : 'bg-black/25 border-stone-800/60 text-stone-500'
                }`}
              >
                <div className="font-display font-bold text-xs">Acte {ch.id}</div>
                <div className="text-[10px] mt-0.5 flex items-center justify-center gap-1">
                  {completedAll ? (
                    <span className="text-emerald-400">✓ Conquis</span>
                  ) : firstStageUnlocked ? (
                    <span className="text-amber-400">Ouvert</span>
                  ) : (
                    <span className="flex items-center gap-0.5">
                      <Lock className="w-2.5 h-2.5" /> Verrouillé
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Chapter Banner & Story Synopsis */}
      <div className="obsidian-panel rounded-xl overflow-hidden">
        <div className="p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4 bg-gradient-to-r from-[#1c131d] via-[#130e16] to-red-950/35">
          <img
            src={chapter.bossPortrait}
            alt={chapter.bossName}
            className="w-20 h-20 rounded-xl object-cover object-top border-2 border-amber-500/60 shrink-0"
          />
          <div className="flex-1">
            <div className="text-[11px] uppercase tracking-wider text-amber-400 font-bold">
              {chapter.region} • Boss d’Acte : {chapter.bossName}
            </div>
            <h3 className="text-lg font-extrabold text-amber-100 mt-0.5">{chapter.title}</h3>
            <p className="text-xs text-stone-300 mt-1 leading-relaxed">{chapter.synopsis}</p>
          </div>
        </div>
      </div>

      {/* Stages List */}
      <div className="space-y-2.5">
        {chapter.stages.map((st) => {
          const unlocked = isStageUnlocked(st);
          const cleared = state.clearedStages.includes(st.id);
          const nightmareCleared = state.nightmareClearedStages.includes(st.id);
          const canPlayNightmare = nightmareMode && cleared;
          const isBossStage = st.enemies.some((e) => e.isBoss);

          const recPower = canPlayNightmare
            ? Math.round(st.recommendedPower * 1.65)
            : st.recommendedPower;
          const rewardMult = canPlayNightmare ? 1.8 : 1.0;

          return (
            <div
              key={st.id}
              className={`obsidian-card rounded-xl p-3.5 border ${
                !unlocked
                  ? 'opacity-55 border-stone-800'
                  : isBossStage
                  ? 'border-red-500/50'
                  : 'border-amber-700/30'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {isBossStage && (
                      <span className="px-2 py-0.5 rounded bg-red-700 text-white text-[10px] font-extrabold uppercase flex items-center gap-1">
                        <Skull className="w-3 h-3" /> Boss Titan
                      </span>
                    )}
                    <h4 className="font-display font-bold text-sm sm:text-base text-amber-100">
                      {st.name}
                    </h4>
                    {cleared && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Terminé
                        {nightmareCleared ? ' (Cauchemar ✓)' : ''}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-400">{st.subtitle}</p>

                  {/* Rewards Preview */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1 text-[11px]">
                    <span
                      className={`font-semibold ${
                        stats.power >= recPower ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      ⚔️ Conseillé : {recPower}
                    </span>
                    <span className="text-stone-300">
                      ✨ +{Math.round(st.rewards.xp * rewardMult)} EXP
                    </span>
                    <span className="text-stone-200">
                      🪙 +{Math.round(st.rewards.silver * rewardMult)}
                    </span>
                    <span className="text-red-400">
                      ♦️ +{Math.round(st.rewards.rubies * rewardMult)}
                    </span>
                    <span className="text-purple-300">
                      🔮 +{Math.round(st.rewards.soulShards * rewardMult)}
                    </span>
                    {st.rewards.guaranteedRarity && (
                      <span
                        className={`font-bold ${
                          RARITY_META[st.rewards.guaranteedRarity].colorClass
                        }`}
                      >
                        🎁 {RARITY_META[st.rewards.guaranteedRarity].label} garanti
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!unlocked || (nightmareMode && !cleared)}
                    onClick={() => onStartStage(st, canPlayNightmare)}
                    className={`px-4 py-2 rounded-xl font-display font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 ${
                      !unlocked || (nightmareMode && !cleared)
                        ? 'bg-stone-900 border border-stone-700 text-stone-500 cursor-not-allowed'
                        : isBossStage
                        ? 'crimson-btn text-amber-100 cursor-pointer'
                        : 'gold-btn text-amber-50 cursor-pointer'
                    }`}
                  >
                    <Swords className="w-4 h-4" />
                    <span>{canPlayNightmare ? 'Cauchemar' : 'Combattre'}</span>
                    <span className="ml-1 px-1.5 py-0.5 rounded bg-black/40 text-[10px] flex items-center gap-0.5">
                      <Zap className="w-2.5 h-2.5 text-amber-300" />
                      {st.energyCost}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
