import React, { useState } from 'react';
import {
  LineageId,
  GameSaveState,
  ComputedStats,
  ClassId,
  EquipmentItem,
  EquipSlot,
  GenderId,
  HeroTraining,
} from '../types/game';
import { HeroForgeView } from './HeroForgeView';
import { MercenariesView } from './MercenariesView';
import { AwakeningForge } from './AwakeningForge';
import type { CrystalTier } from '../data/crystals';
import {
  CLASSES,
  LINEAGES,
  getArenaRank,
  normalizeGenderId,
  normalizeLineageId,
} from '../data/loreAndClasses';
import { ARCHETYPES, getHeroById } from '../data/heroes';
import { Lock, Pencil } from 'lucide-react';
import { Sword, Users, Sparkles, Shield, Swords } from 'lucide-react';

interface HeroRosterViewProps {
  state: GameSaveState;
  stats: ComputedStats;
  // Héros / Forge
  onEquipItem: (item: EquipmentItem) => void;
  onSellItem: (itemId: string) => void;
  onDismantleItem: (itemId: string) => void;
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
  // Mercenaires
  onRecruit: (mercId: string) => void;
  onToggleDeploy: (mercId: string) => void;
  onLevelUpMerc: (mercId: string) => void;
  onPromoteStar: (mercId: string) => void;
  onRecruitMythic: (mercId: string) => void;
  onToggleDeployMythic: (mercId: string) => void;
  onLevelUpMythic: (mercId: string) => void;
  onBuyMythicEquipment: (mercId: string, slot: string) => void;
  onUpgradeMythicEquipment: (mercId: string, slot: string) => void;
  onAwakenMythicEquipment: (mercId: string, slot: string) => void;
  onAwakenItem: (slot: EquipSlot) => void;
  onFuseCrystals: (tier: CrystalTier) => void;
  onBuyCrystal: (tier: CrystalTier) => void;
}

/**
 * Onglet dédié « Héros & Mercenaires » (Étape A).
 *
 * Regroupe l'identité et la fiche de stats du héros, la Forge et le Pacte
 * mercenaire dans un seul écran dédié. Objectif : retirer le contenu lourd
 * de l'écran principal et stabiliser le rendu sur mobile.
 */
