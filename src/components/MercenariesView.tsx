import React, { useState } from 'react';
import { MERCENARIES } from '../data/content';
import { MythicMercenariesView } from './MythicMercenariesView';
import { MENTOR_NPCS } from '../data/loreAndClasses';
import { getMercenaryStats } from '../engine/statsAndCombat';
import {
  MERC_GRADE_META,
  RACE_FRAGMENT_META,
  getMercGrade,
  getMercRace,
  mercFragmentCost,
} from '../data/mercenaries';
import { GameSaveState } from '../types/game';
import { Check, Flame, Lock, Sparkles, Star, UserPlus } from 'lucide-react';

interface MercenariesViewProps {
  state: GameSaveState;
  onRecruit: (mercId: string) => void;
  onToggleDeploy: (mercId: string) => void;
  onLevelUpMerc: (mercId: string) => void;
  onPromoteStar: (mercId: string) => void;
  onPromoteGrade: (mercId: string) => void;
  onRecruitMythic: (mercId: string) => void;
  onToggleDeployMythic: (mercId: string) => void;
  onLevelUpMythic: (mercId: string) => void;
  onBuyMythicEquipment: (mercId: string, slot: string) => void;
  onUpgradeMythicEquipment: (mercId: string, slot: string) => void;
  onAwakenMythicEquipment: (mercId: string, slot: string) => void;
}

export const MercenariesView: React.FC<MercenariesViewProps> = ({
  state,
  onRecruit,
  onToggleDeploy,
  onLevelUpMerc,
  onPromoteStar,
  onPromoteGrade,
  onRecruitMythic,
  onToggleDeployMythic,
  onLevelUpMythic,
  onBuyMythicEquipment,
  onUpgradeMythicEquipment,
  onAwakenMythicEquipment,
}) => {
  const [catalog, setCatalog] = useState<'races' | 'mythique'>('races');
  const deployedCount = state.mercenaries.filter((m) => m.deployed).length;
  const mythicCount = (state.mythicMercenaries || []).length;

  return (
    <div className="space-y-3">
      {/* Séparation stricte des deux catalogues */}
      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => setCatalog('races')}
          className={`flex-1 min-h-[40px] px-3 py-2 rounded-lg border text-[11px] font-bold uppercase tracking-wider transition cursor-pointer ${
            catalog === 'races'
              ? 'bg-amber-500/15 border-amber-400/70 text-amber-100'
              : 'bg-black/50 border-amber-900/40 text-stone-400 hover:text-amber-200'
          }`}
        >
          Races principales
        </button>
        <button
          type="button"
          onClick={() => setCatalog('mythique')}
          className={`flex-1 min-h-[40px] px-3 py-2 rounded-lg border text-[11px] font-bold uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-1.5 ${
            catalog === 'mythique'
              ? 'bg-purple-600/25 border-purple-400/70 text-purple-100'
              : 'bg-black/50 border-purple-900/40 text-stone-400 hover:text-purple-200'
          }`}
        >
          ✦ Mythiques
          <span className="text-[9px] px-1.5 py-0.5 rounded bg-black/60 border border-purple-500/40">
            🔒
          </span>
        </button>
      </div>

      {catalog === 'mythique' ? (
        <MythicMercenariesView
          state={state}
          onRecruitMythic={onRecruitMythic}
          onToggleDeployMythic={onToggleDeployMythic}
          onLevelUpMythic={onLevelUpMythic}
          onBuyMythicEquipment={onBuyMythicEquipment}
          onUpgradeMythicEquipment={onUpgradeMythicEquipment}
          onAwakenMythicEquipment={onAwakenMythicEquipment}
        />
      ) : (
        <>

      {/* Header with Nyxia */}
      <div className="obsidian-panel rounded-xl p-4 flex items-center gap-3.5 bg-gradient-to-r from-purple-950/45 via-[#15101c] to-[#0e0a12]">
        <img
          src={MENTOR_NPCS.nyxia.portrait}
          alt={MENTOR_NPCS.nyxia.name}
          className="w-16 h-16 rounded-xl object-cover object-top border-2 border-purple-400/70 shrink-0"
        />
        <div>
          <div className="text-[11px] uppercase tracking-wider text-purple-300 font-bold">
            Pacte d’Obsidienne • Lanternes d’Âmes ({deployedCount}/2 déployés)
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
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-purple-950/90 border border-purple-500/40 text-purple-200">
                          {mDef.role}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-black/70 border border-stone-700 ${
                            MERC_GRADE_META[getMercGrade(owned?.grade)].colorClass
                          }`}
                        >
                          {getMercGrade(owned?.grade)}
                        </span>
                      </div>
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
                (() => {
                  const race = getMercRace(mDef.id);
                  const raceMeta = RACE_FRAGMENT_META[race];
                  const fragCost = mercFragmentCost(mDef.recruitShardCost);
                  const frags = state.mercFragments?.[race] || 0;
                  const canPay = frags >= fragCost || state.soulShards >= mDef.recruitShardCost;
                  return (
                    <button
                      type="button"
                      disabled={!canPay}
                      onClick={() => onRecruit(mDef.id)}
                      className={`w-full py-2.5 rounded-xl font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 ${
                        canPay
                          ? 'crimson-btn text-amber-100 cursor-pointer'
                          : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      <UserPlus className="w-4 h-4" />
                      Sceller le Pacte ({raceMeta.icon} {fragCost} {raceMeta.label}
                      {' • '}{state.soulShards} Éclats)
                    </button>
                  );
                })()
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

                  {(() => {
                    const grade = getMercGrade(owned.grade);
                    const race = getMercRace(mDef.id);
                    const frags = state.mercFragments?.[race] || 0;
                    const cost = MERC_GRADE_META.SS.fragmentCost;
                    const ready = grade === 'S' && owned.level >= MERC_GRADE_META.SS.minLevel && frags >= cost;
                    return (
                      <button
                        type="button"
                        disabled={grade === 'SS'}
                        onClick={() => onPromoteGrade(mDef.id)}
                        className={`w-full py-1.5 rounded-lg text-[11px] font-bold border transition ${
                          grade === 'SS'
                            ? 'bg-fuchsia-950/60 border-fuchsia-500/60 text-fuchsia-200 cursor-default'
                            : ready
                              ? 'bg-fuchsia-900/70 border-fuchsia-400 text-fuchsia-50 cursor-pointer hover:bg-fuchsia-800'
                              : 'bg-black/60 border-stone-800 text-stone-500 cursor-not-allowed'
                        }`}
                        title={MERC_GRADE_META.SS.description}
                      >
                        {grade === 'SS'
                          ? '★ Grade SS atteint'
                          : `Passer Grade SS (${cost} ${RACE_FRAGMENT_META[race].label} • niv. ${MERC_GRADE_META.SS.minLevel})`}
                      </button>
                    );
                  })()}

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
        </>
      )}
    </div>
  );
};
