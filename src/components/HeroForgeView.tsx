import React, { useState } from 'react';
import { GEM_META, RARITY_META, SLOT_META, TITAN_SETS_META } from '../data/content';
import {
  CLASSES,
  LINEAGES,
  MENTOR_NPCS,
  getHeroPortrait,
  normalizeGenderId,
  normalizeLineageId,
} from '../data/loreAndClasses';
import {
  getGemBonusValue,
  getItemEffectiveStats,
  getItemPower,
  parseGemKey,
} from '../engine/statsAndCombat';
import {
  ClassId,
  ComputedStats,
  EquipSlot,
  EquipmentItem,
  GameSaveState,
  GemColor,
  GenderId,
  HeroTraining,
  LineageId,
} from '../types/game';
import {
  ArrowUpCircle,
  Dumbbell,
  Gem,
  Hammer,
  Package,
  Shield,
  Sparkles,
  Trash2,
  UserCog,
} from 'lucide-react';

interface HeroForgeViewProps {
  state: GameSaveState;
  stats: ComputedStats;
  onEquipItem: (item: EquipmentItem) => void;
  onSellItem: (itemId: string) => void;
  onSellAllCommonRare: () => void;
  onTrainStat: (stat: keyof HeroTraining) => void;
  onRefineSlot: (slot: EquipSlot) => { ok: boolean; msg: string };
  onForgeRelicChest: (tier: 'silver' | 'ruby') => EquipmentItem | null;
  onBuyGemPouch: () => void;
  onSocketGem: (slot: EquipSlot, gemKey: string) => void;
  onFuseGems: (gemKey: string) => void;
  onUpdateHeroIdentity: (
    name: string,
    lineage: LineageId,
    gender: GenderId,
    classId: ClassId
  ) => void;
}

const ALL_SLOTS: EquipSlot[] = [
  'weapon',
  'offhand',
  'helm',
  'armor',
  'pauldrons',
  'gloves',
  'boots',
  'ring',
];

/**
 * Portrait de héros robuste : si l'image tarde, échoue ou n'occupe pas encore sa
 * boîte (ce qui provoquait un artefact visuel de « grain » sur certains mobiles),
 * on affiche un fond sombre stable au lieu du rendu corrompu.
 */
