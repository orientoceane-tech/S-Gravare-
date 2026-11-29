import React from 'react';
import { WAR_MOUNTS } from '../data/content';
import { getMountEffectiveStats } from '../engine/statsAndCombat';
import { GameSaveState } from '../types/game';
import { ArrowUpCircle, Check, Flame, Sparkles } from 'lucide-react';

interface MountsViewProps {
  state: GameSaveState;
  onUnlockMount: (mountId: string) => void;
  onSelectMount: (mountId: string) => void;
  onFeedMount: (mountId: string) => void;
  onAscendMount: (mountId: string) => void;
}

export const MountsView: React.FC<MountsViewProps> = ({
  state,
  onUnlockMount,
  onSelectMount,
  onFeedMount,
  onAscendMount,
}) => {
  return (
    <div className="space-y-3">
      <div className="obsidian-panel rounded-xl p-4 bg-gradient-to-r from-amber-950/45 via-[#161019] to-red-950/35">
        <div className="text-[11px] uppercase tracking-wider text-amber-400 font-bold">
          🐉 Écurie de Guerre (Système FallenSouls & Mrush)
        </div>
        <h2 className="text-lg sm:text-xl font-extrabold text-amber-100 mt-0.5">
          Montures Maudites de S-Gravare
        </h2>
        <p className="text-xs text-stone-300 mt-1">
          Domptez des créatures mythiques, nourrissez-les en Argent et éveillez leurs étoiles d’âme. Les bonus de votre monture active s’ajoutent directement aux statistiques de votre Héros !
        </p>
      </div>

      <div className="space-y-3">
        {WAR_MOUNTS.map((mDef) => {
          const owned = (state.mounts || []).find((m) => m.id === mDef.id);
          const isEquipped = state.activeMountId === mDef.id;
          const eff = owned
            ? getMountEffectiveStats(owned)
            : {
                atk: mDef.baseAtkBonus,
                hp: mDef.baseHpBonus,
                def: mDef.baseDefBonus,
                crit: mDef.baseCritBonus,
                power: Math.round(
                  mDef.baseAtkBonus * 3.2 +
                    mDef.baseHpBonus * 0.35 +
                    mDef.baseDefBonus * 2.5 +
                    mDef.baseCritBonus * 8
                ),
              };

          const feedCost = owned ? Math.round(150 * Math.pow(1.3, owned.level - 1)) : 0;
          const starCost = owned ? owned.stars * 35 : 0;
          const canUnlock =
            state.soulShards >= mDef.unlockShardCost &&
            state.rubies >= mDef.unlockRubyCost;

          return (
            <div
              key={mDef.id}
              className={`obsidian-panel rounded-xl overflow-hidden border ${
                isEquipped
                  ? 'border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.22)]'
                  : 'border-amber-700/30'
              }`}
            >
              <div className="grid grid-cols-1 md:grid-cols-12">
                <div className="md:col-span-5 relative h-44 md:h-auto bg-black">
                  <img
                    src={mDef.portrait}
                    alt={mDef.name}
                    className="w-full h-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent md:bg-gradient-to-r md:from-transparent md:to-[#130f17]" />
                  {isEquipped && (
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-extrabold uppercase flex items-center gap-1">
                      <Check className="w-3 h-3" /> Monture Active
                    </span>
                  )}
                </div>

                <div className="md:col-span-7 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] uppercase tracking-wider text-amber-400 font-bold">
                        {mDef.title}
                      </span>
                      {owned && (
                        <span className="text-xs font-bold text-amber-400">
                          Niv.{owned.level} • {'★'.repeat(owned.stars)}
                          <span className="text-stone-600">
                            {'★'.repeat(5 - owned.stars)}
                          </span>
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-extrabold text-amber-100 mt-0.5">
                      {mDef.name}
                    </h3>
                    <p className="text-xs text-stone-300 mt-1">{mDef.lore}</p>
                    <div className="text-[11px] text-amber-300/90 mt-1.5 font-semibold">
                      ✨ {mDef.passiveDesc}
                    </div>

                    {/* Stat Bonuses */}
                    <div className="flex flex-wrap gap-3 mt-2.5 p-2 rounded-lg bg-black/45 border border-stone-800 text-xs font-semibold">
                      <span className="text-red-300">⚔️ +{eff.atk} Force</span>
                      <span className="text-emerald-300">❤️ +{eff.hp} PV</span>
                      <span className="text-sky-300">🛡️ +{eff.def} Armure</span>
                      <span className="text-amber-300">💥 +{eff.crit}% Crit</span>
                      <span className="text-yellow-300 ml-auto">+{eff.power} PR</span>
                    </div>
                  </div>

                  {!owned ? (
                    <button
                      type="button"
                      disabled={!canUnlock}
                      onClick={() => onUnlockMount(mDef.id)}
                      className={`w-full py-2.5 rounded-xl font-display font-bold text-xs uppercase tracking-wider ${
                        canUnlock
                          ? 'crimson-btn text-amber-100 cursor-pointer'
                          : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      Dompter la Monture (🔮 {mDef.unlockShardCost} Éclats & ♦️{' '}
                      {mDef.unlockRubyCost} Rubis)
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={state.silver < feedCost}
                          onClick={() => onFeedMount(mDef.id)}
                          className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1 ${
                            state.silver >= feedCost
                              ? 'gold-btn text-amber-50 cursor-pointer'
                              : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                          }`}
                        >
                          <ArrowUpCircle className="w-3.5 h-3.5" /> Nourrir (🪙 {feedCost})
                        </button>

                        <button
                          type="button"
                          disabled={owned.stars >= 5 || state.soulShards < starCost}
                          onClick={() => onAscendMount(mDef.id)}
                          className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1 ${
                            owned.stars < 5 && state.soulShards >= starCost
                              ? 'bg-purple-800 hover:bg-purple-700 text-white border border-purple-400/50 cursor-pointer'
                              : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5" />{' '}
                          {owned.stars >= 5 ? '5★ MAX' : `Éveiller ★ (🔮 ${starCost})`}
                        </button>
                      </div>

                      {!isEquipped && (
                        <button
                          type="button"
                          onClick={() => onSelectMount(mDef.id)}
                          className="w-full py-2 rounded-lg bg-amber-950/70 hover:bg-amber-900/80 border border-amber-400/60 text-xs font-bold text-amber-100 cursor-pointer"
                        >
                          Chevaucher cette Monture
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
