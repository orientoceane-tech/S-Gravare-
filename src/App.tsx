import React, { useEffect, useMemo, useState } from 'react';
import { ArenaView } from './components/ArenaView';
import { CampaignView } from './components/CampaignView';
import { CharacterCreation } from './components/CharacterCreation';
import { CitadelView } from './components/CitadelView';
import { ClanTavernView } from './components/ClanTavernView';
import { ColiseumView } from './components/ColiseumView';
import { CombatResultPayload, CombatScreen } from './components/CombatScreen';
import { HeroForgeView } from './components/HeroForgeView';
import { MercenariesView } from './components/MercenariesView';
import { SanctuaryHub } from './components/SanctuaryHub';
import { TopStatusBar } from './components/TopStatusBar';
import {
  CAMPAIGN_CHAPTERS,
  CITADEL_BUILDINGS_META,
  MERCENARIES,
  RARITY_META,
  RIVAL_FORTRESSES,
  generateEquipmentItem,
} from './data/content';
import { LINEAGES, getArenaRank } from './data/loreAndClasses';
import {
  STORAGE_KEY,
  computeHeroStats,
  createBlankSaveState,
  initializeHeroSave,
  loadSaveFromStorage,
  persistSaveToStorage,
  xpForNextLevel,
} from './engine/statsAndCombat';
import {
  ActiveCombatContext,
  ArenaRival,
  CampaignStage,
  CitadelBuildingState,
  ClassId,
  EquipSlot,
  EquipmentItem,
  GameSaveState,
  HeroTraining,
  LineageId,
  NavTab,
  Rarity,
  StoryDialogueLine,
} from './types/game';