const HeroPortrait: React.FC<{
  src: string;
  alt: string;
  className?: string;
}> = ({ src, alt, className = '' }) => {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  return (
    <span
      className={`relative overflow-hidden bg-[#0b0810] block ${className}`}
      style={{ backgroundImage: 'linear-gradient(160deg, #1b141f 0%, #0a070d 100%)' }}
    >
      {!failed && (
        <img
          src={src}
          alt={alt}
          loading="eager"
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`w-full h-full object-cover object-top transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
      {!loaded && (
        <span className="absolute inset-0 flex items-center justify-center text-amber-500/40 text-[10px] font-bold">
          ⚔
        </span>
      )}
    </span>
  );
};

export const HeroForgeView: React.FC<HeroForgeViewProps> = ({
  state,
  stats,
  onEquipItem,
  onSellItem,
  onSellAllCommonRare,
  onTrainStat,
  onRefineSlot,
  onForgeRelicChest,
  onBuyGemPouch,
  onSocketGem,
  onFuseGems,
  onUpdateHeroIdentity,
}) => {
  const [subTab, setSubTab] = useState<'gear' | 'gems' | 'training' | 'forge'>('gear');
  const [selectedRefineSlot, setSelectedRefineSlot] = useState<EquipSlot>('weapon');
  const [selectedSocketSlot, setSelectedSocketSlot] = useState<EquipSlot>('weapon');
  const [forgeNotice, setForgeNotice] = useState<string | null>(null);
  const [showIdentityEditor, setShowIdentityEditor] = useState<boolean>(false);
  const [editName, setEditName] = useState<string>(state.heroName);
  const [editLineage, setEditLineage] = useState<LineageId>(normalizeLineageId(state.lineage));
  const [editGender, setEditGender] = useState<GenderId>(normalizeGenderId(state.gender));
  const [editClass, setEditClass] = useState<ClassId>(state.classId);

  const lineage = LINEAGES[normalizeLineageId(state.lineage)];
  const gender = normalizeGenderId(state.gender);
  const heroPortrait = getHeroPortrait(state.lineage, state.gender);
  const cls = CLASSES[state.classId] || CLASSES.executeur;

  const getTrainingCost = (lvl: number) => Math.round(90 * Math.pow(1.26, lvl));

  const selectedItem = state.equipped[selectedRefineSlot];
  const refineSilverCost = selectedItem
    ? Math.round(140 * Math.pow(1.38, selectedItem.refineLevel))
    : 0;
  const refineSuccessChance = selectedItem
    ? Math.max(40, 100 - selectedItem.refineLevel * 5)
    : 100;

  const ownedGemEntries = Object.entries(state.gemsInventory || {}).filter(
    ([, count]) => count > 0
  );

  return (
    <div className="space-y-3">
      {/* Sub-Navigation */}
      <div className="obsidian-panel rounded-xl p-2 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        <button
          type="button"
          onClick={() => setSubTab('gear')}
          className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'gear'
              ? 'gold-btn text-amber-50'
              : 'bg-black/45 text-stone-300 border border-stone-800'
          }`}
        >
          <Shield className="w-4 h-4" /> Reliques & Sets
        </button>

        <button
          type="button"
          onClick={() => setSubTab('gems')}
          className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'gems'
              ? 'bg-purple-800 border border-purple-400 text-white'
              : 'bg-black/45 text-stone-300 border border-stone-800'
          }`}
        >
          <Gem className="w-4 h-4 text-purple-300" /> Gemmes & Châsses
        </button>

        <button
          type="button"
          onClick={() => setSubTab('training')}
          className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'training'
              ? 'gold-btn text-amber-50'
              : 'bg-black/45 text-stone-300 border border-stone-800'
          }`}
        >
          <Dumbbell className="w-4 h-4" /> Entraînement
        </button>

        <button
          type="button"
          onClick={() => setSubTab('forge')}
          className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'forge'
              ? 'crimson-btn text-amber-100'
              : 'bg-black/45 text-stone-300 border border-stone-800'
          }`}
        >
          <Hammer className="w-4 h-4" /> Forge (+15)
        </button>
      </div>

      {/* TAB 1: EQUIPMENT, SETS & INVENTORY */}
      {subTab === 'gear' && (
        <div className="space-y-3">
          <div className="obsidian-panel rounded-xl p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 mb-3 border-b border-amber-700/25">
              <div className="flex items-center gap-3">
                <HeroPortrait
                  src={heroPortrait}
                  alt={state.heroName}
                  className="w-16 h-16 rounded-xl border-2 border-amber-400 shrink-0"
                />
                <div className="flex-1">
                  <h2 className="text-lg font-extrabold text-amber-100">
                    {state.heroName} — Niv.{state.level}
                  </h2>
                  <p className="text-xs text-stone-400">
                    {lineage.name} ({gender === 'femme' ? 'Femme' : 'Homme'}) • {cls.name} • Puissance :{' '}
                    <strong className="text-amber-300">{stats.power}</strong>
                  </p>
                  {(state.purityPoints > 0 || state.corruptionPoints > 0) && (
                    <div className="text-[11px] text-amber-300 mt-1">
                      Alignement des Éclats : ☀️ Pureté {state.purityPoints} | 🌑 Abîme{' '}
                      {state.corruptionPoints}
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditName(state.heroName);
                  setEditLineage(normalizeLineageId(state.lineage));
                  setEditGender(normalizeGenderId(state.gender));
                  setEditClass(state.classId);
                  setShowIdentityEditor(!showIdentityEditor);
                }}
                className="self-start sm:self-center px-3 py-1.5 rounded-lg obsidian-card text-xs font-bold text-amber-300 hover:text-amber-100 flex items-center gap-1.5 cursor-pointer"
              >
                <UserCog className="w-4 h-4" />
                {showIdentityEditor ? 'Fermer' : 'Modifier Race / Genre'}
              </button>
            </div>

            {showIdentityEditor && (
              <div className="mb-4 p-3.5 rounded-xl bg-black/60 border border-amber-500/45 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  ✨ Métamorphose du Héros (Sans perte de niveau ni d’objets)
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">Nom du Héros</label>
                    <input
                      type="text"
                      maxLength={20}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full bg-[#0b080d] border border-amber-600/40 rounded-lg px-3 py-1.5 text-xs text-amber-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">Genre</label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['homme', 'femme'] as GenderId[]).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setEditGender(g)}
                          className={`py-1.5 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                            editGender === g
                              ? 'bg-amber-900/60 border-amber-400 text-amber-100'
                              : 'bg-black/50 border-stone-700 text-stone-300'
                          }`}
                        >
                          {g === 'homme' ? '♂ Homme' : '♀ Femme'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-stone-400 mb-1">
                    Race (Humain • Démon • Triad)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['humain', 'demon', 'triad'] as LineageId[]).map((id) => {
                      const l = LINEAGES[id];
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setEditLineage(id)}
                          className={`p-2 rounded-lg border text-left flex items-center gap-2 cursor-pointer ${
                            editLineage === id
                              ? 'bg-amber-950/60 border-amber-400'
                              : 'bg-black/45 border-stone-700'
                          }`}
                        >
                          <HeroPortrait
                            src={getHeroPortrait(id, editGender)}
                            alt={l.name}
                            className="w-9 h-9 rounded shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-amber-100 truncate">{l.name}</div>
                            <div className="text-[10px] text-stone-400 truncate">{l.passiveName}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-stone-400 mb-1">Classe de Combat</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(Object.keys(CLASSES) as ClassId[]).map((cid) => (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => setEditClass(cid)}
                        className={`py-1.5 px-2.5 rounded-lg border text-xs font-bold text-left cursor-pointer ${
                          editClass === cid
                            ? 'bg-red-950/60 border-amber-400 text-amber-100'
                            : 'bg-black/45 border-stone-700 text-stone-300'
                        }`}
                      >
                        {CLASSES[cid].name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateHeroIdentity(
                        editName.trim() || state.heroName,
                        editLineage,
                        editGender,
                        editClass
                      );
                      setShowIdentityEditor(false);
                    }}
                    className="px-4 py-2 rounded-lg gold-btn text-xs font-bold text-amber-50 cursor-pointer"
                  >
                    ✓ Appliquer les Modifications
                  </button>
                </div>
              </div>
            )}

            {/* Active Titan Set Bonuses */}
            {stats.activeSets.length > 0 && (
              <div className="mb-3 p-2.5 rounded-lg bg-amber-950/35 border border-amber-400/50 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  👑 Bonus de Panoplies de Titans Actifs :
                </div>
                {stats.activeSets.map((s) => (
                  <div key={s.setId} className="text-xs text-amber-100">
                    • <strong>{s.name}</strong> ({s.count} pcs) —{' '}
                    <span className="text-emerald-300">
                      {TITAN_SETS_META[s.setId].twoPieceDesc}
                      {s.count >= 4 ? ` | ${TITAN_SETS_META[s.setId].fourPieceDesc}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 mb-2">
              Reliques Équipées (8 Emplacements)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_SLOTS.map((slot) => {
                const item = state.equipped[slot];
                const meta = SLOT_META[slot];
                const socketedGemKey = state.socketedGems?.[slot];
                const parsedGem = socketedGemKey ? parseGemKey(socketedGemKey) : null;

                if (!item) {
                  return (
                    <div
                      key={slot}
                      className="p-2.5 rounded-lg bg-black/35 border border-dashed border-stone-700/70 flex items-center justify-between text-stone-500 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="text-lg opacity-60">{meta.icon}</span>
                        <span>{meta.label} — Vide</span>
                      </div>
                      {parsedGem && (
                        <span className="text-[10px] text-purple-300">
                          {GEM_META[parsedGem.color].icon} Rang {parsedGem.tier}
                        </span>
                      )}
                    </div>
                  );
                }

                const rMeta = RARITY_META[item.rarity];
                const eff = getItemEffectiveStats(item);
                return (
                  <div
                    key={slot}
                    className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${rMeta.bgClass} ${rMeta.borderClass}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xl shrink-0">{meta.icon}</span>
                      <div className="min-w-0">
                        <div className={`font-display font-bold text-xs truncate ${rMeta.colorClass}`}>
                          {item.name}{' '}
                          {item.refineLevel > 0 && (
                            <span className="text-amber-200">+{item.refineLevel}</span>
                          )}
                        </div>
                        {item.setId && (
                          <div className="text-[10px] text-amber-300/90 truncate">
                            👑 {TITAN_SETS_META[item.setId].name}
                          </div>
                        )}
                        <div className="text-[10px] text-stone-300 flex flex-wrap gap-2 mt-0.5">
                          {eff.atk > 0 && <span>⚔️+{eff.atk}</span>}
                          {eff.hp > 0 && <span>❤️+{eff.hp}</span>}
                          {eff.def > 0 && <span>🛡️+{eff.def}</span>}
                          {eff.crit > 0 && <span>💥+{eff.crit}%</span>}
                          {parsedGem && (
                            <span className="text-purple-300 font-semibold">
                              {GEM_META[parsedGem.color].icon} Gemme R.{parsedGem.tier}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedRefineSlot(slot);
                        setSubTab('forge');
                      }}
                      className="px-2 py-1 rounded bg-black/55 border border-amber-500/40 text-[10px] text-amber-300 hover:text-white shrink-0 cursor-pointer"
                    >
                      Forger +
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bag / Inventory */}
          <div className="obsidian-panel rounded-xl p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                <Package className="w-4 h-4" /> Sac de Butin ({state.inventory.length} objets)
              </div>
              {state.inventory.some((i) => i.rarity === 'common' || i.rarity === 'rare') && (
                <button
                  type="button"
                  onClick={onSellAllCommonRare}
                  className="px-2.5 py-1 rounded-lg bg-stone-900 border border-stone-700 text-[11px] text-stone-300 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" /> Recycler Fer/Acier
                </button>
              )}
            </div>

            {state.inventory.length === 0 ? (
              <p className="text-xs text-stone-400 py-4 text-center">
                Votre sac est vide. Combattez en Campagne, Fosse ou ouvrez un Coffre dans la Forge !
              </p>
            ) : (
              <div className="space-y-2">
                {state.inventory.map((item) => {
                  const rMeta = RARITY_META[item.rarity];
                  const currentEq = state.equipped[item.slot];
                  const deltaPower =
                    getItemPower(item) - (currentEq ? getItemPower(currentEq) : 0);

                  return (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${rMeta.bgClass} ${rMeta.borderClass}`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="text-xl">{SLOT_META[item.slot].icon}</span>
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`font-display font-bold text-xs ${rMeta.colorClass}`}>
                              {item.name}
                            </span>
                            {item.setId && (
                              <span className="text-[10px] px-1.5 rounded bg-amber-950/90 border border-amber-500/40 text-amber-300">
                                Set {item.setId}
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-bold px-1.5 rounded ${
                                deltaPower >= 0
                                  ? 'bg-emerald-950/90 text-emerald-300'
                                  : 'bg-stone-900 text-stone-400'
                              }`}
                            >
                              {deltaPower >= 0 ? `+${deltaPower} PR ▲` : `${deltaPower} PR ▼`}
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-300 flex gap-2.5 mt-0.5">
                            {item.atk > 0 && <span>⚔️ +{item.atk}</span>}
                            {item.hp > 0 && <span>❤️ +{item.hp}</span>}
                            {item.def > 0 && <span>🛡️ +{item.def}</span>}
                            {item.crit > 0 && <span>💥 +{item.crit}%</span>}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => onEquipItem(item)}
                          className="px-3 py-1 rounded-lg gold-btn text-xs font-bold text-amber-50 cursor-pointer"
                        >
                          Équiper
                        </button>
                        <button
                          type="button"
                          onClick={() => onSellItem(item.id)}
                          className="px-2.5 py-1 rounded-lg bg-black/60 border border-stone-700 text-xs text-stone-300 hover:text-amber-300 cursor-pointer"
                        >
                          +{item.sellValue} 🪙
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: GEMS & RUNIC SOCKETING */}
      {subTab === 'gems' && (
        <div className="space-y-3">
          <div className="obsidian-panel rounded-xl p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 mb-3 border-b border-purple-700/30">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-amber-100">
                  💎 Sertissage Runique & Fusion de Gemmes
                </h2>
                <p className="text-xs text-stone-300">
                  Choisissez un emplacement ci-dessous pour y enchâsser une Gemme, ou fusionnez <strong>3 Gemmes identiques</strong> vers le Rang supérieur (jusqu’au Rang V) !
                </p>
              </div>
              <button
                type="button"
                disabled={state.silver < 280}
                onClick={onBuyGemPouch}
                className={`px-4 py-2 rounded-xl text-xs font-bold shrink-0 ${
                  state.silver >= 280
                    ? 'gold-btn text-amber-50 cursor-pointer'
                    : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                }`}
              >
                💎 Bourse de Gemme (🪙 280)
              </button>
            </div>

            {/* 8 Slots Socket Selector */}
            <div className="text-xs font-bold uppercase tracking-wider text-purple-300 mb-2">
              1. Choisir la Châsse d’Équipement à Sertir :
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
              {ALL_SLOTS.map((slot) => {
                const gKey = state.socketedGems?.[slot];
                const parsed = gKey ? parseGemKey(gKey) : null;
                const active = selectedSocketSlot === slot;

                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setSelectedSocketSlot(slot)}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      active
                        ? 'bg-purple-950/65 border-purple-400'
                        : 'bg-black/45 border-stone-800 hover:border-purple-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-base">{SLOT_META[slot].icon}</span>
                      <span className="text-[10px] text-stone-400">{SLOT_META[slot].label}</span>
                    </div>
                    <div className="text-xs font-bold mt-1 text-amber-100">
                      {parsed ? (
                        <span className={GEM_META[parsed.color].colorClass}>
                          {GEM_META[parsed.color].icon} Rang {parsed.tier} (+
                          {getGemBonusValue(parsed.color, parsed.tier)}{' '}
                          {GEM_META[parsed.color].statLabel})
                        </span>
                      ) : (
                        <span className="text-stone-500">Châsse Vide</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Gem Bag */}
            <div className="text-xs font-bold uppercase tracking-wider text-amber-300 mb-2">
              2. Vos Gemmes disponibles (Sertir sur {SLOT_META[selectedSocketSlot].label} ou Fusionner x3) :
            </div>
            {ownedGemEntries.length === 0 ? (
              <p className="text-xs text-stone-400 py-3">
                Aucune gemme en réserve. Ouvrez une Bourse de Gemme ou gagnez des combats !
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ownedGemEntries.map(([gKey, count]) => {
                  const parsed = parseGemKey(gKey);
                  if (!parsed) return null;
                  const meta = GEM_META[parsed.color as GemColor];
                  const bonus = getGemBonusValue(parsed.color, parsed.tier);

                  return (
                    <div
                      key={gKey}
                      className="obsidian-card rounded-xl p-3 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className={`font-display font-bold text-xs ${meta.colorClass}`}>
                          {meta.icon} {meta.name} — Rang {parsed.tier} (x{count})
                        </div>
                        <div className="text-[11px] text-stone-300">
                          Effet : +{bonus} {meta.statLabel}
                        </div>
                      </div>

                      <div className="flex gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSocketGem(selectedSocketSlot, gKey)}
                          className="px-2.5 py-1.5 rounded-lg bg-purple-800 hover:bg-purple-700 text-[11px] font-bold text-white cursor-pointer"
                        >
                          Sertir
                        </button>
                        {count >= 3 && parsed.tier < 5 && (
                          <button
                            type="button"
                            onClick={() => onFuseGems(gKey)}
                            className="px-2.5 py-1.5 rounded-lg gold-btn text-[11px] font-bold text-amber-50 cursor-pointer"
                          >
                            Fusion x3 ▲
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PERMANENT TRAINING HALL */}
      {subTab === 'training' && (
        <div className="obsidian-panel rounded-xl p-4 space-y-3">
          <div>
            <h2 className="text-lg font-extrabold text-amber-100">
              Salle d’Entraînement des Maîtres d’Armes
            </h2>
            <p className="text-xs text-stone-300 mt-0.5">
              Investissez votre Argent pour renforcer définitivement les statistiques de base de votre Héros !
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {[
              {
                key: 'atkLevel' as const,
                title: 'Force Brute',
                icon: '⚔️',
                lvl: state.training.atkLevel,
                desc: '+6 Force de base permanente par niveau',
              },
              {
                key: 'hpLevel' as const,
                title: 'Vitalité de Sang',
                icon: '❤️',
                lvl: state.training.hpLevel,
                desc: '+38 Points de Vie max de base par niveau',
              },
              {
                key: 'defLevel' as const,
                title: 'Endurance d’Acier',
                icon: '🛡️',
                lvl: state.training.defLevel,
                desc: '+4 Armure permanente par niveau',
              },
              {
                key: 'critLevel' as const,
                title: 'Instinct Meurtrier',
                icon: '💥',
                lvl: state.training.critLevel,
                desc: '+0.75% Chance Critique permanente par niveau',
              },
            ].map((row) => {
              const cost = getTrainingCost(row.lvl);
              const canAfford = state.silver >= cost;

              return (
                <div
                  key={row.key}
                  className="obsidian-card rounded-xl p-3.5 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-display font-bold text-sm text-amber-100">
                        {row.icon} {row.title}
                      </span>
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-amber-950/80 border border-amber-500/40 text-amber-300">
                        Rang {row.lvl}
                      </span>
                    </div>
                    <p className="text-xs text-stone-400 mt-1">{row.desc}</p>
                  </div>

                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => onTrainStat(row.key)}
                    className={`w-full py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-between ${
                      canAfford
                        ? 'gold-btn text-amber-50 cursor-pointer'
                        : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                    }`}
                  >
                    <span className="flex items-center gap-1">
                      <ArrowUpCircle className="w-4 h-4" /> Entraîner (+1)
                    </span>
                    <span>🪙 {cost.toLocaleString('fr-FR')}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: TORVALD'S CURSED FORGE & RELIC CHESTS */}
      {subTab === 'forge' && (
        <div className="space-y-3">
          <div className="obsidian-panel rounded-xl p-4">
            <div className="flex items-center gap-3 mb-3">
              <HeroPortrait
                src={MENTOR_NPCS.torvald.portrait}
                alt={MENTOR_NPCS.torvald.name}
                className="w-14 h-14 rounded-xl border border-orange-500/60 shrink-0"
              />
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-amber-100">
                  {MENTOR_NPCS.torvald.name} — Raffinage Maudit (+1 à +15)
                </h2>
                <p className="text-xs text-stone-300">
                  « Chaque coup de marteau augmente les stats de ton équipement de +12% ! »
                </p>
              </div>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 mb-3">
              {ALL_SLOTS.map((slot) => {
                const it = state.equipped[slot];
                const active = selectedRefineSlot === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => {
                      setSelectedRefineSlot(slot);
                      setForgeNotice(null);
                    }}
                    className={`p-2 rounded-lg border text-center transition cursor-pointer ${
                      active
                        ? 'bg-amber-950/70 border-amber-400'
                        : 'bg-black/45 border-stone-800 hover:border-amber-600/40'
                    }`}
                  >
                    <div className="text-lg">{SLOT_META[slot].icon}</div>
                    <div className="text-[10px] text-amber-200 font-bold">
                      {it ? `+${it.refineLevel}` : 'Vide'}
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedItem ? (
              <div className="p-3.5 rounded-xl bg-black/55 border border-amber-600/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div
                    className={`font-display font-bold text-sm sm:text-base ${
                      RARITY_META[selectedItem.rarity].colorClass
                    }`}
                  >
                    {selectedItem.name} +{selectedItem.refineLevel} → +
                    {Math.min(15, selectedItem.refineLevel + 1)}
                  </div>
                  <div className="text-xs text-stone-300 mt-1">
                    Chance de réussite :{' '}
                    <strong className="text-amber-300">{refineSuccessChance}%</strong> • Bonus :{' '}
                    <strong className="text-emerald-300">+{selectedItem.refineLevel * 12}% stats</strong>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={
                    selectedItem.refineLevel >= 15 || state.silver < refineSilverCost
                  }
                  onClick={() => {
                    const res = onRefineSlot(selectedRefineSlot);
                    setForgeNotice(res.msg);
                  }}
                  className={`px-4 py-2.5 rounded-xl font-display font-bold text-xs uppercase tracking-wider shrink-0 ${
                    selectedItem.refineLevel >= 15 || state.silver < refineSilverCost
                      ? 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                      : 'crimson-btn text-amber-100 cursor-pointer'
                  }`}
                >
                  {selectedItem.refineLevel >= 15
                    ? 'MAX +15 ATTEINT'
                    : `🔨 Raffiner (🪙 ${refineSilverCost})`}
                </button>
              </div>
            ) : (
              <p className="text-xs text-stone-400 text-center py-3">
                Aucun objet équipé sur cet emplacement.
              </p>
            )}

            {forgeNotice && (
              <div className="mt-2.5 p-2.5 rounded-lg bg-amber-950/50 border border-amber-400/50 text-xs text-amber-100 font-semibold">
                {forgeNotice}
              </div>
            )}
          </div>

          <div className="obsidian-panel rounded-xl p-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-amber-300 mb-2.5 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" /> Coffres de Reliques & Panoplies des Titans
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="obsidian-card rounded-xl p-3.5 flex flex-col justify-between gap-3">
                <div>
                  <div className="font-display font-bold text-sm text-stone-100">
                    🧰 Coffre d’Acier de Khar-Vael
                  </div>
                  <p className="text-xs text-stone-400 mt-1">
                    Forge un équipement aléatoire adapté à votre Niveau ({state.level}).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={state.silver < 350}
                  onClick={() => {
                    const item = onForgeRelicChest('silver');
                    if (item) {
                      setForgeNotice(`🎁 Forgé : [${item.name}] (${RARITY_META[item.rarity].label}) !`);
                    }
                  }}
                  className={`w-full py-2 rounded-lg text-xs font-bold ${
                    state.silver >= 350
                      ? 'gold-btn text-amber-50 cursor-pointer'
                      : 'bg-stone-900 text-stone-500 border border-stone-800 cursor-not-allowed'
                  }`}
                >
                  Ouvrir Coffre (🪙 350 Argent)
                </button>
              </div>

              <div className="obsidian-card rounded-xl p-3.5 border-red-500/40 flex flex-col justify-between gap-3">
                <div>
                  <div className="font-display font-bold text-sm text-amber-300">
                    👑 Reliquaire de Panoplie des Titans
                  </div>
                  <p className="text-xs text-stone-300 mt-1">
                    Haute chance d’obtenir une pièce de <strong>Panoplie de Gorgoroth, Séraphine ou Malakor</strong> !
                  </p>
                </div>
                <button
                  type="button"
                  disabled={state.rubies < 35}
                  onClick={() => {
                    const item = onForgeRelicChest('ruby');
                    if (item) {
                      setForgeNotice(
                        `🔥 RELIQUE : [${item.name}]${
                          item.setId ? ` (${TITAN_SETS_META[item.setId].name})` : ''
                        } ajoutée au Sac !`
                      );
                    }
                  }}
                  className={`w-full py-2 rounded-lg text-xs font-bold ${
                    state.rubies >= 35
                      ? 'crimson-btn text-amber-100 cursor-pointer'
                      : 'bg-stone-900 text-stone-500 border border-stone-800 cursor-not-allowed'
                  }`}
                >
                  Invoquer Relique (♦️ 35 Rubis)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
