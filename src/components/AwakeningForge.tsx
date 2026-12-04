import React, { useState } from 'react';
import {
  AWAKENING_CLASSES,
  CRYSTALS,
  CRYSTAL_TIERS,
  CRYSTALS_PER_FUSION,
  CRYSTAL_SHOP_PRICE,
  MAX_AWAKENING,
  ROMAN,
  awakeningBonusPct,
  crystalKey,
  getAwakeningStep,
  getNextClassMilestone,
  getRelicClass,
  relicDisplayName,
  type CrystalTier,
} from '../data/crystals';
import { RARITY_META, SLOT_META } from '../data/content';
import { EquipSlot, GameSaveState } from '../types/game';
import { Gem, Lock, Sparkles, ArrowRight, Coins, Hammer, Star } from 'lucide-react';

interface AwakeningForgeProps {
  state: GameSaveState;
  onAwaken: (slot: EquipSlot) => void;
  onFuse: (tier: CrystalTier) => void;
  onBuyCrystal: (tier: CrystalTier) => void;
}

/**
 * Atelier d'Éveil.
 *
 * L'Éveil ne remplace pas le raffinage : il débloque des CLASSES de relique
 * aux paliers III, VI et X, là où le raffinage n'apporte que des stats brutes.
 */
export const AwakeningForge: React.FC<AwakeningForgeProps> = ({
  state,
  onAwaken,
  onFuse,
  onBuyCrystal,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<EquipSlot | null>(null);

  const equippedSlots = (Object.keys(SLOT_META) as EquipSlot[]).filter(
    (slot) => state.equipped[slot]
  );

  const item = selectedSlot ? state.equipped[selectedSlot] : null;
  const level = item?.awakening || 0;
  const step = getAwakeningStep(level);
  const currentClass = getRelicClass(level);
  const nextClass = getNextClassMilestone(level);
  const totalCrystals = Object.values(state.crystalInventory || {}).reduce((a, b) => a + b, 0);

  const canAwaken = (() => {
    if (!item || !step) return false;
    const have = state.crystalInventory[crystalKey(step.crystalTier)] || 0;
    return have >= step.amount && state.silver >= step.silverCost;
  })();

  return (
    <div className="space-y-3">
      {/* Bandeau : Éveil ≠ Raffinage */}
      <div className="obsidian-panel rounded-xl p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-amber-100 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-400" /> Atelier d’Éveil
            </h2>
            <p className="text-[11px] text-stone-400 mt-0.5 leading-snug">
              L’Éveil ne se confond pas avec le raffinage : il <strong className="text-amber-200">réussit
              toujours</strong> et débloque des <strong className="text-amber-200">classes de relique</strong> aux
              paliers {ROMAN[3]}, {ROMAN[6]} et {ROMAN[10]}.
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[9px] uppercase tracking-wider text-stone-500">Cristaux</div>
            <div className="font-display text-lg font-black text-amber-300">{totalCrystals}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 mt-2.5">
          <div className="rounded-lg border border-stone-700/60 bg-black/45 p-2">
            <div className="text-[9px] uppercase tracking-wider text-stone-500 flex items-center gap-1">
              <Hammer className="w-3 h-3" /> Raffinage
            </div>
            <div className="text-[10px] text-stone-300 mt-0.5 leading-snug">
              Stats brutes (+12 %/niv) • <span className="text-red-300">échec possible</span> • argent
            </div>
          </div>
          <div className="rounded-lg border border-amber-600/50 bg-amber-950/30 p-2">
            <div className="text-[9px] uppercase tracking-wider text-amber-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Éveil
            </div>
            <div className="text-[10px] text-stone-200 mt-0.5 leading-snug">
              Classes de relique • <span className="text-emerald-300">toujours réussi</span> • cristaux
            </div>
          </div>
        </div>
      </div>

      {/* Inventaire des cristaux */}
      <div className="obsidian-panel rounded-xl p-3">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-2">
          Cristaux possédés
        </h3>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {CRYSTAL_TIERS.map((tier) => {
            const def = CRYSTALS[tier];
            const owned = state.crystalInventory[def.id] || 0;
            const price = CRYSTAL_SHOP_PRICE[tier];
            const canBuy = price !== undefined && state.silver >= price;

            return (
              <div
                key={tier}
                className={`rounded-lg border p-1.5 text-center ${def.borderClass} ${def.bgClass}`}
                title={def.description}
              >
                <div className="text-base leading-none">{def.icon}</div>
                <div className={`text-[9px] font-bold leading-tight mt-0.5 ${def.colorClass}`}>
                  {def.name}
                </div>
                <div className="text-[11px] font-black text-amber-100 mt-0.5">{owned}</div>

                {price !== undefined ? (
                  <button
                    type="button"
                    disabled={!canBuy}
                    onClick={() => onBuyCrystal(tier)}
                    className={`mt-1 w-full min-h-[24px] rounded text-[9px] font-bold flex items-center justify-center gap-0.5 ${
                      canBuy
                        ? 'bg-amber-900/60 border border-amber-600/50 text-amber-100 cursor-pointer'
                        : 'bg-black/50 border border-stone-700/60 text-stone-500 cursor-not-allowed'
                    }`}
                  >
                    <Coins className="w-2.5 h-2.5" /> {price}
                  </button>
                ) : tier < 6 ? (
                  <button
                    type="button"
                    disabled={owned < CRYSTALS_PER_FUSION}
                    onClick={() => onFuse(tier)}
                    className={`mt-1 w-full min-h-[24px] rounded text-[9px] font-bold flex items-center justify-center gap-0.5 ${
                      owned >= CRYSTALS_PER_FUSION
                        ? 'bg-purple-900/60 border border-purple-500/50 text-purple-100 cursor-pointer'
                        : 'bg-black/50 border border-stone-700/60 text-stone-500 cursor-not-allowed'
                    }`}
                    title={`Fusionner ${CRYSTALS_PER_FUSION} ${def.name} en 1 ${CRYSTALS[(tier + 1) as CrystalTier].name}`}
                  >
                    <ArrowRight className="w-2.5 h-2.5" /> 5→1
                  </button>
                ) : (
                  <div className="mt-1 text-[8px] uppercase tracking-wider text-fuchsia-300/80">
                    Suprême
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <p className="text-[10px] text-stone-500 mt-2 leading-snug">
          Les cristaux s’obtiennent en <strong className="text-stone-300">accomplissant des
          quêtes</strong> (décrets royaux et quêtes journalières) et en démantelant des équipements.
          Fusion : {CRYSTALS_PER_FUSION} cristaux d’une catégorie donnent 1 cristal de la catégorie
          supérieure.
        </p>
      </div>

      {/* Les trois classes débloquées par l'Éveil */}
      <div className="obsidian-panel rounded-xl p-3">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-2">
          Classes de relique
        </h3>
        <div className="space-y-1.5">
          {AWAKENING_CLASSES.filter((c) => c.id !== 'simple').map((cls) => {
            const unlocked = level >= cls.minAwakening;
            return (
              <div
                key={cls.id}
                className={`rounded-lg border p-2 flex items-center gap-2 ${
                  unlocked ? `${cls.borderClass} ${cls.bgClass}` : 'border-stone-800/70 bg-black/40'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-md border flex items-center justify-center shrink-0 ${
                    unlocked ? `${cls.borderClass} ${cls.bgClass}` : 'border-stone-800 bg-black/50'
                  }`}
                >
                  {unlocked ? (
                    <Star className={`w-4 h-4 ${cls.colorClass}`} />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-stone-600" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-[11px] font-bold ${unlocked ? cls.colorClass : 'text-stone-500'}`}
                    >
                      {cls.label}
                    </span>
                    <span className="text-[9px] text-stone-500">Éveil {cls.roman}</span>
                  </div>
                  <div
                    className={`text-[10px] leading-snug ${unlocked ? 'text-stone-300' : 'text-stone-500'}`}
                  >
                    {cls.effect}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Grille des reliques — une couleur par rareté */}
      <div className="obsidian-panel rounded-xl p-3">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
            Reliques équipées
          </h3>
          <span className="text-[9px] text-stone-500">{equippedSlots.length}/8</span>
        </div>

        {equippedSlots.length === 0 && (
          <div className="p-4 rounded-lg bg-black/40 border border-amber-800/30 text-center text-[11px] text-stone-400">
            Équipez une relique pour commencer l’Éveil.
          </div>
        )}

        <div className="grid grid-cols-4 gap-1.5">
          {equippedSlots.map((slot) => {
            const equipped = state.equipped[slot]!;
            const awaken = equipped.awakening || 0;
            const active = selectedSlot === slot;
            const meta = SLOT_META[slot];
            const rarity = RARITY_META[equipped.rarity];
            const cls = getRelicClass(awaken);

            return (
              <button
                key={slot}
                type="button"
                onClick={() => setSelectedSlot(slot)}
                title={`${relicDisplayName(equipped.name, awaken)} • ${rarity.quality}`}
                className={`relative rounded-lg border p-1.5 flex flex-col items-center gap-0.5 cursor-pointer transition ${rarity.borderClass} ${rarity.bgClass} ${
                  active ? 'ring-2 ring-amber-400' : 'hover:brightness-125'
                }`}
              >
                <span className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${rarity.swatchClass}`} />
                <span className="text-lg leading-none">{meta.icon}</span>
                <span className={`text-[8px] font-bold leading-tight text-center ${rarity.colorClass}`}>
                  {meta.label}
                </span>
                <span
                  className={`text-[8px] font-black ${
                    awaken >= MAX_AWAKENING
                      ? 'text-emerald-300'
                      : awaken > 0
                        ? cls.colorClass
                        : 'text-stone-600'
                  }`}
                >
                  {awaken > 0 ? `Év. ${ROMAN[awaken]}` : 'Év. 0'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Panneau d'éveil de la relique sélectionnée */}
      {item && selectedSlot && (
        <div className="obsidian-panel rounded-xl p-3 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div
                className={`text-[11px] font-bold truncate ${
                  RARITY_META[item.rarity].colorClass
                }`}
              >
                {relicDisplayName(item.name, level)}
              </div>
              <div className="text-[9px] text-stone-500">
                {SLOT_META[selectedSlot].label} • {RARITY_META[item.rarity].quality} • Raffinage +
                {item.refineLevel}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[9px] text-stone-500">Bonus Éveil</div>
              <div className="text-xs font-bold text-emerald-300">
                +{awakeningBonusPct(level)}%
              </div>
            </div>
          </div>

          {/* Piste d'Éveil : 10 pips, jalons de classe marqués */}
          <div className="flex items-center justify-between gap-1 px-0.5">
            {Array.from({ length: MAX_AWAKENING }, (_, i) => i + 1).map((pip) => {
              const reached = level >= pip;
              const isMilestone = pip === 3 || pip === 6 || pip === 10;
              const milestoneClass = AWAKENING_CLASSES.find((c) => c.minAwakening === pip);
              return (
                <div key={pip} className="flex flex-col items-center gap-0.5 flex-1">
                  <div
                    className={`w-full max-w-[20px] aspect-square rounded-full border-2 flex items-center justify-center text-[8px] font-black ${
                      reached
                        ? 'bg-amber-500 border-amber-300 text-black'
                        : isMilestone
                          ? 'bg-black/60 border-fuchsia-600/70 text-fuchsia-400'
                          : 'bg-black/60 border-stone-700 text-stone-600'
                    }`}
                  >
                    {isMilestone && !reached ? <Lock className="w-2 h-2" /> : pip}
                  </div>
                  {isMilestone && (
                    <span
                      className={`text-[7px] font-bold uppercase tracking-tight ${
                        reached && milestoneClass ? milestoneClass.colorClass : 'text-stone-600'
                      }`}
                    >
                      {milestoneClass?.label.slice(0, 4)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="rounded-lg bg-black/50 border border-stone-800/80 p-2 flex items-center justify-between">
            <div className="text-[10px] text-stone-400">
              Classe actuelle
            </div>
            <div className={`text-[11px] font-bold ${currentClass.colorClass}`}>
              {currentClass.label || 'Relique simple'}
            </div>
          </div>

          {level >= MAX_AWAKENING ? (
            <div className="rounded-lg bg-emerald-950/40 border border-emerald-600/40 p-2.5 text-center">
              <div className="text-[11px] font-bold text-emerald-300 flex items-center justify-center gap-1">
                <Sparkles className="w-3.5 h-3.5" /> Éveil complet — Transcendante
              </div>
              <div className="text-[10px] text-emerald-200/70 mt-0.5">
                +{awakeningBonusPct(MAX_AWAKENING)} % de statistiques
              </div>
            </div>
          ) : step ? (
            <>
              <div className="rounded-lg bg-black/50 border border-stone-800/80 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-stone-400">Cristaux requis</span>
                  <span
                    className={`font-bold ${
                      (state.crystalInventory[crystalKey(step.crystalTier)] || 0) >= step.amount
                        ? 'text-emerald-300'
                        : 'text-red-300'
                    }`}
                  >
                    {CRYSTALS[step.crystalTier].icon} {step.amount} {CRYSTALS[step.crystalTier].name}
                    {' · '}
                    {state.crystalInventory[crystalKey(step.crystalTier)] || 0} possédés
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-stone-400">Argent requis</span>
                  <span
                    className={`font-bold ${
                      state.silver >= step.silverCost ? 'text-emerald-300' : 'text-red-300'
                    }`}
                  >
                    🪙 {step.silverCost.toLocaleString('fr-FR')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-stone-400">Gain</span>
                  <span className="font-bold text-fuchsia-300">
                    +{step.bonusPct} % stats (total +{awakeningBonusPct(level + 1)} %)
                  </span>
                </div>
                {nextClass && (
                  <div className="flex items-start justify-between gap-2 text-[11px] pt-1 border-t border-stone-800/80">
                    <span className="text-stone-400">Prochain palier</span>
                    <span className={`font-bold text-right ${nextClass.colorClass}`}>
                      Classe « {nextClass.label} » à l’Éveil {nextClass.roman}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={!canAwaken}
                onClick={() => onAwaken(selectedSlot)}
                className={`w-full min-h-[44px] rounded-xl font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 ${
                  canAwaken
                    ? 'gold-btn text-amber-50 cursor-pointer'
                    : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                }`}
              >
                {canAwaken ? (
                  <>
                    <Sparkles className="w-4 h-4" /> Éveiller la relique
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" /> Ressources insuffisantes
                  </>
                )}
              </button>
            </>
          ) : null}

          <p className="text-[10px] text-stone-500 leading-snug flex items-start gap-1">
            <Gem className="w-3 h-3 shrink-0 mt-0.5" />
            L’Éveil réussit toujours, contrairement au raffinage. Les cristaux viennent des quêtes.
          </p>
        </div>
      )}
    </div>
  );
};
