import React, { useState } from 'react';
import { GameSaveState, CompanionElement } from '../types/game';
import {
  COMPANION_ELEMENTS,
  COMPANION_STAGE_LABELS,
  clampCompanionStage,
} from '../data/mercenaries';
import { getMountEffectiveStats } from '../engine/statsAndCombat';
import { WAR_MOUNTS } from '../data/content';
import { Sparkles } from 'lucide-react';

interface CompanionsViewProps {
  state: GameSaveState;
  /** Débloque un compagnon visuel. Aucun effet sur la puissance. */
  onUnlockCompanion: (element: CompanionElement) => void;
  /** Choisit le compagnon affiché. Aucun effet sur la puissance. */
  onSelectCompanion: (element: CompanionElement | null) => void;
  /** Fait monter le compagnon d'un stade (visuel uniquement). */
  onEvolveCompanion: (element: CompanionElement) => void;
}

/**
 * Compagnons élémentaires — écran de remplacement visuel des montures.
 *
 * RÈGLE ABSOLUE : cet écran ne modifie AUCUNE statistique. Il est purement
 * décoratif, comme validé par le créateur. Les montures restent actives dans
 * le moteur de puissance ; un encart explique pourquoi elles sont conservées,
 * pour qu'aucun joueur ne croie avoir perdu quelque chose.
 */
