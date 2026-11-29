import React from 'react';
import { ComputedStats, GameSaveState } from '../types/game';
import { Flame, Layers, Skull, Swords, Trophy, Zap } from 'lucide-react';

interface ColiseumViewProps {
  state: GameSaveState;
  stats: ComputedStats;
  onAttackWorldBoss: () => void;
  onEnterPitFloor: () => void;
}

export const ColiseumView: React.FC<ColiseumViewProps> = ({
  state,
  stats,
  onAttackWorldBoss,
  onEnterPitFloor,
}) => {
  const bossPct = Math.max(
    1,
    Math.round((state.worldBossHp / state.worldBossMaxHp) * 100)
  );
  const pitRecPower = Math.round(220 * Math.pow(1.22, state.pitFloor - 1));

  return (
    <div className="space-y-4">
      {/* 1. WORLD BOSS: EMPEREUR MALAKOR */}
      <div className="obsidian-panel rounded-xl overflow-hidden border border-red-500/45">
        <div className="p-4 bg-gradient-to-br from-[#240f15] via-[#130c15] to-[#0b080e]">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <img
              src="./assets/titan-malakor.jpg"
              alt="Empereur Malakor"
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl object-cover object-top border-2 border-red-500 shadow-[0_0_20px_rgba(220,38,38,0.35)] shrink-0"
            />
            <div className="flex-1 w-full">
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-extrabold uppercase">
                <Skull className="w-3 h-3" /> Boss Mondial (Style Leviathan / Roi des Titans)
              </div>
              <h2 className="text-xl font-extrabold text-amber-100 mt-1">
                Empereur Malakor — Avatar du Soleil Noir
              </h2>
              <p className="text-xs text-stone-300 mt-1">
                Tous vos dégâts réduisent durablement la vie du Titan Mondial ! Même si Malakor vous terrasse après plusieurs tours, vous conservez 100% du butin proportionnel à vos dégâts.
              </p>

              {/* Boss Server HP Bar */}
              <div className="mt-3">
                <div className="flex justify-between text-xs font-bold text-red-300 mb-1">
                  <span>PV du Titan Mondial</span>
                  <span>
                    {state.worldBossHp.toLocaleString('fr-FR')} /{' '}
                    {state.worldBossMaxHp.toLocaleString('fr-FR')} ({bossPct}%)
                  </span>
                </div>
                <div className="w-full h-3.5 bg-black rounded-full overflow-hidden border border-red-700/70">
                  <div
                    className="h-full bg-gradient-to-r from-red-700 via-orange-500 to-amber-300 transition-all duration-500"
                    style={{ width: `${bossPct}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 mt-3 pt-3 border-t border-red-900/40">
                <div className="text-xs text-stone-300 space-y-0.5">
                  <div>
                    Vos dégâts cumulés :{' '}
                    <strong className="text-amber-300">
                      {state.worldBossTotalDmgDealt.toLocaleString('fr-FR')}
                    </strong>
                  </div>
                  <div className="text-[11px] text-stone-400">
                    Butin par assaut : Argent massif + Rubis + Éclats + Haute chance de Relique Maudite !
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onAttackWorldBoss}
                  className="px-5 py-2.5 rounded-xl crimson-btn font-display font-bold text-xs sm:text-sm uppercase tracking-wider text-amber-100 flex items-center gap-2 cursor-pointer"
                >
                  <Swords className="w-4 h-4" /> Lancer l’Assaut
                  <span className="px-1.5 py-0.5 rounded bg-black/40 text-[10px] flex items-center gap-0.5">
                    <Zap className="w-2.5 h-2.5 text-amber-300" />8
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. LA FOSSE SANS FOND (Endless Cave style Tiwar Caverne / FallenSouls Tower) */}
      <div className="obsidian-panel rounded-xl p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-purple-900 to-black border border-purple-400/60 flex items-center justify-center shrink-0">
              <Layers className="w-7 h-7 text-purple-300" />
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-purple-300 font-bold">
                Donjon Infini (Caverne des Immortels)
              </div>
              <h3 className="text-lg font-extrabold text-amber-100">
                La Fosse sans Fond — Étage {state.pitFloor}
              </h3>
              <p className="text-xs text-stone-300 mt-1">
                Descendez toujours plus bas sous S-Gravare. Chaque étage vaincu augmente le niveau des reliques forgées et rapporte des Éclats d’Âme garantis !
              </p>
              <div className="flex flex-wrap gap-3 mt-2 text-xs">
                <span
                  className={
                    stats.power >= pitRecPower
                      ? 'text-emerald-300 font-bold'
                      : 'text-amber-300 font-bold'
                  }
                >
                  ⚔️ Puissance conseillée : {pitRecPower}
                </span>
                <span className="text-stone-200">
                  🪙 +{180 + state.pitFloor * 95} Argent
                </span>
                <span className="text-purple-300">
                  🔮 +{10 + state.pitFloor * 4} Éclats d’Âme
                </span>
                <span className="text-red-400">♦️ +{8 + state.pitFloor * 2} Rubis</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onEnterPitFloor}
            className="px-5 py-2.5 rounded-xl gold-btn font-display font-bold text-xs sm:text-sm uppercase tracking-wider text-amber-50 flex items-center justify-center gap-2 shrink-0 cursor-pointer"
          >
            <Flame className="w-4 h-4" /> Explorer Étage {state.pitFloor}
            <span className="px-1.5 py-0.5 rounded bg-black/40 text-[10px] flex items-center gap-0.5">
              <Zap className="w-2.5 h-2.5 text-amber-300" />6
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