export function App() {
  const [state, setState] = useState<GameSaveState>(() => loadSaveFromStorage());
  const [activeTab, setActiveTab] = useState<NavTab>('sanctuary');
  const [compactMobileMode, setCompactMobileMode] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  // Active Combat Session
  const [combatCtx, setCombatCtx] = useState<ActiveCombatContext | null>(null);
  const [combatIntroDialogue, setCombatIntroDialogue] = useState<
    StoryDialogueLine[] | undefined
  >(undefined);
  const [combatVictoryDialogue, setCombatVictoryDialogue] = useState<
    StoryDialogueLine[] | undefined
  >(undefined);
  const [lastLootDrop, setLastLootDrop] = useState<EquipmentItem | null>(null);
  const [leveledUpTo, setLeveledUpTo] = useState<number | null>(null);

  const stats = useMemo(() => computeHeroStats(state), [state]);

  const showToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Persist save automatically
  useEffect(() => {
    persistSaveToStorage(state);
  }, [state]);

  // Real-time Citadel production & Energy regen ticker (every 5 seconds)
  useEffect(() => {
    if (!state.created) return;
    const interval = setInterval(() => {
      setState((prev) => {
        const mineLvl = prev.citadelBuildings.find((b) => b.id === 'mine')?.level || 1;
        const wellLvl =
          prev.citadelBuildings.find((b) => b.id === 'soulwell')?.level || 1;

        const silverPer5s = (mineLvl * 90) / 12;
        const shardsPer5s = (wellLvl * 2) / 12;
        const nextEnergy = Math.min(prev.maxEnergy, prev.energy + 1);

        return {
          ...prev,
          energy: nextEnergy,
          citadelStoredSilver: Math.min(15000, prev.citadelStoredSilver + silverPer5s),
          citadelStoredShards: Math.min(400, prev.citadelStoredShards + shardsPer5s),
          lastCitadelTick: Date.now(),
        };
      });
    }, 5000);
    return () => clearInterval(interval);
  }, [state.created]);

  // Create Hero
  const handleCreateHero = (
    name: string,
    lineage: LineageId,
    classId: ClassId
  ) => {
    const fresh = initializeHeroSave(name, lineage, classId);
    setState(fresh);
    setActiveTab('sanctuary');
    showToast(`🔥 Bienvenue à Khar-Vael, ${fresh.heroName} !`);
  };

  // Energy Refill
  const handleRefillEnergy = () => {
    if (state.energy >= state.maxEnergy) {
      showToast('⚡ Votre Énergie est déjà au maximum !');
      return;
    }
    if (state.energy < 10) {
      setState((prev) => ({
        ...prev,
        energy: Math.min(prev.maxEnergy, prev.energy + 30),
      }));
      showToast('⚡ Grâce du Sanctuaire : +30 Énergie offerte gratuitement !');
      return;
    }
    if (state.rubies < 10) {
      showToast('♦️ Il faut 10 Rubis (ou être sous 10 Énergie pour un soin gratuit).');
      return;
    }
    setState((prev) => ({
      ...prev,
      rubies: prev.rubies - 10,
      energy: Math.min(prev.maxEnergy, prev.energy + 35),
    }));
    showToast('⚡ Élixir d’Obsidienne bu : +35 Énergie !');
  };

  const spendEnergy = (amount: number): boolean => {
    if (state.energy < amount) {
      showToast(
        `⚡ Énergie insuffisante (${state.energy}/${amount}). Cliquez sur l'éclair en haut pour recharger !`
      );
      return false;
    }
    setState((prev) => ({ ...prev, energy: prev.energy - amount }));
    return true;
  };

  // 1. Start Campaign Stage
  const handleStartCampaignStage = (stage: CampaignStage, nightmare: boolean) => {
    if (!spendEnergy(stage.energyCost)) return;
    const mult = nightmare ? 1.65 : 1.0;
    const rewardMult = nightmare ? 1.8 : 1.0;

    setLastLootDrop(null);
    setLeveledUpTo(null);
    setCombatIntroDialogue(!nightmare ? stage.introDialogue : undefined);
    setCombatVictoryDialogue(!nightmare ? stage.victoryDialogue : undefined);

    setCombatCtx({
      mode: 'campaign',
      title: `${stage.name}${nightmare ? ' [CAUCHEMAR]' : ''}`,
      subtitle: stage.subtitle,
      stageId: stage.id,
      nightmare,
      enemies: stage.enemies.map((e) => ({
        ...e,
        hp: Math.round(e.hp * mult),
        atk: Math.round(e.atk * mult),
        def: Math.round(e.def * mult),
      })),
      rewards: {
        xp: Math.round(stage.rewards.xp * rewardMult),
        silver: Math.round(stage.rewards.silver * rewardMult),
        rubies: Math.round(stage.rewards.rubies * rewardMult),
        soulShards: Math.round(stage.rewards.soulShards * rewardMult),
        dropChance: stage.rewards.dropChance,
        guaranteedRarity: stage.rewards.guaranteedRarity,
      },
    });
  };

  // 2. Start Arena Duel
  const handleFightArenaRival = (rival: ArenaRival) => {
    if (!spendEnergy(4)) return;
    setLastLootDrop(null);
    setLeveledUpTo(null);
    setCombatIntroDialogue(undefined);
    setCombatVictoryDialogue(undefined);

    setCombatCtx({
      mode: 'arena',
      title: `Duel d’Arène contre [${rival.clanTag}] ${rival.name}`,
      subtitle: `${rival.title} • Puissance ${rival.power}`,
      arenaRival: rival,
      enemies: [
        {
          id: rival.id,
          name: rival.name,
          title: `[${rival.clanTag}] ${rival.title}`,
          portrait: LINEAGES[rival.lineage].portrait,
          level: rival.level,
          hp: rival.hp,
          atk: rival.atk,
          def: rival.def,
          crit: rival.crit,
          isBoss: false,
        },
      ],
      rewards: {
        xp: 65 + rival.level * 18,
        silver: rival.silverReward,
        rubies: 6,
        soulShards: 6,
        honor: rival.honorReward,
        dropChance: 0.35,
      },
    });
  };

  // 3. Start World Boss Raid
  const handleAttackWorldBoss = () => {
    if (!spendEnergy(8)) return;
    setLastLootDrop(null);
    setLeveledUpTo(null);
    setCombatIntroDialogue(undefined);
    setCombatVictoryDialogue(undefined);

    setCombatCtx({
      mode: 'worldboss',
      title: 'Raid Mondial : Empereur Malakor',
      subtitle: 'Infligez un maximum de dégâts avant de succomber !',
      enemies: [
        {
          id: 'wb_malakor',
          name: 'Empereur Malakor (Titan Mondial)',
          title: 'Souverain du Soleil Noir',
          portrait: './assets/titan-malakor.jpg',
          level: Math.max(15, state.level + 5),
          hp: Math.max(2500, state.worldBossHp),
          atk: Math.round(85 + state.level * 24),
          def: Math.round(35 + state.level * 8),
          crit: 22,
          isBoss: true,
          specialMoveName: 'Jugement de la Couronne Brisée',
        },
      ],
      rewards: {
        xp: 220 + state.level * 35,
        silver: 550 + state.level * 90,
        rubies: 20,
        soulShards: 22,
        dropChance: 0.9,
      },
    });
  };

  // 4. Start Endless Pit Floor
  const handleEnterPitFloor = () => {
    if (!spendEnergy(6)) return;
    const fl = state.pitFloor;
    const scale = Math.pow(1.2, fl - 1);

    setLastLootDrop(null);
    setLeveledUpTo(null);
    setCombatIntroDialogue(undefined);
    setCombatVictoryDialogue(undefined);

    const portraits = [
      './assets/titan-gorgoroth.jpg',
      './assets/titan-seraphine.jpg',
      './assets/titan-kragmor.jpg',
    ];

    setCombatCtx({
      mode: 'pit',
      title: `La Fosse sans Fond — Étage ${fl}`,
      subtitle: fl % 5 === 0 ? 'Gardien Abyssal d’Étage !' : 'Horde des Profondeurs',
      enemies: [
        {
          id: `pit_guardian_${fl}`,
          name:
            fl % 5 === 0
              ? `Archonte Abyssal d’Étage ${fl}`
              : `Sentinelle du Gouffre #${fl}`,
          title: `Gardien de la Fosse`,
          portrait: portraits[fl % portraits.length],
          level: fl + 1,
          hp: Math.round(420 * scale),
          atk: Math.round(42 * scale),
          def: Math.round(18 * scale),
          crit: 14,
          isBoss: fl % 5 === 0,
          specialMoveName: 'Onde Abyssale',
        },
      ],
      rewards: {
        xp: 120 + fl * 40,
        silver: 180 + fl * 95,
        rubies: 8 + fl * 2,
        soulShards: 10 + fl * 4,
        dropChance: fl % 5 === 0 ? 1.0 : 0.55,
        guaranteedRarity: fl % 5 === 0 ? 'legendary' : undefined,
      },
    });
  };

  // 5. Raid Rival Citadel
  const handleRaidFortress = (fortId: string) => {
    const fort = RIVAL_FORTRESSES.find((f) => f.id === fortId);
    if (!fort) return;
    if (!spendEnergy(6)) return;

    const targetPower = Math.round(stats.power * fort.powerRatio);
    const scaledSilver = Math.round(fort.silverLoot * (1 + state.level * 0.15));

    setLastLootDrop(null);
    setLeveledUpTo(null);
    setCombatIntroDialogue(undefined);
    setCombatVictoryDialogue(undefined);

    setCombatCtx({
      mode: 'raid',
      title: `Siège : ${fort.fortressName}`,
      subtitle: `Garnison du ${fort.lordName}`,
      raidTargetName: fort.fortressName,
      raidSilverLoot: scaledSilver,
      raidShardLoot: fort.shardLoot,
      enemies: [
        {
          id: `fort_lord_${fort.id}`,
          name: fort.lordName,
          title: `Seigneur de ${fort.fortressName}`,
          portrait: fort.portrait,
          level: Math.max(1, state.level),
          hp: Math.round(targetPower * 1.18),
          atk: Math.round(targetPower * 0.135),
          def: Math.round(targetPower * 0.075),
          crit: 14,
          isBoss: true,
          specialMoveName: 'Volée des Remparts',
        },
      ],
      rewards: {
        xp: 140 + state.level * 25,
        silver: scaledSilver,
        rubies: 10,
        soulShards: fort.shardLoot,
        dropChance: 0.45,
      },
    });
  };

  // Handle Battle Completion
  const handleFinishCombat = (res: CombatResultPayload) => {
    if (!combatCtx) return;

    setState((prev) => {
      let next = { ...prev };

      if (!res.victory) {
        if (combatCtx.mode === 'arena') {
          next.arenaStreak = 0;
        }
        return next;
      }

      // Generate loot drop if lucky
      let dropped: EquipmentItem | null = null;
      if (Math.random() <= combatCtx.rewards.dropChance) {
        let forcedRarity: Rarity | undefined = combatCtx.rewards.guaranteedRarity;
        if (!forcedRarity && combatCtx.mode === 'worldboss') {
          forcedRarity = Math.random() > 0.68 ? 'legendary' : 'epic';
        }
        dropped = generateEquipmentItem(prev.level, forcedRarity);
        setLastLootDrop(dropped);
        next.inventory = [dropped, ...next.inventory];

        if (dropped.rarity === 'legendary' || dropped.rarity === 'cursed') {
          next.chatLog = [
            {
              id: `loot_${Date.now()}`,
              sender: 'Système',
              badge: '🎁 RELIQUE',
              channel: 'Système',
              text: `${prev.heroName} vient d'obtenir [${dropped.name}] (${RARITY_META[dropped.rarity].label}) !`,
              timestamp: 'À l’instant',
              highlight: true,
            },
            ...next.chatLog.slice(0, 25),
          ];
        }
      }

      // Grant currencies & XP
      let xpPool = prev.xp + combatCtx.rewards.xp;
      let lvl = prev.level;
      let leveled: number | null = null;

      while (xpPool >= xpForNextLevel(lvl)) {
        xpPool -= xpForNextLevel(lvl);
        lvl += 1;
        leveled = lvl;
      }
      if (leveled) {
        setLeveledUpTo(leveled);
        next.energy = Math.max(next.energy, next.maxEnergy); // Refill energy on level up!
      }

      next.level = lvl;
      next.xp = xpPool;
      next.silver += combatCtx.rewards.silver;
      next.rubies += combatCtx.rewards.rubies;
      next.soulShards += combatCtx.rewards.soulShards;

      // Mode-specific updates & Quest tracking
      if (combatCtx.mode === 'campaign' && combatCtx.stageId) {
        if (!next.clearedStages.includes(combatCtx.stageId)) {
          next.clearedStages = [...next.clearedStages, combatCtx.stageId];
        }
        if (
          combatCtx.nightmare &&
          !next.nightmareClearedStages.includes(combatCtx.stageId)
        ) {
          next.nightmareClearedStages = [
            ...next.nightmareClearedStages,
            combatCtx.stageId,
          ];
        }
        next.quests = next.quests.map((q) =>
          q.category === 'campaign' ? { ...q, current: q.current + 1 } : q
        );
      } else if (combatCtx.mode === 'arena') {
        next.honor += combatCtx.rewards.honor || 30;
        next.arenaWins += 1;
        next.arenaStreak += 1;
        next.quests = next.quests.map((q) =>
          q.category === 'arena' ? { ...q, current: q.current + 1 } : q
        );
      } else if (combatCtx.mode === 'worldboss') {
        const remaining = next.worldBossHp - res.totalDamageDealt;
        next.worldBossTotalDmgDealt += res.totalDamageDealt;
        next.worldBossAttacksToday += 1;
        if (remaining <= 0) {
          // Titan slain! Bonus Ruby jackpot & respawn stronger
          const nextMax = Math.round(next.worldBossMaxHp * 1.5);
          next.worldBossMaxHp = nextMax;
          next.worldBossHp = nextMax;
          next.rubies += 80;
        } else {
          next.worldBossHp = remaining;
        }
        next.quests = next.quests.map((q) =>
          q.category === 'boss' ? { ...q, current: q.current + 1 } : q
        );
      } else if (combatCtx.mode === 'pit') {
        next.pitFloor += 1;
      } else if (combatCtx.mode === 'raid') {
        next.raidsWon += 1;
      }

      return next;
    });
  };

  // Equipment & Forge Handlers
  const handleEquipItem = (item: EquipmentItem) => {
    setState((prev) => {
      const currentlyEquipped = prev.equipped[item.slot];
      const nextBag = prev.inventory.filter((i) => i.id !== item.id);
      if (currentlyEquipped) {
        nextBag.push(currentlyEquipped);
      }
      return {
        ...prev,
        equipped: {
          ...prev.equipped,
          [item.slot]: item,
        },
        inventory: nextBag,
      };
    });
    showToast(`⚔️ [${item.name}] équipé !`);
  };

  const handleSellItem = (itemId: string) => {
    const target = state.inventory.find((i) => i.id === itemId);
    if (!target) return;
    setState((prev) => ({
      ...prev,
      silver: prev.silver + target.sellValue,
      inventory: prev.inventory.filter((i) => i.id !== itemId),
    }));
    showToast(`🪙 Vendu pour +${target.sellValue} Argent.`);
  };

  const handleSellAllCommonRare = () => {
    const sellable = state.inventory.filter(
      (i) => i.rarity === 'common' || i.rarity === 'rare'
    );
    if (sellable.length === 0) return;
    const totalSilver = sellable.reduce((s, i) => s + i.sellValue, 0);
    setState((prev) => ({
      ...prev,
      silver: prev.silver + totalSilver,
      soulShards: prev.soulShards + sellable.length * 2,
      inventory: prev.inventory.filter(
        (i) => i.rarity !== 'common' && i.rarity !== 'rare'
      ),
    }));
    showToast(
      `♻️ ${sellable.length} objets recyclés : +${totalSilver} 🪙 & +${
        sellable.length * 2
      } 🔮 !`
    );
  };

  const handleTrainStat = (statKey: keyof HeroTraining) => {
    const currentLvl = state.training[statKey];
    const cost = Math.round(90 * Math.pow(1.26, currentLvl));
    if (state.silver < cost) return;
    setState((prev) => ({
      ...prev,
      silver: prev.silver - cost,
      training: {
        ...prev.training,
        [statKey]: prev.training[statKey] + 1,
      },
    }));
    showToast('💪 Entraînement accompli ! Vos statistiques augmentent.');
  };

  const handleRefineSlot = (slot: EquipSlot): { ok: boolean; msg: string } => {
    const item = state.equipped[slot];
    if (!item || item.refineLevel >= 15) {
      return { ok: false, msg: 'Niveau maximum déjà atteint.' };
    }
    const cost = Math.round(140 * Math.pow(1.38, item.refineLevel));
    if (state.silver < cost) {
      return { ok: false, msg: 'Argent insuffisant.' };
    }
    const chance = Math.max(40, 100 - item.refineLevel * 5);
    const success = Math.random() * 100 <= chance;

    setState((prev) => {
      const current = prev.equipped[slot];
      if (!current) return prev;
      return {
        ...prev,
        silver: prev.silver - cost,
        equipped: {
          ...prev.equipped,
          [slot]: success
            ? { ...current, refineLevel: current.refineLevel + 1 }
            : current,
        },
        quests: prev.quests.map((q) =>
          q.category === 'forge' ? { ...q, current: q.current + 1 } : q
        ),
      };
    });

    return success
      ? {
          ok: true,
          msg: `🔥 SUCCÈS ! [${item.name}] s'élève au rang +${item.refineLevel + 1} !`,
        }
      : {
          ok: false,
          msg: `💨 Le métal a résisté aux flammes... [${item.name}] reste intact à +${item.refineLevel}.`,
        };
  };

  const handleForgeRelicChest = (tier: 'silver' | 'ruby'): EquipmentItem | null => {
    if (tier === 'silver') {
      if (state.silver < 350) return null;
      const forged = generateEquipmentItem(state.level);
      setState((prev) => ({
        ...prev,
        silver: prev.silver - 350,
        inventory: [forged, ...prev.inventory],
      }));
      return forged;
    } else {
      if (state.rubies < 35) return null;
      const roll = Math.random();
      const rarity: Rarity =
        roll > 0.82 ? 'cursed' : roll > 0.42 ? 'legendary' : 'epic';
      const forged = generateEquipmentItem(state.level, rarity);
      setState((prev) => ({
        ...prev,
        rubies: prev.rubies - 35,
        inventory: [forged, ...prev.inventory],
      }));
      return forged;
    }
  };

  // Mercenary Handlers
  const handleRecruitMerc = (mercId: string) => {
    const def = MERCENARIES.find((m) => m.id === mercId);
    if (!def || state.soulShards < def.recruitShardCost) return;
    setState((prev) => {
      const canDeploy = prev.mercenaries.filter((m) => m.deployed).length < 2;
      return {
        ...prev,
        soulShards: prev.soulShards - def.recruitShardCost,
        mercenaries: [
          ...prev.mercenaries,
          { id: mercId, level: 1, stars: 1, deployed: canDeploy },
        ],
      };
    });
    showToast(`👻 Pacte scellé ! ${def.name} rejoint votre garde !`);
  };

  const handleToggleDeployMerc = (mercId: string) => {
    setState((prev) => {
      const target = prev.mercenaries.find((m) => m.id === mercId);
      if (!target) return prev;
      if (!target.deployed) {
        const deployedCount = prev.mercenaries.filter((m) => m.deployed).length;
        if (deployedCount >= 2) {
          showToast('⚠️ Maximum 2 Mercenaires actifs simultanément. Retirez-en un d’abord.');
          return prev;
        }
      }
      return {
        ...prev,
        mercenaries: prev.mercenaries.map((m) =>
          m.id === mercId ? { ...m, deployed: !m.deployed } : m
        ),
      };
    });
  };

  const handleLevelUpMerc = (mercId: string) => {
    const target = state.mercenaries.find((m) => m.id === mercId);
    if (!target) return;
    const cost = Math.round(120 * Math.pow(1.28, target.level - 1));
    if (state.silver < cost) return;
    setState((prev) => ({
      ...prev,
      silver: prev.silver - cost,
      mercenaries: prev.mercenaries.map((m) =>
        m.id === mercId ? { ...m, level: m.level + 1 } : m
      ),
    }));
  };

  const handlePromoteStarMerc = (mercId: string) => {
    const target = state.mercenaries.find((m) => m.id === mercId);
    if (!target || target.stars >= 5) return;
    const cost = target.stars * 30;
    if (state.soulShards < cost) return;
    setState((prev) => ({
      ...prev,
      soulShards: prev.soulShards - cost,
      mercenaries: prev.mercenaries.map((m) =>
        m.id === mercId ? { ...m, stars: m.stars + 1 } : m
      ),
    }));
    showToast('⭐ Éveil Astral réussi ! La puissance du Mercenaire bondit !');
  };

  // Citadel Handlers
  const handleHarvestCitadel = () => {
    const s = Math.floor(state.citadelStoredSilver);
    const sh = Math.floor(state.citadelStoredShards);
    if (s <= 0 && sh <= 0) {
      showToast('Le coffre du Bastion se remplit progressivement chaque minute.');
      return;
    }
    setState((prev) => ({
      ...prev,
      silver: prev.silver + s,
      soulShards: prev.soulShards + sh,
      citadelStoredSilver: 0,
      citadelStoredShards: 0,
    }));
    showToast(`🏰 Récolté au Bastion : +${s} 🪙 Argent & +${sh} 🔮 Éclats !`);
  };

  const handleUpgradeCitadelBuilding = (id: CitadelBuildingState['id']) => {
    const meta = CITADEL_BUILDINGS_META.find((b) => b.id === id);
    const cur = state.citadelBuildings.find((b) => b.id === id);
    if (!meta || !cur) return;
    const silverCost = Math.round(meta.baseSilverCost * Math.pow(1.45, cur.level - 1));
    const shardCost = Math.round(meta.baseShardCost * Math.pow(1.35, cur.level - 1));
    if (state.silver < silverCost || state.soulShards < shardCost) return;

    setState((prev) => ({
      ...prev,
      silver: prev.silver - silverCost,
      soulShards: prev.soulShards - shardCost,
      citadelBuildings: prev.citadelBuildings.map((b) =>
        b.id === id ? { ...b, level: b.level + 1 } : b
      ),
      quests: prev.quests.map((q) =>
        q.category === 'citadel' ? { ...q, current: q.current + 1 } : q
      ),
    }));
    showToast(`🏰 ${meta.name} amélioré au Niveau ${cur.level + 1} !`);
  };

  // Clan, Quests & Chat
  const handleClaimQuest = (questId: string) => {
    const q = state.quests.find((item) => item.id === questId);
    if (!q || q.claimed || q.current < q.target) return;
    setState((prev) => ({
      ...prev,
      silver: prev.silver + q.rewardSilver,
      rubies: prev.rubies + q.rewardRubies,
      soulShards: prev.soulShards + q.rewardShards,
      quests: prev.quests.map((item) =>
        item.id === questId ? { ...item, claimed: true } : item
      ),
    }));
    showToast(
      `🎁 Quête validée : +${q.rewardSilver} 🪙, +${q.rewardRubies} ♦️ & +${q.rewardShards} 🔮 !`
    );
  };

  const handleDonateClan = () => {
    if (state.silver < 300) return;
    setState((prev) => {
      const nextContrib = prev.clanContribution + 100;
      const nextLvl = 1 + Math.floor(nextContrib / 300);
      return {
        ...prev,
        silver: prev.silver - 300,
        clanContribution: nextContrib,
        clanLevel: nextLvl,
      };
    });
    showToast('🔥 Offrande versée au Clan ! La bannière se renforce.');
  };

  const handleSwitchClan = (name: string, tag: string) => {
    setState((prev) => ({
      ...prev,
      clanName: name,
      clanTag: tag,
    }));
    showToast(`🛡️ Vous portez désormais la bannière [${tag}] ${name} !`);
  };

  const handleSendChat = (text: string, channel: 'Monde' | 'Clan') => {
    const rank = getArenaRank(state.honor);
    setState((prev) => ({
      ...prev,
      chatLog: [
        {
          id: `msg_${Date.now()}`,
          sender: prev.heroName,
          badge: `${rank.badge} Niv.${prev.level}`,
          channel,
          text,
          timestamp: 'À l’instant',
        },
        ...prev.chatLog.slice(0, 30),
      ],
    }));
  };

  const handleResetSave = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(createBlankSaveState());
    setCombatCtx(null);
  };

  if (!state.created) {
    return <CharacterCreation onComplete={handleCreateHero} />;
  }

  return (
    <div
      className={`min-h-screen mx-auto px-2.5 sm:px-4 py-2 sm:py-4 transition-all ${
        compactMobileMode ? 'max-w-[480px]' : 'max-w-4xl'
      }`}
    >
      {/* Floating Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#26171d] via-[#1a1218] to-[#26171d] border border-amber-400 text-xs sm:text-sm font-semibold text-amber-100 shadow-2xl whitespace-nowrap max-w-[92vw] truncate">
          {toast}
        </div>
      )}

      {/* Persistent Overmobile (Tiwar/Mrush) Top Bar */}
      <TopStatusBar
        state={state}
        stats={stats}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (combatCtx) setCombatCtx(null);
          setActiveTab(tab);
        }}
        compactMobileMode={compactMobileMode}
        onToggleMobileMode={() => setCompactMobileMode((v) => !v)}
        onRefillEnergy={handleRefillEnergy}
      />

      {/* Main Content Area: Active Combat OR Selected Hub Tab */}
      <main className="pb-12">
        {combatCtx ? (
          <CombatScreen
            state={state}
            stats={stats}
            context={combatCtx}
            introDialogue={combatIntroDialogue}
            victoryDialogue={combatVictoryDialogue}
            lastLootDrop={lastLootDrop}
            leveledUpTo={leveledUpTo}
            onFinishCombat={handleFinishCombat}
            onCloseAfterSummary={() => {
              setCombatCtx(null);
              setLastLootDrop(null);
              setLeveledUpTo(null);
            }}
          />
        ) : (
          <>
            {activeTab === 'sanctuary' && (
              <SanctuaryHub
                state={state}
                stats={stats}
                onNavigate={setActiveTab}
                onHarvestCitadel={handleHarvestCitadel}
              />
            )}

            {activeTab === 'campaign' && (
              <CampaignView
                state={state}
                stats={stats}
                onStartStage={handleStartCampaignStage}
              />
            )}

            {activeTab === 'arena' && (
              <ArenaView
                state={state}
                stats={stats}
                onFightRival={handleFightArenaRival}
              />
            )}

            {activeTab === 'coliseum' && (
              <ColiseumView
                state={state}
                stats={stats}
                onAttackWorldBoss={handleAttackWorldBoss}
                onEnterPitFloor={handleEnterPitFloor}
              />
            )}

            {activeTab === 'hero' && (
              <HeroForgeView
                state={state}
                stats={stats}
                onEquipItem={handleEquipItem}
                onSellItem={handleSellItem}
                onSellAllCommonRare={handleSellAllCommonRare}
                onTrainStat={handleTrainStat}
                onRefineSlot={handleRefineSlot}
                onForgeRelicChest={handleForgeRelicChest}
              />
            )}

            {activeTab === 'mercenaries' && (
              <MercenariesView
                state={state}
                onRecruit={handleRecruitMerc}
                onToggleDeploy={handleToggleDeployMerc}
                onLevelUpMerc={handleLevelUpMerc}
                onPromoteStar={handlePromoteStarMerc}
              />
            )}

            {activeTab === 'citadel' && (
              <CitadelView
                state={state}
                stats={stats}
                onHarvest={handleHarvestCitadel}
                onUpgradeBuilding={handleUpgradeCitadelBuilding}
                onRaidFortress={handleRaidFortress}
              />
            )}

            {activeTab === 'clan' && (
              <ClanTavernView
                state={state}
                onClaimQuest={handleClaimQuest}
                onDonateClan={handleDonateClan}
                onSwitchClan={handleSwitchClan}
                onSendChat={handleSendChat}
                onResetSave={handleResetSave}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
export default App;
