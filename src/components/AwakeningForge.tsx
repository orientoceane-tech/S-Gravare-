import React, { useState } from 'react';
import {
  CRYSTALS,
  CRYSTAL_TIERS,
  CRYSTALS_PER_FUSION,
  CRYSTAL_SHOP_PRICE,
  MAX_AWAKENING,
  ROMAN,
  awakeningBonusPct,
  crystalKey,
  fusionTarget,
  getAwakeningStep,
  type CrystalTier,
} from '../data/crystals';
import { SLOT_META } from '../data/content';
import { EquipSlot, GameSaveState } from '../types/game';
import { Gem, Lock, Sparkles, ArrowRight, Coins } from 'lucide-react';

interface AwakeningForgeProps {
  state: GameSaveState;
  onAwaken: (slot: EquipSlot) => void;
  onFuse: (tier: CrystalTier) => void;
  onBuyCrystal: (tier: CrystalTier) => void;
}

/**
 * Atelier d'Éveil : dépense de cristaux pour faire monter le niveau d'Éveil
 * des reliques du héros, plus fusion et achat de cristaux.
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
  const totalCrystals = Object.values(state.crystalInventory || {}).reduce((a, b) => a + b, 0);

  const canAwaken = (() => {
    if (!item || !step) return false;
    const have = state.crystalInventory[crystalKey(step.crystalTier)] || 0;
    return have >= step.amount && state.silver >= step.silverCost;
  })();

  return (
    <div className="space-y-3">
      {/* Bandeau d'introduction */}
      <div className="obsidian-panel rounded-xl p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-amber-100 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-400" /> Atelier d’Éveil
            </h2>
            <p className="text-[11px] text-stone-400 mt-0.5 leading-snug">
              Canalisez des cristaux dans une relique pour la faire s’éveiller : +4 % de stats
              par palier, jusqu’à {MAX_AWAKENING}.
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[9px] uppercase tracking-wider text-stone-500">Cristaux</div>
            <div className="font-display text-lg font-black text-amber-300">{totalCrystals}</div>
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
          Fusion : {CRYSTALS_PER_FUSION} cristaux d’une catégorie donnent 1 cristal de la
          catégorie supérieure. Les catégories 1 à 3 s’achètent en argent ; les catégories 4 à 6
          s’obtiennent uniquement par fusion ou démantèlement.
        </p>
      </div>

      {/* Sélection d'une relique à éveiller */}
      <div className="obsidian-panel rounded-xl p-3">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-2">
          Reliques à éveiller
        </h3>

        {equippedSlots.length === 0 && (
          <div className="p-4 rounded-lg bg-black/40 border border-amber-800/30 text-center text-[11px] text-stone-400">
            Équipez une relique pour commencer l’Éveil.
          </div>
        )}

        <div className="space-y-1.5">
          {equippedSlots.map((slot) => {
            const equipped = state.equipped[slot]!;
            const awaken = equipped.awakening || 0;
            const active = selectedSlot === slot;
            const meta = SLOT_META[slot];

            return (
              <button
                key={slot}
                type="button"
                onClick={() => setSelectedSlot(slot)}
                className={`w-full rounded-lg border p-2 flex items-center justify-between gap-2 text-left cursor-pointer transition ${
                  active
                    ? 'bg-amber-950/55 border-amber-400'
                    : 'bg-black/45 border-stone-800/80 hover:border-amber-700/50'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-lg shrink-0">{meta.icon}</span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-amber-100 truncate">
                      {equipped.name}
                    </div>
                    <div className="text-[9px] text-stone-500">
                      {meta.label} • Raffinage +{equipped.refineLevel}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`text-[10px] font-bold ${
                      awaken >= MAX_AWAKENING ? 'text-emerald-300' : 'text-fuchsia-300'
                    }`}
                  >
                    Éveil {ROMAN[awaken]}
                  </div>
                  <div className="text-[9px] text-stone-500">
                    {awaken >= MAX_AWAKENING ? 'Maximum' : `+${awakeningBonusPct(awaken)}% stats`}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Panneau d'éveil de la relique sélectionnée */}
      {item && selectedSlot && (
        <div className="obsidian-panel rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-amber-100 truncate">{item.name}</div>
              <div className="text-[10px] text-stone-400">
                Éveil {ROMAN[level]} → {level >= MAX_AWAKENING ? 'MAX' : ROMAN[level + 1]}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[9px] text-stone-500">Bonus actuel</div>
              <div className="text-xs font-bold text-emerald-300">
                +{awakeningBonusPct(level)}% stats
              </div>
            </div>
          </div>

          {level >= MAX_AWAKENING ? (
            <div className="rounded-lg bg-emerald-950/40 border border-emerald-600/40 p-2.5 text-center">
              <div className="text-[11px] font-bold text-emerald-300 flex items-center justify-center gap-1">
                <Sparkles className="w-3.5 h-3.5" /> Éveil complet — relique au sommet
              </div>
              <div className="text-[10px] text-emerald-200/70 mt-0.5">
                +{awakeningBonusPct(MAX_AWAKENING)}% de statistiques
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
                    +{step.bonusPct}% stats (total +{awakeningBonusPct(level + 1)}%)
                  </span>
                </div>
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
                    <Lock className="w-4 h-4" /> Cristaux insuffisants
                  </>
                )}
              </button>
            </>
          ) : null}

          <p className="text-[10px] text-stone-500 leading-snug flex items-start gap-1">
            <Gem className="w-3 h-3 shrink-0 mt-0.5" />
            Démantelez vos équipements inutilisés dans le Sac pour obtenir des cristaux de leur
            catégorie.
          </p>
        </div>
      )}
    </div>
  );
};
