import React from 'react';
import { CITADEL_BUILDINGS_META, RIVAL_FORTRESSES } from '../data/content';
import { CitadelBuildingState, ComputedStats, GameSaveState } from '../types/game';
import { ArrowUpCircle, Castle, Coins, Sparkles, Swords, Zap } from 'lucide-react';

interface CitadelViewProps {
  state: GameSaveState;
  stats: ComputedStats;
  onHarvest: () => void;
  onUpgradeBuilding: (id: CitadelBuildingState['id']) => void;
  onRaidFortress: (fortId: string) => void;
}

export const CitadelView: React.FC<CitadelViewProps> = ({
  state,
  stats,
  onHarvest,
  onUpgradeBuilding,
  onRaidFortress,
}) => {
  const mineLvl = state.citadelBuildings.find((b) => b.id === 'mine')?.level || 1;
  const wellLvl = state.citadelBuildings.find((b) => b.id === 'soulwell')?.level || 1;

  return (
    <div className="space-y-4">
      {/* Stronghold Visual Banner & Passive Harvest */}
      <div className="obsidian-panel rounded-xl overflow-hidden">
        <div className="relative h-36 sm:h-44">
          <img
            src="./assets/sanctuary-banner.jpg"
            alt="Citadelle d'Obsidienne"
            className="w-full h-full object-cover object-left"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0a10] via-[#0d0a10]/55 to-transparent" />
          <div className="absolute bottom-3 left-4 right-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-emerald-300 font-bold">
                🏰 Forteresse Personnelle (Système FallenSouls)
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-amber-100">
                Bastion d’Obsidienne de {state.heroName}
              </h2>
              <p className="text-xs text-stone-300">
                Production : +{mineLvl * 90} 🪙/min & +{wellLvl * 2} 🔮/min
              </p>
            </div>

            <button
              type="button"
              onClick={onHarvest}
              className="px-4 py-2 rounded-xl gold-btn font-display font-bold text-xs text-amber-50 flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Récolter Coffre (+{Math.floor(state.citadelStoredSilver)} 🪙 / +
              {Math.floor(state.citadelStoredShards)} 🔮)
            </button>
          </div>
        </div>
      </div>

      {/* 5 Upgradeable Gothic Buildings */}
      <div className="obsidian-panel rounded-xl p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 mb-3">
          Bâtiments de Guerre & Économie du Bastion
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {CITADEL_BUILDINGS_META.map((bMeta) => {
            const bState = state.citadelBuildings.find((b) => b.id === bMeta.id);
            const lvl = bState?.level || 1;
            const silverCost = Math.round(bMeta.baseSilverCost * Math.pow(1.45, lvl - 1));
            const shardCost = Math.round(bMeta.baseShardCost * Math.pow(1.35, lvl - 1));
            const canAfford = state.silver >= silverCost && state.soulShards >= shardCost;

            return (
              <div
                key={bMeta.id}
                className="obsidian-card rounded-xl p-3.5 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-sm text-amber-100">
                      {bMeta.icon} {bMeta.name}
                    </span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-300">
                      Niv. {lvl}
                    </span>
                  </div>
                  <p className="text-xs text-stone-400 mt-1">{bMeta.desc}</p>
                </div>

                <button
                  type="button"
                  disabled={!canAfford}
                  onClick={() => onUpgradeBuilding(bMeta.id)}
                  className={`w-full py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-between ${
                    canAfford
                      ? 'gold-btn text-amber-50 cursor-pointer'
                      : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                  }`}
                >
                  <span className="flex items-center gap-1">
                    <ArrowUpCircle className="w-4 h-4" /> Bâtir Niv.{lvl + 1}
                  </span>
                  <span>
                    🪙 {silverCost} • 🔮 {shardCost}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Raids against Rival Strongholds (FallenSouls Castle Raid) */}
      <div className="obsidian-panel rounded-xl p-4">
        <div className="flex items-center justify-between mb-2.5">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-red-400">
              ⚔️ Pillages de Forteresses Ennemies
            </h3>
            <p className="text-xs text-stone-400">
              Assiégez les bastions des seigneurs rivaux pour piller leurs réserves d’Argent et d’Éclats ({state.raidsWon} sièges remportés).
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {RIVAL_FORTRESSES.map((fort) => {
            const targetPower = Math.round(stats.power * fort.powerRatio);
            const scaledSilver = Math.round(fort.silverLoot * (1 + state.level * 0.15));

            return (
              <div
                key={fort.id}
                className="obsidian-card rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={fort.portrait}
                    alt={fort.lordName}
                    className="w-12 h-12 rounded-lg object-cover object-top border border-red-500/50"
                  />
                  <div>
                    <div className="font-display font-bold text-sm text-amber-100">
                      {fort.fortressName} — <span className="text-stone-300">{fort.lordName}</span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px] mt-0.5">
                      <span className="text-amber-300 font-semibold">
                        🛡️ Garnison : {targetPower} PR
                      </span>
                      <span className="text-stone-200">🪙 +{scaledSilver} Argent</span>
                      <span className="text-purple-300">🔮 +{fort.shardLoot} Éclats</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onRaidFortress(fort.id)}
                  className="px-4 py-2 rounded-xl crimson-btn font-display font-bold text-xs uppercase text-amber-100 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Swords className="w-4 h-4" /> Assiéger
                  <span className="px-1.5 py-0.5 rounded bg-black/40 text-[10px] flex items-center gap-0.5">
                    <Zap className="w-2.5 h-2.5 text-amber-300" />6
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