export const CompanionsView: React.FC<CompanionsViewProps> = ({
  state,
  onUnlockCompanion,
  onSelectCompanion,
  onEvolveCompanion,
}) => {
  const [preview, setPreview] = useState<CompanionElement | null>(
    state.activeCompanionElement || null
  );

  const owned = state.companions || [];
  const activeElement = state.activeCompanionElement || null;

  // Rappel de la puissance apportée par les montures, qui reste acquise.
  const activeMount = (state.mounts || []).find((m) => m.id === state.activeMountId);
  const mountDef = activeMount ? WAR_MOUNTS.find((m) => m.id === activeMount.id) : null;
  const mountPower = activeMount ? getMountEffectiveStats(activeMount).power : 0;

  const costFor = (element: CompanionElement): number => {
    const has = owned.some((c) => c.element === element);
    return has ? 0 : 120;
  };

  return (
    <div className="space-y-3">
      {/* En-tête */}
      <div className="obsidian-panel rounded-xl p-4 bg-gradient-to-r from-sky-950/40 via-[#161019] to-emerald-950/35">
        <div className="text-[11px] uppercase tracking-wider text-sky-300 font-bold">
          ✨ Compagnons Élémentaires
        </div>
        <h2 className="text-lg sm:text-xl font-extrabold text-amber-100 mt-0.5">
          Quatre esprits, trois stades
        </h2>
        <p className="text-xs text-stone-300 mt-1">
          Un compagnon vous accompagne et évolue à vos côtés. Il est{' '}
          <strong className="text-sky-200">purement visuel</strong> : il ne change aucune
          statistique de combat.
        </p>
      </div>

      {/* Rappel des montures — transparence totale */}
      <div className="rounded-xl border border-amber-700/40 bg-amber-950/25 p-3">
        <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
          Vos montures restent actives
        </div>
        <p className="text-[11px] text-stone-300 mt-1 leading-relaxed">
          Les montures d’Obsidienne ne sont pas supprimées : elles continuent d’alimenter
          vos statistiques. Un compagnon s’affiche à leurs côtés, sans rien retirer.
          {mountDef && (
            <>
              {' '}
              Monture active :{' '}
              <strong className="text-amber-200">{mountDef.name}</strong> (bonus toujours
              appliqué).
            </>
          )}
          {!mountDef && (
            <>
              {' '}
              Aucune monture active pour le moment : le compagnon ornera votre héros sans
              bonus.
            </>
          )}
        </p>
        {mountPower > 0 && (
          <div className="text-[10px] text-stone-400 mt-1">
            Puissance apportée par la monture active : {mountPower}
          </div>
        )}
      </div>

      {/* Compagnon actif */}
      <div className="obsidian-card rounded-xl p-4 border border-sky-700/40">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-stone-400 font-bold">
              Compagnon affiché
            </div>
            <div className="font-display font-bold text-base text-amber-100 mt-0.5">
              {activeElement
                ? `${COMPANION_ELEMENTS.find((c) => c.element === activeElement)?.icon} ${
                    COMPANION_ELEMENTS.find((c) => c.element === activeElement)?.label
                  }`
                : 'Aucun compagnon sélectionné'}
            </div>
          </div>
          {activeElement && (
            <button
              type="button"
              onClick={() => onSelectCompanion(null)}
              className="px-2.5 py-1 rounded-lg bg-black/60 border border-stone-700 text-[11px] text-stone-300 hover:text-amber-200 cursor-pointer"
            >
              Retirer l’affichage
            </button>
          )}
        </div>
      </div>

      {/* Les quatre éléments */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {COMPANION_ELEMENTS.map((c) => {
          const own = owned.find((o) => o.element === c.element);
          const stage = own ? clampCompanionStage(own.stage) : null;
          const isActive = activeElement === c.element;
          const cost = costFor(c.element);
          const canUnlock = state.soulShards >= cost && !own;

          return (
            <div
              key={c.element}
              className={`obsidian-card rounded-xl p-3.5 border transition ${
                isActive
                  ? `border-sky-400 ${c.glowClass}`
                  : own
                    ? 'border-amber-700/40'
                    : 'border-stone-800 opacity-90'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-14 h-14 rounded-xl bg-black/60 border border-stone-700 flex items-center justify-center text-2xl shrink-0 ${c.glowClass}`}
                >
                  {c.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className={`font-display font-bold text-sm ${c.colorClass}`}>
                    {c.label}
                  </div>
                  <div className="text-[11px] text-stone-400 italic mt-0.5">{c.lore}</div>
                  <div className="flex items-center gap-2 mt-1.5">
                    {own ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/60 border border-emerald-700/50 text-emerald-300 font-bold">
                        Stade {stage} — {COMPANION_STAGE_LABELS[stage as 1 | 2 | 3]}
                      </span>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/60 border border-stone-700 text-stone-400 font-bold">
                        Non capturé
                      </span>
                    )}
                    {isActive && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-950/80 border border-sky-500/50 text-sky-200 font-bold">
                        Affiché
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-2.5 space-y-1.5">
                {!own && (
                  <button
                    type="button"
                    disabled={!canUnlock}
                    onClick={() => onUnlockCompanion(c.element)}
                    className={`w-full py-2 rounded-lg text-[11px] font-bold ${
                      canUnlock
                        ? 'crimson-btn text-amber-100 cursor-pointer'
                        : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                    }`}
                  >
                    Capturer (🔮 {cost} Éclats d’Âme)
                  </button>
                )}

                {own && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPreview(c.element);
                        onSelectCompanion(isActive ? null : c.element);
                      }}
                      className={`py-1.5 rounded-lg text-[11px] font-bold border ${
                        isActive
                          ? 'bg-sky-950/80 border-sky-500/60 text-sky-200 cursor-pointer'
                          : 'bg-black/60 border-amber-600/40 text-amber-200 hover:border-amber-400 cursor-pointer'
                      }`}
                    >
                      {isActive ? '✓ Affiché' : 'Afficher'}
                    </button>
                    <button
                      type="button"
                      disabled={(stage || 1) >= 3}
                      onClick={() => onEvolveCompanion(c.element)}
                      className={`py-1.5 rounded-lg text-[11px] font-bold border flex items-center justify-center gap-1 ${
                        (stage || 1) >= 3
                          ? 'bg-stone-900 border-stone-800 text-stone-500 cursor-not-allowed'
                          : 'bg-emerald-950/70 border-emerald-600/50 text-emerald-200 cursor-pointer'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      {(stage || 1) >= 3 ? 'Stade 3' : `Évoluer (${stage} → ${(stage || 1) + 1})`}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {preview && (
        <p className="text-[10px] text-stone-500 text-center">
          Aperçu : le compagnon apparaît à côté de votre héros, sans modifier vos
          statistiques.
        </p>
      )}
    </div>
  );
};
