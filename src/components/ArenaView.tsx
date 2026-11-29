import React, { useEffect, useMemo, useState } from 'react';
import { STATIC_LEADERBOARD, generateArenaRivals } from '../data/content';
import {
  ARENA_RANKS,
  CLASSES,
  LINEAGES,
  getArenaRank,
  getHeroPortrait,
  normalizeLineageId,
} from '../data/loreAndClasses';
import { fetchOnlineArenaPlayers } from '../lib/supabaseCloud';
import { ArenaRival, ComputedStats, DefenseLogEntry, GameSaveState } from '../types/game';
import { Crown, Flame, RefreshCw, ShieldAlert, Sparkles, Swords, Trophy, Zap } from 'lucide-react';

interface ArenaViewProps {
  state: GameSaveState;
  stats: ComputedStats;
  onFightRival: (rival: ArenaRival) => void;
  onRevengeLog: (entry: DefenseLogEntry) => void;
  onChallengeThrone: () => void;
  onClaimThroneRubies: () => void;
}

export const ArenaView: React.FC<ArenaViewProps> = ({
  state,
  stats,
  onFightRival,
  onRevengeLog,
  onChallengeThrone,
  onClaimThroneRubies,
}) => {
  const [subTab, setSubTab] = useState<'duels' | 'throne' | 'revenge' | 'ranking'>('duels');
  const [refreshSeed, setRefreshSeed] = useState(0);
  const [onlinePlayers, setOnlinePlayers] = useState<ArenaRival[]>([]);

  useEffect(() => {
    fetchOnlineArenaPlayers().then((players) => {
      if (players.length > 0) setOnlinePlayers(players);
    });
  }, [refreshSeed]);

  const rivals = useMemo(() => {
    const generated = generateArenaRivals(state.level, stats.power);
    if (onlinePlayers.length > 0) {
      return [...onlinePlayers.slice(0, 2), generated[1]];
    }
    return generated;
  }, [state.level, stats.power, refreshSeed, onlinePlayers]);

  const currentRank = getArenaRank(state.honor);
  const nextRank = ARENA_RANKS.find((r) => r.minHonor > state.honor);
  const unrevengedCount = (state.defenseLogs || []).filter((d) => !d.revenged).length;

  const combinedLeaderboard = useMemo(() => {
    const onlineRows = onlinePlayers.map((p) => ({
      rank: 0,
      name: p.name,
      clan: p.clanTag,
      title: 'Joueur Cloud',
      honor: Math.round(p.power * 0.25),
      power: p.power,
      isPlayer: false,
    }));

    const list = [
      ...STATIC_LEADERBOARD.map((e) => ({ ...e, isPlayer: false })),
      ...onlineRows,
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
  }, [state.heroName, state.clanTag, state.honor, stats.power, currentRank.title, onlinePlayers]);

  return (
    <div className="space-y-3">
      {/* Arena Header & Sub-Tabs */}
      <div className="obsidian-panel rounded-xl p-4 bg-gradient-to-r from-red-950/60 via-[#17111a] to-amber-950/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-red-400 font-bold flex items-center gap-1.5">
              <Swords className="w-3.5 h-3.5" /> Arène Sanglante & Trône d’Obsidienne
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-amber-100 mt-0.5">
              {currentRank.badge} {currentRank.title} ({state.honor} Honneur)
            </h2>
            <p className="text-xs text-stone-300 mt-0.5">
              {nextRank
                ? `Prochain rang : ${nextRank.title} (${nextRank.minHonor} Honneur)`
                : 'Rang Suprême atteint !'}{' '}
              • Bonus : <span className="text-emerald-300">+{currentRank.bonusAtkPct}% Force</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mt-3 pt-3 border-t border-amber-700/25">
          <button
            type="button"
            onClick={() => setSubTab('duels')}
            className={`py-2 px-2.5 rounded-lg text-xs font-bold border cursor-pointer ${
              subTab === 'duels'
                ? 'crimson-btn text-amber-100'
                : 'bg-black/50 border-stone-700 text-stone-300'
            }`}
          >
            ⚔️ Duels Arène
          </button>

          <button
            type="button"
            onClick={() => setSubTab('throne')}
            className={`py-2 px-2.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer ${
              subTab === 'throne'
                ? 'gold-btn text-amber-50'
                : 'bg-black/50 border-stone-700 text-amber-200'
            }`}
          >
            <Crown className="w-3.5 h-3.5" /> Roi du Trône
          </button>

          <button
            type="button"
            onClick={() => setSubTab('revenge')}
            className={`py-2 px-2.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer ${
              subTab === 'revenge'
                ? 'crimson-btn text-amber-100'
                : 'bg-black/50 border-stone-700 text-stone-300'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-red-400" /> Vengeance
            {unrevengedCount > 0 && (
              <span className="px-1.5 rounded-full bg-red-600 text-white text-[10px]">
                {unrevengedCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSubTab('ranking')}
            className={`py-2 px-2.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer ${
              subTab === 'ranking'
                ? 'gold-btn text-amber-50'
                : 'bg-black/50 border-stone-700 text-stone-300'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" /> Classement
          </button>
        </div>
      </div>

      {/* SUBTAB 1: ARENA DUELS */}
      {subTab === 'duels' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs text-stone-300">
              Série : <strong className="text-amber-300">{state.arenaStreak} victoires</strong>{' '}
              (Total : {state.arenaWins})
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
            const lin = LINEAGES[normalizeLineageId(rv.lineage)];
            const rivalPortrait = getHeroPortrait(rv.lineage, rv.gender);
            const cls = CLASSES[rv.classId] || CLASSES.executeur;
            const difficultyLabel = rv.cloudUserId
              ? '🌐 Joueur En Ligne'
              : index === 0
              ? 'Cible Abordable'
              : index === 1
              ? 'Duel Équilibré'
              : 'Défi Élite';

            return (
              <div
                key={rv.id}
                className="obsidian-card rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={rivalPortrait}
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
                      <span className="text-[10px] px-2 py-0.5 rounded bg-amber-950/90 border border-amber-500/40 text-amber-200">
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
      )}

      {/* SUBTAB 2: LE TRÔNE D'OBSIDIENNE ("KING OF THE HILL") */}
      {subTab === 'throne' && (
        <div className="obsidian-panel rounded-xl overflow-hidden border border-amber-500/50">
          <div className="relative h-44 sm:h-52">
            <img
              src="./assets/throne-banner.jpg"
              alt="Le Trône d'Obsidienne"
              className="w-full h-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0d0a10] via-[#0d0a10]/45 to-transparent" />
            <div className="absolute bottom-3 left-4 right-4">
              <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-extrabold uppercase">
                <Crown className="w-3 h-3" /> Souveraineté de la Couronne d’Obsidienne
              </div>
              <h3 className="text-xl font-extrabold text-amber-100 mt-1">
                Le Trône d’Obsidienne
              </h3>
              <p className="text-xs text-stone-200">
                Occupez le Trône pour recevoir <strong>+10% Force/PV</strong> et générer des{' '}
                <strong className="text-red-400">♦️ Rubis d’Obsidienne chaque minute</strong> !
              </p>
            </div>
          </div>

          <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-stone-400 uppercase tracking-wider font-bold">
                Tenant actuel du Trône :
              </div>
              <div className="text-base sm:text-lg font-display font-extrabold text-amber-200 mt-0.5">
                {state.isThroneKing
                  ? `👑 VOUS ([${state.clanTag}] ${state.heroName})`
                  : `👑 [${state.throneKingClan}] ${state.throneKingName}`}
              </div>
              <div className="text-xs text-stone-300 mt-0.5">
                Puissance Royale :{' '}
                <strong className="text-amber-300">
                  {state.isThroneKing ? stats.power : state.throneKingPower} PR
                </strong>
              </div>
            </div>

            {state.isThroneKing ? (
              <button
                type="button"
                onClick={onClaimThroneRubies}
                className="px-5 py-2.5 rounded-xl gold-btn font-display font-bold text-xs uppercase text-amber-50 flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" /> Récolter Tribut (+
                {Math.floor(state.throneStoredRubies)} ♦️ Rubis)
              </button>
            ) : (
              <button
                type="button"
                onClick={onChallengeThrone}
                className="px-5 py-2.5 rounded-xl crimson-btn font-display font-bold text-xs uppercase text-amber-100 flex items-center gap-1.5 cursor-pointer"
              >
                <Swords className="w-4 h-4" /> Usurper le Trône (⚡ 6)
              </button>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: DEFENSE LOGS & REVENGE */}
      {subTab === 'revenge' && (
        <div className="obsidian-panel rounded-xl p-4 space-y-2.5">
          <h3 className="text-sm font-bold uppercase tracking-wider text-red-400">
            🩸 Journal des Assauts Subis — Vengeance (Butin x1.5 !)
          </h3>
          {(state.defenseLogs || []).length === 0 ? (
            <p className="text-xs text-stone-400 py-4 text-center">
              Aucun rival n’a osé vous attaquer récemment.
            </p>
          ) : (
            state.defenseLogs.map((log) => (
              <div
                key={log.id}
                className="obsidian-card rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="font-display font-bold text-sm text-amber-100">
                    [{log.attackerClan}] {log.attackerName}{' '}
                    <span className="text-xs font-sans text-stone-400">
                      (Niv.{log.attackerLevel} • ⚔️ {log.attackerPower} PR)
                    </span>
                  </div>
                  <div className="text-xs text-stone-400 mt-0.5">
                    {log.timestamp} —{' '}
                    {log.wonDefense ? (
                      <span className="text-emerald-400">Votre défense a repoussé l’assaut !</span>
                    ) : (
                      <span className="text-red-300">
                        A brisé votre garde ! Vengez votre honneur pour récupérer +50% de butin !
                      </span>
                    )}
                  </div>
                </div>

                {log.revenged ? (
                  <span className="text-xs text-emerald-400 font-bold">✓ Vengé</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onRevengeLog(log)}
                    className="px-4 py-2 rounded-xl crimson-btn text-xs font-bold text-amber-100 shrink-0 cursor-pointer"
                  >
                    ⚔️ Se Venger (Butin x1.5)
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* SUBTAB 4: LEADERBOARD */}
      {subTab === 'ranking' && (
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
