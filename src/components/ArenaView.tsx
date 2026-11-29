import React, { useMemo, useState } from 'react';
import { STATIC_LEADERBOARD, generateArenaRivals } from '../data/content';
import { ARENA_RANKS, CLASSES, LINEAGES, getArenaRank } from '../data/loreAndClasses';
import { ArenaRival, ComputedStats, GameSaveState } from '../types/game';
import { Crown, RefreshCw, Swords, Trophy, Zap } from 'lucide-react';

interface ArenaViewProps {
  state: GameSaveState;
  stats: ComputedStats;
  onFightRival: (rival: ArenaRival) => void;
}

export const ArenaView: React.FC<ArenaViewProps> = ({
  state,
  stats,
  onFightRival,
}) => {
  const [subTab, setSubTab] = useState<'duels' | 'ranking'>('duels');
  const [refreshSeed, setRefreshSeed] = useState(0);

  const rivals = useMemo(
    () => generateArenaRivals(state.level, stats.power),
    [state.level, stats.power, refreshSeed]
  );

  const currentRank = getArenaRank(state.honor);
  const nextRank = ARENA_RANKS.find((r) => r.minHonor > state.honor);

  const combinedLeaderboard = useMemo(() => {
    const list = [
      ...STATIC_LEADERBOARD.map((e) => ({ ...e, isPlayer: false })),
      {
        rank: 0,
        name: state.heroName,
        clan: state.clanTag || 'SOLO',
        title: currentRank.title,
        honor: state.honor,
        power: stats.power,
        isPlayer: true,
      },
    ].sort((a, b) => b.honor - a.honor);

    return list.map((entry, i) => ({ ...entry, rank: i + 1 }));
  }, [state.heroName, state.clanTag, state.honor, stats.power, currentRank.title]);

  return (
    <div className="space-y-3">
      {/* Arena Header Banner */}
      <div className="obsidian-panel rounded-xl p-4 bg-gradient-to-r from-red-950/60 via-[#17111a] to-amber-950/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-red-400 font-bold flex items-center gap-1.5">
              <Swords className="w-3.5 h-3.5" /> Colisée JcJ de Khar-Vael (Style Tiwar / Mrush)
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-amber-100 mt-0.5">
              Arène Sanglante — {currentRank.badge} {currentRank.title}
            </h2>
            <p className="text-xs text-stone-300 mt-1">
              Honneur : <span className="text-amber-300 font-bold">{state.honor}</span>
              {nextRank && (
                <span>
                  {' '}
                  • Prochain rang ({nextRank.title}) à {nextRank.minHonor} Honneur
                </span>
              )}{' '}
              • Bonus actif : <span className="text-emerald-300">+{currentRank.bonusAtkPct}% Force</span>
            </p>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSubTab('duels')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                subTab === 'duels'
                  ? 'crimson-btn text-amber-100'
                  : 'bg-black/50 border-stone-700 text-stone-300'
              }`}
            >
              ⚔️ Adversaires
            </button>
            <button
              type="button"
              onClick={() => setSubTab('ranking')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 cursor-pointer ${
                subTab === 'ranking'
                  ? 'gold-btn text-amber-50'
                  : 'bg-black/50 border-stone-700 text-stone-300'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" /> Classement
            </button>
          </div>
        </div>
      </div>

      {subTab === 'duels' ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs text-stone-300">
              Série actuelle :{' '}
              <strong className="text-amber-300">{state.arenaStreak} victoires</strong> (Total :{' '}
              {state.arenaWins})
            </span>
            <button
              type="button"
              onClick={() => setRefreshSeed((s) => s + 1)}
              className="px-3 py-1 rounded-lg obsidian-card text-xs text-amber-300 hover:text-amber-100 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Nouveaux Rivaux
            </button>
          </div>

          {rivals.map((rv, index) => {
            const lin = LINEAGES[rv.lineage];
            const cls = CLASSES[rv.classId];
            const difficultyLabel =
              index === 0 ? 'Cible Abordable' : index === 1 ? 'Duel Équilibré' : 'Défi Élite';
            const diffBadgeColor =
              index === 0
                ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500/40'
                : index === 1
                ? 'bg-amber-950/90 text-amber-300 border-amber-500/40'
                : 'bg-red-950/90 text-red-300 border-red-500/40';

            return (
              <div
                key={rv.id}
                className="obsidian-card rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={lin.portrait}
                    alt={rv.name}
                    className="w-14 h-14 rounded-xl object-cover object-top border border-amber-500/50 shrink-0"
                  />
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-stone-800 text-amber-300">
                        [{rv.clanTag}]
                      </span>
                      <span className="font-display font-bold text-sm sm:text-base text-amber-100">
                        {rv.name}
                      </span>
                      <span className={`text-[10px] px-2 py-0.5 rounded border ${diffBadgeColor}`}>
                        {difficultyLabel}
                      </span>
                    </div>
                    <div className="text-xs text-stone-400 mt-0.5">
                      Niv.{rv.level} • {lin.name} • {cls.name}
                    </div>
                    <div className="flex flex-wrap gap-3 mt-1 text-[11px]">
                      <span className="text-amber-300 font-bold">⚔️ Puissance {rv.power}</span>
                      <span className="text-stone-200">🪙 +{rv.silverReward}</span>
                      <span className="text-amber-400">🏆 +{rv.honorReward} Honneur</span>
                      <span className="text-red-400">♦️ +6 Rubis</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onFightRival(rv)}
                  className="px-4 py-2.5 rounded-xl crimson-btn font-display font-bold text-xs uppercase tracking-wider text-amber-100 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Swords className="w-4 h-4" /> Attaquer
                  <span className="px-1.5 py-0.5 rounded bg-black/40 text-[10px] flex items-center gap-0.5">
                    <Zap className="w-2.5 h-2.5 text-amber-300" />4
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        /* Leaderboard Table */
        <div className="obsidian-panel rounded-xl p-3 space-y-1.5">
          {combinedLeaderboard.map((row) => (
            <div
              key={`${row.name}_${row.rank}`}
              className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                row.isPlayer
                  ? 'bg-amber-950/45 border-amber-400 text-amber-100'
                  : 'bg-black/45 border-stone-800 text-stone-300'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-7 h-7 rounded-md flex items-center justify-center font-display font-bold ${
                    row.rank === 1
                      ? 'bg-amber-500 text-black'
                      : row.rank <= 3
                      ? 'bg-amber-900/80 text-amber-200'
                      : 'bg-stone-900 text-stone-400'
                  }`}
                >
                  #{row.rank}
                </span>
                <div className="min-w-0">
                  <div className="font-bold truncate flex items-center gap-1.5">
                    <span className="text-amber-400">[{row.clan}]</span>
                    <span>{row.name}</span>
                    {row.isPlayer && (
                      <span className="text-[10px] px-1.5 rounded bg-amber-500/20 text-amber-300">
                        VOUS
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-stone-400">{row.title}</div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="font-bold text-amber-300">🏆 {row.honor} Honneur</div>
                <div className="text-[10px] text-stone-400">⚔️ {row.power} PR</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