export const HeroRosterView: React.FC<HeroRosterViewProps> = ({
  state,
  stats,
  onEquipItem,
  onSellItem,
  onDismantleItem,
  onSellAllCommonRare,
  onTrainStat,
  onRefineSlot,
  onForgeRelicChest,
  onBuyGemPouch,
  onSocketGem,
  onFuseGems,
  onUpdateHeroIdentity,
  onRecruit,
  onToggleDeploy,
  onLevelUpMerc,
  onPromoteStar,
  onRecruitMythic,
  onToggleDeployMythic,
  onLevelUpMythic,
  onBuyMythicEquipment,
  onUpgradeMythicEquipment,
  onAwakenMythicEquipment,
  onAwakenItem,
  onFuseCrystals,
  onBuyCrystal,
}) => {
  const [tab, setTab] = useState<'stats' | 'forge' | 'awakening' | 'mercenaries'>('stats');
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(state.heroName);

  const lineage = LINEAGES[normalizeLineageId(state.lineage)];
  const hero = getHeroById(state.heroId);
  // Compétences du héros choisi (et non plus celles de l'ancienne classe).
  const cls = { ...CLASSES[state.classId], skills: hero.skills };
  const archetype = ARCHETYPES[hero.archetype];
  const gender = normalizeGenderId(state.gender);
  const rank = getArenaRank(state.honor);
  const portrait = lineage.portraits[gender] || lineage.portrait;

  const deployed = state.mercenaries.filter((m) => m.deployed).length;

  const tabs = [
    { id: 'stats' as const, label: 'Héros', icon: Sword },
    { id: 'forge' as const, label: 'Forge', icon: Shield },
    { id: 'awakening' as const, label: 'Éveil', icon: Sparkles },
    { id: 'mercenaries' as const, label: 'Mercenaires', icon: Users },
  ];

  return (
    <div className="space-y-3">
      {/* Bandeau d'identité du héros — toujours visible */}
      <section className="obsidian-panel rounded-xl p-3">
        <div className="flex items-center gap-3">
          <div className="relative w-16 h-16 rounded-xl overflow-hidden border-2 border-amber-400 bg-[#0b0810] shrink-0">
            <img
              src={portrait}
              alt={state.heroName}
              loading="eager"
              decoding="async"
              draggable={false}
              className="w-full h-full object-cover object-top"
            />
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="font-display text-lg font-black text-amber-100 truncate">
              {state.heroName}
            </h1>
            <p className="text-[11px] text-amber-300/90 truncate font-semibold">
              {hero.name} — {archetype.name}
            </p>
            <p className="text-[10px] text-stone-400 truncate">
              {lineage.name} ({gender === 'femme' ? 'Femme' : 'Homme'}) • 🔒 Choix définitif
            </p>
            <div className="flex items-center gap-1.5 mt-1 text-[10px]">
              <span className="px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-600/40 text-amber-300 font-bold">
                Niv. {state.level}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-black/60 border border-stone-700/60 text-stone-300">
                {rank.badge} {rank.title}
              </span>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="text-[9px] uppercase tracking-wider text-stone-500">Puissance</div>
            <div className="font-display text-lg font-black text-amber-300">{stats.power}</div>
          </div>
        </div>

        {/* Stats essentielles, lisibles au premier coup d'œil */}
        <div className="grid grid-cols-4 gap-1.5 mt-3">
          {[
            { label: 'Force', value: stats.atk, color: 'text-red-300', icon: '⚔️' },
            { label: 'PV', value: stats.maxHp, color: 'text-emerald-300', icon: '❤️' },
            { label: 'Armure', value: stats.def, color: 'text-sky-300', icon: '🛡️' },
            { label: 'Crit.', value: `${stats.crit}%`, color: 'text-amber-300', icon: '💥' },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-lg bg-black/50 border border-stone-800/80 px-1.5 py-1 text-center"
            >
              <div className="text-[9px] text-stone-500 leading-none mb-0.5">
                {s.icon} {s.label}
              </div>
              <div className={`text-xs font-bold ${s.color}`}>{s.value}</div>
            </div>
          ))}
        </div>

        {/* Identité verrouillée : seul le nom d'affichage est modifiable */}
        <div className="mt-2 rounded-lg bg-black/45 border border-amber-800/30 p-2">
          {!renaming ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[10px] text-amber-300/90 font-semibold">
                <Lock className="w-3 h-3" /> Race, héros et classe verrouillés
              </div>
              <button
                type="button"
                onClick={() => {
                  setDraftName(state.heroName);
                  setRenaming(true);
                }}
                className="shrink-0 min-h-[28px] px-2 rounded-md bg-amber-950/70 border border-amber-700/45 text-[10px] font-bold text-amber-200 flex items-center gap-1 cursor-pointer"
              >
                <Pencil className="w-3 h-3" /> Renommer
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                maxLength={20}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                className="flex-1 min-w-0 bg-[#0b080d] border border-amber-600/40 rounded-md px-2 py-1.5 text-[11px] text-amber-100 focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={() => {
                  onUpdateHeroIdentity(
                    draftName,
                    normalizeLineageId(state.lineage),
                    normalizeGenderId(state.gender),
                    state.classId
                  );
                  setRenaming(false);
                }}
                className="shrink-0 min-h-[28px] px-2 rounded-md gold-btn text-[10px] font-bold text-amber-50 cursor-pointer"
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => setRenaming(false)}
                className="shrink-0 min-h-[28px] px-2 rounded-md bg-black/60 border border-stone-600/60 text-[10px] font-bold text-stone-300 cursor-pointer"
              >
                Annuler
              </button>
            </div>
          )}
        </div>

        {/* Passif de race + compétences, consultables immédiatement */}
        <div className="mt-2.5 rounded-lg bg-black/45 border border-amber-800/30 p-2">
          <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-300">
            <Sparkles className="w-3 h-3" /> {lineage.passiveName}
          </div>
          <p className="text-[10px] text-stone-400 leading-snug mt-0.5">{lineage.passiveDesc}</p>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {cls.skills.map((skill) => (
            <div
              key={skill.id}
              className="rounded-lg bg-black/40 border border-stone-800/80 px-2 py-1.5 min-w-0"
              title={skill.description}
            >
              <div className="flex items-center gap-1 text-[10px] font-bold text-amber-100 truncate">
                <span>{skill.icon}</span>
                <span className="truncate">{skill.name}</span>
              </div>
              <div className="text-[9px] text-stone-500 truncate">
                {skill.rageCost >= 100 ? '⭐ Ultime' : `Recharge ${skill.cooldown}`}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Sélecteur d'onglet interne */}
      <div className="grid grid-cols-4 gap-1.5">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[44px] rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 border-2 transition-all duration-150 active:scale-[0.98] cursor-pointer ${
                active
                  ? 'nav-item-active text-amber-50 border-amber-400'
                  : 'bg-black/45 text-stone-300 border-stone-800/70'
              }`}
            >
              <Icon className="w-4 h-4 text-amber-400" />
              {t.label}
              {t.id === 'mercenaries' && deployed > 0 && (
                <span className="text-[9px] px-1 rounded bg-amber-800/70 text-amber-100">
                  {deployed}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'stats' && (
        <section className="obsidian-panel rounded-xl p-3 space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <Swords className="w-3.5 h-3.5" /> Fiche complète du héros
          </h2>
          <p className="text-[11px] text-stone-400 leading-relaxed">
            Ta progression, ton équipement et ton rang d'arène sont résumés ici. La Forge et le
            Pacte mercenaire ont leur propre onglet ci-dessus.
          </p>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="rounded-lg bg-black/45 border border-stone-800/70 px-2 py-1.5">
              <span className="text-stone-500">Honneur</span>
              <div className="font-bold text-amber-200">{state.honor}</div>
            </div>
            <div className="rounded-lg bg-black/45 border border-stone-800/70 px-2 py-1.5">
              <span className="text-stone-500">Reliques équipées</span>
              <div className="font-bold text-amber-200">
                {Object.values(state.equipped).filter(Boolean).length}/8
              </div>
            </div>
            <div className="rounded-lg bg-black/45 border border-stone-800/70 px-2 py-1.5">
              <span className="text-stone-500">Éclats de Pureté</span>
              <div className="font-bold text-amber-200">{state.purityPoints}</div>
            </div>
            <div className="rounded-lg bg-black/45 border border-stone-800/70 px-2 py-1.5">
              <span className="text-stone-500">Éclats d'Abîme</span>
              <div className="font-bold text-amber-200">{state.corruptionPoints}</div>
            </div>
          </div>
        </section>
      )}

      {tab === 'forge' && (
        <HeroForgeView
          state={state}
          stats={stats}
          onEquipItem={onEquipItem}
          onSellItem={onSellItem}
          onDismantleItem={onDismantleItem}
          onSellAllCommonRare={onSellAllCommonRare}
          onTrainStat={onTrainStat}
          onRefineSlot={onRefineSlot}
          onForgeRelicChest={onForgeRelicChest}
          onBuyGemPouch={onBuyGemPouch}
          onSocketGem={onSocketGem}
          onFuseGems={onFuseGems}
          onUpdateHeroIdentity={onUpdateHeroIdentity}
        />
      )}

      {tab === 'awakening' && (
        <AwakeningForge
          state={state}
          onAwaken={onAwakenItem}
          onFuse={onFuseCrystals}
          onBuyCrystal={onBuyCrystal}
        />
      )}

      {tab === 'mercenaries' && (
        <MercenariesView
          state={state}
          onRecruit={onRecruit}
          onToggleDeploy={onToggleDeploy}
          onLevelUpMerc={onLevelUpMerc}
          onPromoteStar={onPromoteStar}
          onRecruitMythic={onRecruitMythic}
          onToggleDeployMythic={onToggleDeployMythic}
          onLevelUpMythic={onLevelUpMythic}
          onBuyMythicEquipment={onBuyMythicEquipment}
          onUpgradeMythicEquipment={onUpgradeMythicEquipment}
          onAwakenMythicEquipment={onAwakenMythicEquipment}
        />
      )}
    </div>
  );
};
