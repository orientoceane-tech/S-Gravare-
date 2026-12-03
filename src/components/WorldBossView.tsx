import React from 'react';
import { Skull, Swords, Zap } from 'lucide-react';
import { GameSaveState } from '../types/game';

/**
 * Boss mondial (LOT A1).
 *
 * Extraite de `ColiseumView`, qui partageait le fichier avec la Fosse.
 * Le contenu est identique : mêmes textes, même barre de vie, même bouton.
 *
 * `worldBossHp` et `worldBossTotalDmgDealt` sont lus, jamais écrits :
 * l'état du boss appartient à `handleAttackWorldBoss`, inchangé.
 *
 * NOTE POUR UN LOT ULTÉRIEUR — les PV et les dégâts restent aujourd'hui
 * locaux à chaque joueur. Un « boss mondial » ne le sera vraiment que
 * lorsque la base arbitrera les dégâts partagés. Ce commentaire est le seul
 * endroit du code qui l'annonce ; l'interface ne promet rien de tel.
 */
interface WorldBossViewProps {
  state: GameSaveState;
  onAttackWorldBoss: () => void;
}

export const WorldBossView: React.FC<WorldBossViewProps> = ({
  state,
  onAttackWorldBoss,
}) => {
  const bossPct = Math.max(
    1,
    Math.round((state.worldBossHp / state.worldBossMaxHp) * 100)
  );

  return (
    <div className="space-y-3">
      <div className="obsidian-panel rounded-xl p-4 bg-gradient-to-r from-red-950/60 via-[#17111a] to-black">
        <div className="text-[11px] uppercase tracking-wider text-red-400 font-bold flex items-center gap-1.5">
          <Skull className="w-3.5 h-3.5" /> Boss mondial
        </div>
        <h2 className="text-lg sm:text-xl font-extrabold text-amber-100 mt-0.5">
          Empereur Malakor
        </h2>
        <p className="text-xs text-stone-300 mt-0.5">
          Le Titan Mondial encaisse les assauts de tous les héros de S-Gravare.
        </p>
      </div>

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
                <Skull className="w-3 h-3" /> Raid Souverain de Couronne d’Obsidienne
              </div>
              <h2 className="text-xl font-extrabold text-amber-100 mt-1">
                Empereur Malakor — Avatar du Soleil Noir
              </h2>
              <p className="text-xs text-stone-300 mt-1">
                Tous vos dégâts réduisent durablement la vie du Titan Mondial !
                Même si Malakor vous terrasse après plusieurs tours, vous
                conservez 100% du butin proportionnel à vos dégâts.
              </p>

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
                    Butin par assaut : Argent massif + Rubis + Éclats + Haute
                    chance de Relique Maudite !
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
    </div>
  );
};
