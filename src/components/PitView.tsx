import React from 'react';
import { Flame, Layers, Zap } from 'lucide-react';
import { ComputedStats, GameSaveState } from '../types/game';

/**
 * La Fosse sans fin (LOT A1).
 *
 * Extraite de `ColiseumView`, qui mélangeait deux activités sans rapport.
 * Le contenu est identique : mêmes textes, mêmes formules d'affichage, même
 * bouton. Rien n'est recalculé — `pitRecPower` reproduit exactement la
 * formule d'origine, qui ne sert qu'à colorer un conseil de puissance.
 *
 * `pitFloor` est lu, jamais écrit : la progression appartient à
 * `handleEnterPitFloor`, inchangé.
 */
interface PitViewProps {
  state: GameSaveState;
  stats: ComputedStats;
  onEnterPitFloor: () => void;
}

export const PitView: React.FC<PitViewProps> = ({
  state,
  stats,
  onEnterPitFloor,
}) => {
  const pitRecPower = Math.round(220 * Math.pow(1.22, state.pitFloor - 1));

  return (
    <div className="space-y-3">
      <div className="obsidian-panel rounded-xl p-4 bg-gradient-to-r from-purple-950/60 via-[#17111a] to-black">
        <div className="text-[11px] uppercase tracking-wider text-purple-300 font-bold flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5" /> Fosse sans fin
        </div>
        <h2 className="text-lg sm:text-xl font-extrabold text-amber-100 mt-0.5">
          La Fosse sans Fond — Étage {state.pitFloor}
        </h2>
        <p className="text-xs text-stone-300 mt-0.5">
          Descendez toujours plus bas sous S-Gravare. Aucune limite d’étage :
          chaque palier franchi augmente la difficulté et améliore le butin.
        </p>
      </div>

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
                Étage {state.pitFloor}
              </h3>
              <p className="text-xs text-stone-300 mt-1">
                Chaque étage vaincu augmente le niveau des reliques forgées et
                rapporte des Éclats d’Âme garantis !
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
