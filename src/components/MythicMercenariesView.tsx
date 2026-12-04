import React, { useState } from 'react';
import {
  MYTHIC_CATEGORY_LOCKED,
  MYTHIC_EQUIPMENT_CATALOG,
  MYTHIC_LOCK_MESSAGE,
  MYTHIC_MERCENARIES,
  MYTHIC_RULES_SUMMARY,
} from '../data/mythicMercenaries';
import { GameSaveState, MythicMercenaryDef } from '../types/game';
import {
  Check,
  Crown,
  Gem,
  Hammer,
  Info,
  Lock,
  Sparkles,
  Star,
  Swords,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';

interface MythicMercenariesViewProps {
  state: GameSaveState;
  onRecruitMythic: (mercId: string) => void;
  onToggleDeployMythic: (mercId: string) => void;
  onLevelUpMythic: (mercId: string) => void;
  onBuyMythicEquipment: (mercId: string, slot: string) => void;
  onUpgradeMythicEquipment: (mercId: string, slot: string) => void;
  onAwakenMythicEquipment: (mercId: string, slot: string) => void;
}

const slotIcons: Record<string, string> = {
  griffe: '🐾',
  dent: '🦷',
  aile: '🦇',
  hache: '🪓',
};

const MythicDetailModal: React.FC<{
  def: MythicMercenaryDef;
  onClose: () => void;
}> = ({ def, onClose }) => (
  <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 overflow-y-auto">
    <div className="obsidian-panel rounded-2xl max-w-3xl w-full border-2 border-purple-500/50 my-4 overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-purple-700/40 bg-gradient-to-r from-purple-950/60 via-black/60 to-black/60">
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-[0.2em] text-purple-300 font-bold">
            Fiche officielle — Mercenaire Mythique
          </div>
          <h2 className="font-display text-lg sm:text-2xl font-black text-amber-100 truncate">
            {def.name}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[36px] min-w-[36px] p-2 rounded-lg bg-black/70 border border-purple-500/40 text-purple-200 flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-3">
        {def.illustration ? (
          <img
            src={def.illustration}
            alt={`Illustration officielle de ${def.name}`}
            className="w-full rounded-xl border border-purple-500/40"
          />
        ) : (
          <div className="w-full aspect-[3/2] rounded-xl border border-dashed border-stone-700 bg-black/60 flex flex-col items-center justify-center gap-2 text-center px-4">
            <Lock className="w-6 h-6 text-stone-500" />
            <div className="text-xs text-stone-400">
              Illustration en attente d’étude et de validation.
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
          <div className="p-2.5 rounded-lg bg-black/50 border border-stone-800 space-y-1">
            <div className="text-purple-300 font-bold uppercase tracking-wider text-[10px]">
              Identité
            </div>
            <div className="text-stone-300">Catégorie : <strong className="text-amber-200">Mythique</strong></div>
            <div className="text-stone-300">Race : <strong className="text-amber-200">{def.raceLabel}</strong></div>
            <div className="text-stone-300">Classe : <strong className="text-amber-200">{def.classLabel}</strong></div>
            {def.gender && (
              <div className="text-stone-300">
                Sexe : <strong className="text-amber-200">{def.gender === 'feminin' ? 'Féminin' : 'Masculin'}</strong>
              </div>
            )}
            <div className="text-stone-300">Rang : <strong className="text-amber-200">Mythique ★★★★★</strong></div>
          </div>

          <div className="p-2.5 rounded-lg bg-black/50 border border-stone-800 space-y-1">
            <div className="text-purple-300 font-bold uppercase tracking-wider text-[10px]">
              Compétence ultime
            </div>
            <div className="text-amber-100 font-bold">{def.ultimate.name}</div>
            <div className="text-stone-300 leading-relaxed">{def.ultimate.description}</div>
            <div className="text-stone-400">Cible : {def.ultimate.targetLabel}</div>
            <div className="flex items-center gap-1 text-amber-300 font-bold">
              <Zap className="w-3.5 h-3.5" /> {def.ultimate.energyCost} énergie
            </div>
            {def.ultimate.powerNote && (
              <div className="text-[10px] text-stone-500 italic">{def.ultimate.powerNote}</div>
            )}
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-black/50 border border-stone-800">
          <div className="text-purple-300 font-bold uppercase tracking-wider text-[10px] mb-1">
            Description
          </div>
          <p className="text-[11px] text-stone-300 leading-relaxed">{def.lore}</p>
        </div>

        {def.strengths.length > 0 && (
          <div className="p-2.5 rounded-lg bg-black/50 border border-stone-800">
            <div className="text-purple-300 font-bold uppercase tracking-wider text-[10px] mb-1">
              Points forts
            </div>
            <ul className="space-y-0.5">
              {def.strengths.map((s) => (
                <li key={s} className="text-[11px] text-stone-300 flex items-start gap-1.5">
                  <Star className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                  {s}
                </li>
              ))}
            </ul>
          </div>
        )}

        {def.ultimate.targetLabel.includes('définir') && (
          <div className="p-2.5 rounded-lg bg-amber-950/40 border border-amber-600/40 text-[11px] text-amber-100 flex items-start gap-2">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              Éléments en attente d’étude (apparence / compétence). Aucune donnée n’est inventée :
              ils seront ajoutés après validation du créateur de S-Gravare.
            </span>
          </div>
        )}
      </div>
    </div>
  </div>
);

export const MythicMercenariesView: React.FC<MythicMercenariesViewProps> = ({
  state,
  onRecruitMythic,
  onToggleDeployMythic,
  onLevelUpMythic,
  onBuyMythicEquipment,
  onUpgradeMythicEquipment,
  onAwakenMythicEquipment,
}) => {
  const [openDetail, setOpenDetail] = useState<MythicMercenaryDef | null>(null);
  const ownedMythic = state.mythicMercenaries || [];

  return (
    <div className="space-y-3">
      {/* Bandeau catégorie */}
      <div className="obsidian-panel rounded-xl p-4 bg-gradient-to-r from-purple-950/60 via-[#150f1c] to-[#0d0912] border border-purple-500/45">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-purple-950/80 border border-purple-400/60 flex items-center justify-center shrink-0">
            <Crown className="w-5 h-5 text-purple-300" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-[0.2em] text-purple-300 font-bold">
              Catégorie indépendante • Humain / Démon / Triad non concernés
            </div>
            <h2 className="font-display text-lg font-black text-amber-100">Mythiques</h2>
            <p className="text-[11px] text-stone-300 leading-relaxed mt-0.5">
              Un catalogue à part, réservé aux créatures légendaires. Chaque mythique possède{' '}
              <strong className="text-purple-200">une seule compétence ultime (100 énergie)</strong> et{' '}
              <strong className="text-purple-200">quatre équipements individuels</strong> liés à lui.
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[10px] text-stone-400">
              <span className="inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-400" /> {MYTHIC_MERCENARIES.length} fiches
              </span>
              <span className="inline-flex items-center gap-1">
                <Check className="w-3 h-3 text-emerald-400" />{' '}
                {MYTHIC_MERCENARIES.filter((m) => m.statut === 'valide').length} validées
              </span>
              <span className="inline-flex items-center gap-1">
                <Lock className="w-3 h-3 text-stone-500" />{' '}
                {MYTHIC_MERCENARIES.filter((m) => m.statut === 'en_attente').length} en attente
              </span>
            </div>
          </div>
        </div>
      </div>

      {MYTHIC_CATEGORY_LOCKED && (
        <div className="rounded-xl bg-stone-900/70 border border-stone-700/70 p-3 flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <div className="text-[11px] text-stone-300 leading-relaxed">
            <strong className="text-amber-200 uppercase tracking-wider">Catégorie verrouillée</strong>{' '}
            — {MYTHIC_LOCK_MESSAGE}
          </div>
        </div>
      )}

      {/* Fiches */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {MYTHIC_MERCENARIES.map((def) => {
          const owned = ownedMythic.find((m) => m.id === def.id);
          const pending = def.statut === 'en_attente';
          const equipment = state.mythicEquipment?.[def.id] || [];
          const lvlCost = owned ? Math.round(400 * Math.pow(1.32, owned.level - 1)) : 0;

          return (
            <div
              key={def.id}
              className={`obsidian-card rounded-xl border overflow-hidden flex flex-col ${
                owned?.deployed
                  ? 'border-purple-400 shadow-[0_0_18px_rgba(168,85,247,0.25)]'
                  : owned
                    ? 'border-purple-600/50'
                    : pending
                      ? 'border-stone-800 opacity-80'
                      : 'border-amber-600/40'
              }`}
            >
              {/* Visuel officiel */}
              <div className="relative h-40 sm:h-44 bg-black/60">
                {def.combatArt ? (
                  <img
                    src={def.combatArt}
                    alt={`${def.name} — illustration officielle`}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-center px-4">
                    <Lock className="w-5 h-5 text-stone-500" />
                    <span className="text-[11px] text-stone-400">
                      Apparence en attente d’étude
                    </span>
                  </div>
                )}
                <div className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/80 border border-purple-400/70 text-[9px] font-bold uppercase tracking-wider text-purple-200">
                  <Crown className="w-2.5 h-2.5" /> Mythique
                </div>
                <div className="absolute top-2 right-2 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-black/80 border border-amber-500/60 text-[9px] text-amber-300">
                  {'★'.repeat(5)}
                </div>
                {owned?.deployed && (
                  <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-purple-600/90 text-[9px] font-bold uppercase text-white">
                    Déployé
                  </div>
                )}
              </div>

              <div className="p-3 space-y-2 flex-1 flex flex-col">
                <div>
                  <h3 className="font-display font-bold text-sm text-amber-100">{def.name}</h3>
                  <div className="text-[10px] text-stone-400">
                    {def.raceLabel} · {def.classLabel}
                  </div>
                </div>

                {/* Compétence ultime */}
                <div className="p-2 rounded-lg bg-black/50 border border-purple-800/50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-purple-200 truncate">
                      ⚡ {def.ultimate.name}
                    </span>
                    <span className="text-[10px] text-amber-300 font-bold flex items-center gap-0.5 shrink-0">
                      <Zap className="w-2.5 h-2.5" /> {def.ultimate.energyCost}
                    </span>
                  </div>
                  <div className="text-[10px] text-stone-400 leading-snug">
                    {def.ultimate.description}
                  </div>
                </div>

                {/* Équipements individuels */}
                <div className="p-2 rounded-lg bg-black/35 border border-stone-800">
                  <div className="text-[9px] uppercase tracking-wider text-stone-400 font-bold mb-1">
                    Équipements liés (non transférables)
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {MYTHIC_EQUIPMENT_CATALOG.map((item) => {
                      const own = equipment.find((e) => e.slot === item.slot);
                      const acquired = Boolean(own?.acquired);
                      return (
                        <div
                          key={item.slot}
                          className={`rounded-md border px-1.5 py-1 text-[10px] ${
                            acquired
                              ? 'bg-amber-950/40 border-amber-600/50 text-amber-100'
                              : 'bg-black/50 border-stone-700/60 text-stone-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate">
                              {slotIcons[item.slot]} {item.name}
                            </span>
                            {acquired && (
                              <span className="text-[9px] text-amber-300 shrink-0">
                                Niv.{own?.level ?? 1} • Éveil {own?.awakening ?? 0}/10
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {owned && !MYTHIC_CATEGORY_LOCKED && (
                    <div className="grid grid-cols-2 gap-1 mt-1">
                      {MYTHIC_EQUIPMENT_CATALOG.map((item) => {
                        const own = equipment.find((e) => e.slot === item.slot);
                        const acquired = Boolean(own?.acquired);
                        const cost = acquired ? 150 * (own?.level ?? 1) : item.priceDiamonds;
                        return (
                          <button
                            key={`buy_${item.slot}`}
                            type="button"
                            disabled={state.rubies < cost}
                            onClick={() =>
                              acquired
                                ? onUpgradeMythicEquipment(def.id, item.slot)
                                : onBuyMythicEquipment(def.id, item.slot)
                            }
                            className={`rounded-md px-1.5 py-1 text-[9px] font-bold flex items-center justify-center gap-1 ${
                              state.rubies >= cost
                                ? 'gold-btn text-amber-50 cursor-pointer'
                                : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                            }`}
                          >
                            <Gem className="w-2.5 h-2.5" />
                            {acquired ? 'Améliorer' : 'Acheter'} {cost}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {owned && !MYTHIC_CATEGORY_LOCKED && (
                    <div className="grid grid-cols-2 gap-1 mt-1">
                      {MYTHIC_EQUIPMENT_CATALOG.map((item) => {
                        const own = equipment.find((e) => e.slot === item.slot);
                        if (!own?.acquired) return null;
                        const awaken = own.awakening || 0;
                        const maxed = awaken >= 10;
                        return (
                          <button
                            key={`awk_${item.slot}`}
                            type="button"
                            disabled={maxed}
                            onClick={() => onAwakenMythicEquipment(def.id, item.slot)}
                            className={`rounded-md px-1.5 py-1 text-[9px] font-bold flex items-center justify-center gap-1 ${
                              maxed
                                ? 'bg-emerald-950/50 border border-emerald-700/40 text-emerald-300 cursor-not-allowed'
                                : 'bg-fuchsia-950/60 border border-fuchsia-600/50 text-fuchsia-100 cursor-pointer'
                            }`}
                            title="Éveiller avec des cristaux (propre à ce mercenaire)"
                          >
                            ✨ {maxed ? 'Éveil MAX' : `Éveil ${awaken}→${awaken + 1}`}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="mt-auto space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setOpenDetail(def)}
                    className="w-full py-1.5 rounded-lg bg-black/60 border border-purple-600/50 text-[11px] font-bold text-purple-200 hover:border-purple-400 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Info className="w-3.5 h-3.5" />
                    Voir la fiche complète
                  </button>

                  {pending ? (
                    <div className="w-full py-2 rounded-lg bg-stone-900 border border-stone-800 text-[10px] text-stone-500 text-center uppercase tracking-wider font-bold">
                      En attente de validation
                    </div>
                  ) : !owned ? (
                    <button
                      type="button"
                      disabled={MYTHIC_CATEGORY_LOCKED || state.rubies < 200}
                      onClick={() => onRecruitMythic(def.id)}
                      title={MYTHIC_CATEGORY_LOCKED ? MYTHIC_LOCK_MESSAGE : undefined}
                      className={`w-full py-2 rounded-xl font-display font-bold text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 ${
                        MYTHIC_CATEGORY_LOCKED
                          ? 'bg-stone-900 border border-stone-700 text-stone-500 cursor-not-allowed'
                          : state.rubies >= 200
                            ? 'crimson-btn text-amber-100 cursor-pointer'
                            : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      {MYTHIC_CATEGORY_LOCKED ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : (
                        <UserPlus className="w-3.5 h-3.5" />
                      )}
                      {MYTHIC_CATEGORY_LOCKED
                        ? 'Verrouillé (révision en cours)'
                        : 'Sceller le pacte mythique (💎 200)'}
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={MYTHIC_CATEGORY_LOCKED || state.silver < lvlCost}
                        onClick={() => onLevelUpMythic(def.id)}
                        className={`py-1.5 rounded-lg text-[10px] font-bold ${
                          state.silver >= lvlCost
                            ? 'gold-btn text-amber-50 cursor-pointer'
                            : 'bg-stone-900 text-stone-500 border border-stone-800 cursor-not-allowed'
                        }`}
                      >
                        Niv.{owned.level} → +1 (🪙 {lvlCost})
                      </button>
                      <button
                        type="button"
                        disabled={MYTHIC_CATEGORY_LOCKED}
                        onClick={() => onToggleDeployMythic(def.id)}
                        className={`py-1.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                          owned.deployed
                            ? 'bg-purple-800/80 border-purple-400 text-white'
                            : 'bg-black/60 border-amber-500/40 text-amber-200'
                        }`}
                      >
                        {owned.deployed ? (
                          <span className="inline-flex items-center gap-1 justify-center">
                            <Check className="w-3 h-3" /> Déployé
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 justify-center">
                            <Swords className="w-3 h-3" /> Déployer
                          </span>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Règles rappelées */}
      <div className="obsidian-panel rounded-xl p-3.5 border border-stone-800">
        <div className="text-[10px] uppercase tracking-[0.18em] text-purple-300 font-bold mb-1.5 flex items-center gap-1.5">
          <Hammer className="w-3.5 h-3.5" /> Règles validées de la catégorie mythique
        </div>
        <ul className="space-y-1">
          {MYTHIC_RULES_SUMMARY.map((rule) => (
            <li key={rule} className="text-[10px] text-stone-400 flex items-start gap-1.5 leading-relaxed">
              <span className="text-purple-400 shrink-0">•</span>
              {rule}
            </li>
          ))}
        </ul>
      </div>

      {openDetail && <MythicDetailModal def={openDetail} onClose={() => setOpenDetail(null)} />}
    </div>
  );
};
