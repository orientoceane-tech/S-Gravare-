import React from 'react';
import { MERCENARIES } from '../data/content';
import { MENTOR_NPCS } from '../data/loreAndClasses';
import { getMercenaryStats } from '../engine/statsAndCombat';
import { GameSaveState } from '../types/game';
import { Check, Flame, Lock, Sparkles, Star, UserPlus } from 'lucide-react';

interface MercenariesViewProps {
  state: GameSaveState;
  onRecruit: (mercId: string) => void;
  onToggleDeploy: (mercId: string) => void;
  onLevelUpMerc: (mercId: string) => void;
  onPromoteStar: (mercId: string) => void;
}

export const MercenariesView: React.FC<MercenariesViewProps> = ({
  state,
  onRecruit,
  onToggleDeploy,
  onLevelUpMerc,
  onPromoteStar,
}) => {
  const deployedCount = state.mercenaries.filter((m) => m.deployed).length;

  return (
    <div className="space-y-3">
      {/* Header with Nyxia */}
      <div className="obsidian-panel rounded-xl p-4 flex items-center gap-3.5 bg-gradient-to-r from-purple-950/45 via-[#15101c] to-[#0e0a12]">
        <img
          src={MENTOR_NPCS.nyxia.portrait}
          alt={MENTOR_NPCS.nyxia.name}
          className="w-16 h-16 rounded-xl object-cover object-top border-2 border-purple-400/70 shrink-0"
        />
        <div>
          <div className="text-[11px] uppercase tracking-wider text-purple-300 font-bold">
            Système FallenSouls • Lanternes d’Âmes ({deployedCount}/2 déployés)
          </div>
          <h2 className="text-lg font-extrabold text-amber-100">
            Pacte des Mercenaires Déchus
          </h2>
          <p className="text-xs text-stone-300 mt-0.5">
            Scellez des guerriers et colosses légendaires avec vos{' '}
            <strong className="text-purple-300">🔮 Éclats d’Âme ({state.soulShards})</strong>. Jusqu’à{' '}
            <strong>2 Mercenaires</strong> combattent automatiquement à vos côtés à chaque tour !
          </p>
        </div>
      </div>

      {/* Mercenary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {MERCENARIES.map((mDef) => {
          const owned = state.mercenaries.find((om) => om.id === mDef.id);
          const mStats = owned
            ? getMercenaryStats(owned)
            : { atk: mDef.baseAtk, hp: mDef.baseHp, def: mDef.baseDef, power: 160 };

          const lvlSilverCost = owned ? Math.round(120 * Math.pow(1.28, owned.level - 1)) : 0;
          const starShardCost = owned ? owned.stars * 30 : 0;

          return (
            <div
              key={mDef.id}
              className={`obsidian-card rounded-xl p-3.5 border flex flex-col justify-between gap-3 ${
                owned?.deployed
                  ? 'border-purple-400 shadow-[0_0_16px_rgba(168,85,247,0.2)]'
                  : owned
                  ? 'border-amber-600/35'
                  : 'border-stone-800 opacity-90'
              }`}
            >
              <div>
                <div className="flex items-start gap-3">
                  <img
                    src={mDef.portrait}
                    alt={mDef.name}
                    className="w-16 h-16 rounded-xl object-cover object-top border border-purple-400/60 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-purple-950/90 border border-purple-500/40 text-purple-200">
                        {mDef.role}
                      </span>
                      {owned && (
                        <span className="text-xs text-amber-400 font-bold">
                          {'★'.repeat(owned.stars)}
                          <span className="text-stone-600">{'★'.repeat(5 - owned.stars)}</span>
                        </span>
                      )}
                    </div>
                    <h3 className="font-display font-bold text-sm sm:text-base text-amber-100 mt-1 truncate">
                      {mDef.name}
                    </h3>
                    <div className="text-[11px] text-stone-400 truncate">{mDef.title}</div>
                  </div>
                </div>

                <p className="text-[11px] text-stone-300 italic mt-2">{mDef.quote}</p>

                <div className="mt-2 p-2 rounded-lg bg-black/45 border border-stone-800 text-xs">
                  <div className="font-semibold text-purple-300">
                    👻 Sort actif : {mDef.skillName}
                  </div>
                  <div className="text-[11px] text-stone-400">{mDef.skillDesc}</div>
                  <div className="flex gap-3 mt-1.5 text-[11px] text-stone-200 font-semibold">
                    <span>⚔️ {mStats.atk}</span>
                    <span>❤️ {mStats.hp}</span>
                    <span>🛡️ {mStats.def}</span>
                    <span className="text-amber-300">Puissance +{mStats.power}</span>
                  </div>
                </div>
              </div>

              {/* Actions */}
              {!owned ? (
                <button
                  type="button"
                  disabled={state.soulShards < mDef.recruitShardCost}
                  onClick={() => onRecruit(mDef.id)}
                  className={`w-full py-2.5 rounded-xl font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 ${
                    state.soulShards >= mDef.recruitShardCost
                      ? 'crimson-btn text-amber-100 cursor-pointer'
                      : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  Sceller le Pacte (🔮 {mDef.recruitShardCost} Éclats)
                </button>
              ) : (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={state.silver < lvlSilverCost}
                      onClick={() => onLevelUpMerc(mDef.id)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold ${
                        state.silver >= lvlSilverCost
                          ? 'gold-btn text-amber-50 cursor-pointer'
                          : 'bg-stone-900 text-stone-500 border border-stone-800 cursor-not-allowed'
                      }`}
                    >
                      Niv.{owned.level} → +1 (🪙 {lvlSilverCost})
                    </button>

                    <button
                      type="button"
                      disabled={owned.stars >= 5 || state.soulShards < starShardCost}
                      onClick={() => onPromoteStar(mDef.id)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold ${
                        owned.stars < 5 && state.soulShards >= starShardCost
                          ? 'bg-purple-800 hover:bg-purple-700 text-white border border-purple-400/50 cursor-pointer'
                          : 'bg-stone-900 text-stone-500 border border-stone-800 cursor-not-allowed'
                      }`}
                    >
                      {owned.stars >= 5 ? '5★ MAX' : `Éveil ★ (🔮 ${starShardCost})`}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleDeploy(mDef.id)}
                    className={`w-full py-2 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      owned.deployed
                        ? 'bg-emerald-950/75 border-emerald-400/70 text-emerald-200'
                        : 'bg-black/60 border-amber-500/40 text-amber-200 hover:border-amber-400'
                    }`}
                  >
                    {owned.deployed
                      ? '✓ Déployé dans l’Escouade (Cliquer pour retirer)'
                      : 'Déployer au Combat (Max 2)'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
