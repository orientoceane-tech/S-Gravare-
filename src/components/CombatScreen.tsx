import React, { useEffect, useRef, useState } from 'react';
import { MERCENARIES, RARITY_META, SLOT_META } from '../data/content';
import { getHeroById } from '../data/heroes';
import { CLASSES, getHeroPortrait } from '../data/loreAndClasses';
import { playSfx } from '../engine/soundEffects';
import { getMercenaryStats } from '../engine/statsAndCombat';
import {
  ActiveCombatContext,
  ClassSkill,
  ComputedStats,
  EquipmentItem,
  GameSaveState,
  StoryDialogueLine,
} from '../types/game';
import { FastForward, Play, Pause, RotateCcw, Shield, Sparkles, Swords, Trophy, Skull } from 'lucide-react';

interface CombatUnitEnemy {
  uid: string;
  name: string;
  title: string;
  portrait: string;
  level: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  crit: number;
  isBoss?: boolean;
  specialMoveName?: string;
  bleedTurns: number;
  bleedDmg: number;
  stunTurns: number;
  weakenTurns: number;
}

interface FloatingPopup {
  id: string;
  targetUid: string; // 'hero' or enemy uid
  text: string;
  isCrit?: boolean;
  isHeal?: boolean;
}

export interface CombatResultPayload {
  victory: boolean;
  totalDamageDealt: number;
  turns: number;
}

interface CombatScreenProps {
  state: GameSaveState;
  stats: ComputedStats;
  context: ActiveCombatContext;
  introDialogue?: StoryDialogueLine[];
  victoryDialogue?: StoryDialogueLine[];
  lastLootDrop: EquipmentItem | null;
  leveledUpTo: number | null;
  pendingMoralStageId?: string | null;
  onChooseMoralAlignment?: (stageId: string, choice: 'purity' | 'corruption') => void;
  onFinishCombat: (result: CombatResultPayload) => void;
  onCloseAfterSummary: () => void;
}

export const CombatScreen: React.FC<CombatScreenProps> = ({
  state,
  stats,
  context,
  introDialogue,
  victoryDialogue,
  lastLootDrop,
  leveledUpTo,
  pendingMoralStageId,
  onChooseMoralAlignment,
  onFinishCombat,
  onCloseAfterSummary,
}) => {
  const heroDef = getHeroById(state.heroId);
  // Les compétences affichées et utilisées sont celles du héros choisi.
  const cls = { ...(CLASSES[state.classId] || CLASSES.executeur), skills: heroDef.skills };
  const heroPortrait = getHeroPortrait(state.lineage, state.gender);
  const deployedMercs = state.mercenaries.filter((m) => m.deployed).slice(0, 2);

  // Story dialogue state
  const [dialogueQueue, setDialogueQueue] = useState<StoryDialogueLine[]>(
    introDialogue && introDialogue.length > 0 ? introDialogue : []
  );
  const [dialogueMode, setDialogueMode] = useState<'intro' | 'victory' | null>(
    introDialogue && introDialogue.length > 0 ? 'intro' : null
  );

  // Hero combat state
  const [heroHp, setHeroHp] = useState(stats.maxHp);
  const [heroRage, setHeroRage] = useState(25);
  const [heroShieldTurns, setHeroShieldTurns] = useState(0);
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});

  // Enemies state
  const [enemies, setEnemies] = useState<CombatUnitEnemy[]>(() =>
    context.enemies.map((e, idx) => ({
      uid: `${e.id}_${idx}`,
      name: e.name,
      title: e.title,
      portrait: e.portrait,
      level: e.level,
      hp: e.hp,
      maxHp: e.hp,
      atk: e.atk,
      def: e.def,
      crit: e.crit,
      isBoss: e.isBoss,
      specialMoveName: e.specialMoveName,
      bleedTurns: 0,
      bleedDmg: 0,
      stunTurns: 0,
      weakenTurns: 0,
    }))
  );

  const [selectedTargetUid, setSelectedTargetUid] = useState<string>(
    () => `${context.enemies[0]?.id}_0`
  );
  const [turn, setTurn] = useState(1);
  const [totalDamageDealt, setTotalDamageDealt] = useState(0);
  const [logs, setLogs] = useState<{ id: string; text: string; tone: 'hero' | 'merc' | 'enemy' | 'sys' }[]>([
    {
      id: 'init',
      text: `⚔️ Début de l’affrontement : ${context.title} ! Choisissez une compétence ou activez le Duel Rapide.`,
      tone: 'sys',
    },
  ]);

  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [shakingUid, setShakingUid] = useState<string | null>(null);
  const [autoMode, setAutoMode] = useState(false);
  const [finished, setFinished] = useState<'victory' | 'defeat' | null>(null);
  const reportedRef = useRef(false);

  const pushPopup = (targetUid: string, text: string, isCrit = false, isHeal = false) => {
    const id = `pop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setPopups((prev) => [...prev.slice(-6), { id, targetUid, text, isCrit, isHeal }]);
    setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
    }, 1050);
  };

  const triggerShake = (uid: string) => {
    setShakingUid(uid);
    setTimeout(() => setShakingUid(null), 350);
  };

  // Ensure selectedTargetUid always points to a living enemy
  useEffect(() => {
    const alive = enemies.filter((e) => e.hp > 0);
    if (alive.length > 0 && !alive.some((e) => e.uid === selectedTargetUid)) {
      setSelectedTargetUid(alive[0].uid);
    }
  }, [enemies, selectedTargetUid]);

  const executeRound = (skill: ClassSkill) => {
    if (finished || dialogueMode) return;

    let currentHeroHp = heroHp;
    let currentHeroRage = heroRage;
    let currentShieldTurns = heroShieldTurns;
    let currentEnemies = enemies.map((e) => ({ ...e }));
    let dmgAccum = 0;
    const roundLogs: { id: string; text: string; tone: 'hero' | 'merc' | 'enemy' | 'sys' }[] = [];

    // Spend / gain rage
    currentHeroRage = Math.min(100, Math.max(0, currentHeroRage - skill.rageCost + skill.rageGain));

    // Cooldown update
    const nextCds: Record<string, number> = {};
    Object.entries(cooldowns).forEach(([k, v]) => {
      if (v > 1) nextCds[k] = v - 1;
    });
    if (skill.cooldown > 0) {
      nextCds[skill.id] = skill.cooldown;
    }

    // Determine target(s)
    const aliveTargets = currentEnemies.filter((e) => e.hp > 0);
    if (aliveTargets.length === 0) return;

    const primaryTarget =
      aliveTargets.find((e) => e.uid === selectedTargetUid) || aliveTargets[0];
    const hitTargets = skill.isAoE ? aliveTargets : [primaryTarget];

    // 1. HERO SKILL EXECUTION
    hitTargets.forEach((t) => {
      const effectiveDef = t.weakenTurns > 0 ? t.def * 0.7 : t.def;
      const mitigation = 100 / (100 + effectiveDef * 0.9);
      const isCrit = Math.random() * 100 < stats.crit;
      const critMult = isCrit ? 1.65 : 1.0;
      const variance = 0.94 + Math.random() * 0.12;
      const dmg = Math.max(
        12,
        Math.round(stats.atk * skill.multiplier * mitigation * critMult * variance)
      );

      t.hp = Math.max(0, t.hp - dmg);
      dmgAccum += dmg;

      triggerShake(t.uid);
      pushPopup(t.uid, `${isCrit ? 'CRIT ! ' : ''}-${dmg}`, isCrit, false);
      playSfx(isCrit ? 'crit' : 'hit', state.soundEnabled);

      roundLogs.push({
        id: `log_h_${t.uid}_${Math.random()}`,
        text: `${skill.icon} ${state.heroName} lance [${skill.name}] sur ${t.name} : -${dmg} PV${
          isCrit ? ' (COUP CRITIQUE !)' : ''
        }`,
        tone: 'hero',
      });

      // Apply skill effects
      if (skill.effect && t.hp > 0) {
        if (skill.effect.type === 'bleed') {
          t.bleedTurns = skill.effect.duration;
          t.bleedDmg = Math.round(stats.atk * skill.effect.value);
          roundLogs.push({
            id: `log_bleed_${t.uid}_${Math.random()}`,
            text: `🩸 ${t.name} subit une Hémorragie (${t.bleedDmg} dégâts/tour) !`,
            tone: 'hero',
          });
        } else if (skill.effect.type === 'weaken') {
          t.weakenTurns = skill.effect.duration;
          roundLogs.push({
            id: `log_weak_${t.uid}_${Math.random()}`,
            text: `💥 L'armure de ${t.name} est fissurée (-30% Défense) !`,
            tone: 'hero',
          });
        } else if (skill.effect.type === 'stun') {
          t.stunTurns = skill.effect.duration;
          roundLogs.push({
            id: `log_stun_${t.uid}_${Math.random()}`,
            text: `⚡ ${t.name} est ÉTOURDI !`,
            tone: 'hero',
          });
        }
      }
    });

    if (skill.effect?.type === 'shield') {
      currentShieldTurns = skill.effect.duration;
    }

    if (skill.healPercent) {
      const healAmt = Math.round(stats.maxHp * skill.healPercent);
      currentHeroHp = Math.min(stats.maxHp, currentHeroHp + healAmt);
      pushPopup('hero', `+${healAmt} PV`, false, true);
      roundLogs.push({
        id: `log_heal_${Math.random()}`,
        text: `✨ ${state.heroName} régénère +${healAmt} PV !`,
        tone: 'hero',
      });
    }

    // 2. OBSIDIAN PACT MERCENARIES TURN
    deployedMercs.forEach((om) => {
      const stillAlive = currentEnemies.filter((e) => e.hp > 0);
      if (stillAlive.length === 0) return;
      const mDef = MERCENARIES.find((m) => m.id === om.id);
      if (!mDef) return;
      const mStats = getMercenaryStats(om);

      const mTargets = mDef.skillType === 'aoe' ? stillAlive : [stillAlive[0]];
      mTargets.forEach((mt) => {
        const effDef = mt.weakenTurns > 0 ? mt.def * 0.7 : mt.def;
        const mit = 100 / (100 + effDef * 0.85);
        const mDmg = Math.max(8, Math.round(mStats.atk * mDef.skillPower * mit));
        mt.hp = Math.max(0, mt.hp - mDmg);
        dmgAccum += mDmg;
        pushPopup(mt.uid, `-${mDmg}`, false, false);
        roundLogs.push({
          id: `log_m_${om.id}_${mt.uid}_${Math.random()}`,
          text: `👻 [${mDef.name}] déclenche ${mDef.skillName} sur ${mt.name} : -${mDmg} PV`,
          tone: 'merc',
        });

        if (mDef.skillType === 'weaken_boss' && mt.hp > 0) {
          mt.weakenTurns = Math.max(mt.weakenTurns, 2);
        }
      });

      if (mDef.skillType === 'heal_ally') {
        const h = Math.round(stats.maxHp * 0.1);
        currentHeroHp = Math.min(stats.maxHp, currentHeroHp + h);
        pushPopup('hero', `+${h}`, false, true);
      } else if (mDef.skillType === 'shield_ally') {
        currentShieldTurns = Math.max(currentShieldTurns, 1);
      }
    });

    // Check victory before enemy counterattack
    if (currentEnemies.every((e) => e.hp <= 0)) {
      const nextTotalDmg = totalDamageDealt + dmgAccum;
      setEnemies(currentEnemies);
      setHeroHp(currentHeroHp);
      setHeroRage(currentHeroRage);
      setCooldowns(nextCds);
      setTotalDamageDealt(nextTotalDmg);
      setLogs((prev) => [...roundLogs.reverse(), ...prev].slice(0, 40));
      concludeBattle(true, nextTotalDmg, turn);
      return;
    }

    // 3. ENEMIES & BOSS TURN
    currentEnemies.forEach((en) => {
      if (en.hp <= 0 || currentHeroHp <= 0) return;

      // Bleed DOT
      if (en.bleedTurns > 0) {
        en.hp = Math.max(0, en.hp - en.bleedDmg);
        en.bleedTurns -= 1;
        dmgAccum += en.bleedDmg;
        roundLogs.push({
          id: `log_dot_${en.uid}_${Math.random()}`,
          text: `🩸 Hémorragie inflige -${en.bleedDmg} PV à ${en.name}.`,
          tone: 'hero',
        });
        if (en.hp <= 0) return;
      }

      if (en.weakenTurns > 0) en.weakenTurns -= 1;

      if (en.stunTurns > 0) {
        en.stunTurns -= 1;
        roundLogs.push({
          id: `log_stuned_${en.uid}_${Math.random()}`,
          text: `⚡ ${en.name} est étourdi et ne peut pas attaquer ce tour !`,
          tone: 'sys',
        });
        return;
      }

      // Boss special every 3rd turn
      const isBossSpecial = en.isBoss && turn % 3 === 0;
      const moveMult = isBossSpecial ? 1.48 : 1.0;
      const shieldRed = currentShieldTurns > 0 ? 0.68 : 1.0;
      const heroMit = 100 / (100 + stats.def * 0.95);
      const isEnemyCrit = Math.random() * 100 < en.crit;
      const rawEnemyDmg =
        en.atk * moveMult * heroMit * shieldRed * (isEnemyCrit ? 1.45 : 1.0);
      const finalEnemyDmg = Math.max(8, Math.round(rawEnemyDmg));

      currentHeroHp = Math.max(0, currentHeroHp - finalEnemyDmg);
      currentHeroRage = Math.min(100, currentHeroRage + 12);
      triggerShake('hero');
      pushPopup('hero', `-${finalEnemyDmg}`, isEnemyCrit, false);

      roundLogs.push({
        id: `log_e_${en.uid}_${Math.random()}`,
        text: isBossSpecial
          ? `🔥 BOSS [${en.name}] déchaîne « ${en.specialMoveName || 'Furie Titanesque'} » : -${finalEnemyDmg} PV !`
          : `🗡️ ${en.name} attaque ${state.heroName} : -${finalEnemyDmg} PV${
              currentShieldTurns > 0 ? ' (Atténué par Égide)' : ''
            }`,
        tone: 'enemy',
      });
    });

    if (currentShieldTurns > 0) currentShieldTurns -= 1;

    const nextTotalDmg = totalDamageDealt + dmgAccum;
    setEnemies(currentEnemies);
    setHeroHp(currentHeroHp);
    setHeroRage(currentHeroRage);
    setHeroShieldTurns(currentShieldTurns);
    setCooldowns(nextCds);
    setTotalDamageDealt(nextTotalDmg);
    setTurn((t) => t + 1);
    setLogs((prev) => [...roundLogs.reverse(), ...prev].slice(0, 45));

    if (currentEnemies.every((e) => e.hp <= 0)) {
      concludeBattle(true, nextTotalDmg, turn);
    } else if (currentHeroHp <= 0) {
      // Note: World Boss raids count as completed contribution if you dealt damage!
      const raidSuccess = context.mode === 'worldboss' && nextTotalDmg > 0;
      concludeBattle(raidSuccess, nextTotalDmg, turn);
    }
  };

  // Instant 1-Click Battle Resolution
  const resolveInstantlyBattle = () => {
    if (finished || dialogueMode) return;
    setAutoMode(false);

    let simHeroHp = heroHp;
    let simRage = heroRage;
    let simShield = heroShieldTurns;
    let simCds = { ...cooldowns };
    let simEnemies = enemies.map((e) => ({ ...e }));
    let simTurn = turn;
    let simTotalDmg = totalDamageDealt;
    const simLogs: { id: string; text: string; tone: 'hero' | 'merc' | 'enemy' | 'sys' }[] = [];

    while (simHeroHp > 0 && simEnemies.some((e) => e.hp > 0) && simTurn <= 40) {
      // Pick strongest available skill
      const sortedSkills = [...cls.skills].reverse();
      const chosen =
        sortedSkills.find((s) => (simCds[s.id] || 0) === 0 && simRage >= s.rageCost) ||
        cls.skills[0];

      simRage = Math.min(100, Math.max(0, simRage - chosen.rageCost + chosen.rageGain));
      const updatedCds: Record<string, number> = {};
      Object.entries(simCds).forEach(([k, v]) => {
        if (v > 1) updatedCds[k] = v - 1;
      });
      if (chosen.cooldown > 0) updatedCds[chosen.id] = chosen.cooldown;
      simCds = updatedCds;

      const alive = simEnemies.filter((e) => e.hp > 0);
      const targets = chosen.isAoE ? alive : [alive[0]];

      targets.forEach((t) => {
        const effDef = t.weakenTurns > 0 ? t.def * 0.7 : t.def;
        const mit = 100 / (100 + effDef * 0.9);
        const isCrit = Math.random() * 100 < stats.crit;
        const dmg = Math.max(
          12,
          Math.round(stats.atk * chosen.multiplier * mit * (isCrit ? 1.65 : 1.0))
        );
        t.hp = Math.max(0, t.hp - dmg);
        simTotalDmg += dmg;
        simLogs.push({
          id: `fast_h_${simTurn}_${t.uid}`,
          text: `[Tour ${simTurn}] ${chosen.icon} ${state.heroName} (${chosen.name}) → ${t.name} : -${dmg} PV${
            isCrit ? ' CRIT!' : ''
          }`,
          tone: 'hero',
        });
        if (chosen.effect && t.hp > 0) {
          if (chosen.effect.type === 'bleed') {
            t.bleedTurns = chosen.effect.duration;
            t.bleedDmg = Math.round(stats.atk * chosen.effect.value);
          } else if (chosen.effect.type === 'weaken') {
            t.weakenTurns = chosen.effect.duration;
          } else if (chosen.effect.type === 'stun') {
            t.stunTurns = chosen.effect.duration;
          }
        }
      });

      if (chosen.effect?.type === 'shield') simShield = chosen.effect.duration;
      if (chosen.healPercent) {
        simHeroHp = Math.min(stats.maxHp, simHeroHp + Math.round(stats.maxHp * chosen.healPercent));
      }

      // Mercenaries
      deployedMercs.forEach((om) => {
        const stillAlive = simEnemies.filter((e) => e.hp > 0);
        if (stillAlive.length === 0) return;
        const mDef = MERCENARIES.find((m) => m.id === om.id);
        if (!mDef) return;
        const mStats = getMercenaryStats(om);
        const mTargets = mDef.skillType === 'aoe' ? stillAlive : [stillAlive[0]];
        mTargets.forEach((mt) => {
          const mit = 100 / (100 + mt.def * 0.85);
          const mDmg = Math.max(8, Math.round(mStats.atk * mDef.skillPower * mit));
          mt.hp = Math.max(0, mt.hp - mDmg);
          simTotalDmg += mDmg;
        });
        if (mDef.skillType === 'heal_ally') {
          simHeroHp = Math.min(stats.maxHp, simHeroHp + Math.round(stats.maxHp * 0.1));
        }
      });

      if (simEnemies.every((e) => e.hp <= 0)) break;

      // Enemy attacks
      simEnemies.forEach((en) => {
        if (en.hp <= 0 || simHeroHp <= 0) return;
        if (en.bleedTurns > 0) {
          en.hp = Math.max(0, en.hp - en.bleedDmg);
          en.bleedTurns -= 1;
          simTotalDmg += en.bleedDmg;
          if (en.hp <= 0) return;
        }
        if (en.weakenTurns > 0) en.weakenTurns -= 1;
        if (en.stunTurns > 0) {
          en.stunTurns -= 1;
          return;
        }
        const moveMult = en.isBoss && simTurn % 3 === 0 ? 1.48 : 1.0;
        const shieldRed = simShield > 0 ? 0.68 : 1.0;
        const heroMit = 100 / (100 + stats.def * 0.95);
        const eDmg = Math.max(8, Math.round(en.atk * moveMult * heroMit * shieldRed));
        simHeroHp = Math.max(0, simHeroHp - eDmg);
        simRage = Math.min(100, simRage + 12);
        simLogs.push({
          id: `fast_e_${simTurn}_${en.uid}`,
          text: `[Tour ${simTurn}] 🗡️ ${en.name} inflige -${eDmg} PV`,
          tone: 'enemy',
        });
      });

      if (simShield > 0) simShield -= 1;
      simTurn += 1;
    }

    const won =
      simEnemies.every((e) => e.hp <= 0) ||
      (context.mode === 'worldboss' && simTotalDmg > 0);

    setEnemies(simEnemies);
    setHeroHp(simHeroHp);
    setHeroRage(simRage);
    setTurn(simTurn);
    setTotalDamageDealt(simTotalDmg);
    setLogs((prev) => [...simLogs.reverse(), ...prev].slice(0, 50));
    concludeBattle(won, simTotalDmg, simTurn);
  };

  const concludeBattle = (won: boolean, finalDamage: number, finalTurn: number) => {
    setAutoMode(false);
    setFinished(won ? 'victory' : 'defeat');
    if (won) {
      playSfx('victory', state.soundEnabled);
    }
    if (won && victoryDialogue && victoryDialogue.length > 0) {
      setDialogueQueue(victoryDialogue);
      setDialogueMode('victory');
    }
    if (!reportedRef.current) {
      reportedRef.current = true;
      onFinishCombat({
        victory: won,
        totalDamageDealt: finalDamage,
        turns: finalTurn,
      });
    }
  };

  // Auto x2 loop
  useEffect(() => {
    if (!autoMode || finished || dialogueMode) return;
    const timer = setTimeout(() => {
      const sortedSkills = [...cls.skills].reverse();
      const chosen =
        sortedSkills.find((s) => (cooldowns[s.id] || 0) === 0 && heroRage >= s.rageCost) ||
        cls.skills[0];
      executeRound(chosen);
    }, 620);
    return () => clearTimeout(timer);
  });

  const heroHpPct = Math.max(0, Math.round((heroHp / stats.maxHp) * 100));

  return (
    <div className="space-y-3">
      {/* Story Dialogue Modal / Card when active */}
      {dialogueMode && dialogueQueue.length > 0 && (
        <div className="obsidian-panel rounded-xl p-4 border-2 border-amber-500/60 bg-gradient-to-b from-[#1d1321] to-[#0d0910]">
          <div className="flex items-start gap-3">
            <img
              src={dialogueQueue[0].portrait}
              alt={dialogueQueue[0].speaker}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover object-top border-2 border-amber-400 shrink-0"
            />
            <div className="flex-1">
              <div className="text-[11px] uppercase tracking-wider text-amber-400 font-bold">
                {dialogueQueue[0].title}
              </div>
              <h3 className="text-base sm:text-lg font-bold text-amber-100">
                {dialogueQueue[0].speaker}
              </h3>
              <p className="text-xs sm:text-sm text-stone-200 mt-1.5 leading-relaxed italic">
                « {dialogueQueue[0].text} »
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-3">
            <button
              type="button"
              onClick={() => {
                setDialogueQueue([]);
                setDialogueMode(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-300 hover:text-white cursor-pointer"
            >
              Passer
            </button>
            <button
              type="button"
              onClick={() => {
                if (dialogueQueue.length > 1) {
                  setDialogueQueue(dialogueQueue.slice(1));
                } else {
                  setDialogueQueue([]);
                  setDialogueMode(null);
                }
              }}
              className="px-4 py-1.5 rounded-lg gold-btn text-xs font-bold text-amber-50 cursor-pointer"
            >
              {dialogueQueue.length > 1 ? 'Suivant →' : 'Continuer ⚔️'}
            </button>
          </div>
        </div>
      )}

      {/* Battle Header */}
      <div className="obsidian-panel rounded-xl p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-3 border-b border-amber-700/30">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-red-400 font-bold">
              Tour {turn} • {context.subtitle}
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-amber-100">
              {context.title}
            </h2>
          </div>

          {!finished && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAutoMode(!autoMode)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 border transition cursor-pointer ${
                  autoMode
                    ? 'bg-amber-600/30 border-amber-400 text-amber-200'
                    : 'bg-black/60 border-stone-700 text-stone-300 hover:border-amber-500/50'
                }`}
              >
                {autoMode ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                Auto x2
              </button>

              <button
                type="button"
                onClick={resolveInstantlyBattle}
                title="Résoudre immédiatement le combat en 1 clic (Duel Éclair)"
                className="px-3 py-1.5 rounded-lg gold-btn text-xs font-bold text-amber-50 flex items-center gap-1 cursor-pointer"
              >
                <FastForward className="w-3.5 h-3.5" />
                Duel 1-Clic
              </button>
            </div>
          )}
        </div>

        {/* Visual Battlefield Arena (Hero + Mercenaries VS Enemies / Titan) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
          {/* LEFT: Player Squad */}
          <div className="rounded-xl p-3 bg-gradient-to-b from-[#17111d] to-[#0c0910] border border-amber-600/30 flex flex-col justify-between">
            <div className="text-[10px] uppercase tracking-wider text-amber-400/90 font-bold mb-2">
              Escouade du Porteur
            </div>

            {/* Hero Card */}
            <div
              className={`relative p-2.5 rounded-lg bg-black/55 border border-amber-500/50 mb-2 ${
                shakingUid === 'hero' ? 'animate-hit-shake' : ''
              }`}
            >
              {/* Floating Popups for Hero */}
              {popups
                .filter((p) => p.targetUid === 'hero')
                .map((p) => (
                  <div
                    key={p.id}
                    className={`animate-float-dmg pointer-events-none absolute left-1/2 top-0 z-20 font-display font-extrabold text-sm px-2 py-0.5 rounded ${
                      p.isHeal
                        ? 'text-emerald-300 bg-emerald-950/90 border border-emerald-500/50'
                        : 'text-red-300 bg-red-950/90 border border-red-500/50'
                    }`}
                  >
                    {p.text}
                  </div>
                ))}

              <div className="flex items-center gap-3">
                <img
                  src={heroPortrait}
                  alt={state.heroName}
                  className="w-14 h-14 rounded-lg object-cover object-top border border-amber-400 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display font-bold text-sm text-amber-100 truncate">
                      {state.heroName}
                    </span>
                    {heroShieldTurns > 0 && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-900/80 text-sky-200 border border-sky-400/40">
                        🛡️ Égide ({heroShieldTurns}t)
                      </span>
                    )}
                  </div>

                  {/* HP Bar */}
                  <div className="mt-1">
                    <div className="flex justify-between text-[10px] text-emerald-300 font-semibold mb-0.5">
                      <span>PV</span>
                      <span>
                        {heroHp} / {stats.maxHp}
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-black rounded-full overflow-hidden border border-emerald-900/60">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-300"
                        style={{ width: `${heroHpPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Rage Bar */}
                  <div className="mt-1.5">
                    <div className="flex justify-between text-[10px] text-amber-300 font-semibold mb-0.5">
                      <span>🔥 Fureur d’Obsidienne</span>
                      <span>{heroRage} / 100</span>
                    </div>
                    <div className="w-full h-2 bg-black rounded-full overflow-hidden border border-amber-900/60">
                      <div
                        className="h-full bg-gradient-to-r from-orange-600 via-amber-500 to-yellow-300 transition-all duration-300"
                        style={{ width: `${heroRage}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Active Mercenaries */}
            <div className="space-y-1.5">
              {deployedMercs.map((om) => {
                const mDef = MERCENARIES.find((m) => m.id === om.id);
                if (!mDef) return null;
                const mStats = getMercenaryStats(om);
                return (
                  <div
                    key={om.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-purple-950/25 border border-purple-500/35"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={mDef.portrait}
                        alt={mDef.name}
                        className="w-9 h-9 rounded-md object-cover object-top border border-purple-400/60 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-purple-200 truncate">
                          {mDef.name}{' '}
                          <span className="text-amber-400">{'★'.repeat(om.stars)}</span>
                        </div>
                        <div className="text-[10px] text-stone-400 truncate">
                          Soutien auto : {mDef.skillName} (⚔️ {mStats.atk})
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-900/60 text-purple-200 shrink-0">
                      Niv.{om.level}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* RIGHT: Enemies / Cursed Titan Boss */}
          <div className="rounded-xl p-3 bg-gradient-to-b from-[#211015] to-[#0d080b] border border-red-600/35 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] uppercase tracking-wider text-red-400 font-bold">
                Adversaires (Cliquez pour cibler)
              </span>
              {context.mode === 'worldboss' && (
                <span className="text-[10px] text-amber-300 font-bold">
                  Dégâts totaux : {totalDamageDealt.toLocaleString('fr-FR')}
                </span>
              )}
            </div>

            <div className="space-y-2 my-auto">
              {enemies.map((en) => {
                const hpPct = Math.max(0, Math.round((en.hp / en.maxHp) * 100));
                const isSelected = selectedTargetUid === en.uid && en.hp > 0;
                const dead = en.hp <= 0;

                return (
                  <div
                    key={en.uid}
                    onClick={() => {
                      if (!dead) setSelectedTargetUid(en.uid);
                    }}
                    className={`relative p-2.5 rounded-lg border transition cursor-pointer ${
                      dead
                        ? 'opacity-45 bg-black/30 border-stone-800'
                        : isSelected
                        ? 'bg-red-950/40 border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.22)]'
                        : 'bg-black/55 border-red-800/50 hover:border-red-400'
                    } ${shakingUid === en.uid ? 'animate-hit-shake' : ''}`}
                  >
                    {/* Floating Damage Popups */}
                    {popups
                      .filter((p) => p.targetUid === en.uid)
                      .map((p) => (
                        <div
                          key={p.id}
                          className={`animate-float-dmg pointer-events-none absolute left-1/2 top-0 z-20 font-display font-extrabold px-2 py-0.5 rounded ${
                            p.isCrit
                              ? 'text-sm sm:text-base text-amber-200 bg-red-700/95 border border-amber-300'
                              : 'text-xs sm:text-sm text-red-200 bg-black/90 border border-red-500/50'
                          }`}
                        >
                          {p.text}
                        </div>
                      ))}

                    <div className="flex items-center gap-3">
                      <img
                        src={en.portrait}
                        alt={en.name}
                        className={`${
                          en.isBoss ? 'w-16 h-16' : 'w-12 h-12'
                        } rounded-lg object-cover object-top border ${
                          en.isBoss ? 'border-red-400' : 'border-stone-600'
                        } shrink-0`}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1 flex-wrap">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {en.isBoss && (
                              <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-red-600 text-white uppercase">
                                TITAN
                              </span>
                            )}
                            <span className="font-display font-bold text-xs sm:text-sm text-amber-100 truncate">
                              {en.name}
                            </span>
                          </div>
                          <span className="text-[10px] text-stone-400">Niv.{en.level}</span>
                        </div>

                        <div className="text-[10px] text-stone-400 truncate">{en.title}</div>

                        {/* Enemy HP Bar */}
                        <div className="mt-1">
                          <div className="flex justify-between text-[10px] text-red-300 font-semibold mb-0.5">
                            <span>{dead ? 'VAINCU' : 'PV'}</span>
                            <span>
                              {en.hp.toLocaleString('fr-FR')} / {en.maxHp.toLocaleString('fr-FR')}
                            </span>
                          </div>
                          <div className="w-full h-2.5 bg-black rounded-full overflow-hidden border border-red-900/70">
                            <div
                              className="h-full bg-gradient-to-r from-red-700 via-red-500 to-amber-500 transition-all duration-300"
                              style={{ width: `${hpPct}%` }}
                            />
                          </div>
                        </div>

                        {/* Status Debuffs */}
                        <div className="flex gap-1 mt-1 flex-wrap">
                          {en.bleedTurns > 0 && (
                            <span className="text-[9px] px-1.5 rounded bg-red-900/80 text-red-200">
                              🩸 Saignement ({en.bleedTurns}t)
                            </span>
                          )}
                          {en.weakenTurns > 0 && (
                            <span className="text-[9px] px-1.5 rounded bg-amber-900/80 text-amber-200">
                              💥 Armure -30% ({en.weakenTurns}t)
                            </span>
                          )}
                          {en.stunTurns > 0 && (
                            <span className="text-[9px] px-1.5 rounded bg-purple-900/80 text-purple-200">
                              ⚡ Étourdi
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Tactical Skill Bar OR Battle Conclusion */}
        {!finished ? (
          <div className="mt-3 pt-3 border-t border-amber-700/25">
            <div className="text-[11px] uppercase tracking-wider text-amber-300 font-bold mb-2">
              Compétences de {cls.name} (Tour par Tour) :
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {cls.skills.map((sk) => {
                const cd = cooldowns[sk.id] || 0;
                const noRage = heroRage < sk.rageCost;
                const disabled = cd > 0 || noRage || Boolean(dialogueMode);

                return (
                  <button
                    key={sk.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => executeRound(sk)}
                    className={`p-2.5 rounded-xl text-left border transition relative ${
                      disabled
                        ? 'bg-stone-950/70 border-stone-800 opacity-55 cursor-not-allowed'
                        : sk.rageCost >= 60
                        ? 'bg-gradient-to-b from-red-900/75 to-amber-950/75 border-amber-400 hover:brightness-110 cursor-pointer'
                        : 'obsidian-card hover:border-amber-400 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-lg">{sk.icon}</span>
                      {cd > 0 ? (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-stone-800 text-amber-300">
                          ⏳ {cd}t
                        </span>
                      ) : sk.rageCost > 0 ? (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-950/90 border border-orange-500/40 text-orange-300">
                          🔥 -{sk.rageCost}
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-950/90 text-emerald-300">
                          🔥 +{sk.rageGain}
                        </span>
                      )}
                    </div>
                    <div className="font-display font-bold text-xs text-amber-100 leading-tight">
                      {sk.name}
                    </div>
                    <div className="text-[10px] text-stone-400 leading-snug mt-0.5 line-clamp-2">
                      {sk.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* VICTORY / DEFEAT SUMMARY PANEL */
          <div
            className={`mt-4 p-4 rounded-xl border-2 ${
              finished === 'victory'
                ? 'bg-gradient-to-b from-amber-950/55 to-[#120d15] border-amber-400/80'
                : 'bg-gradient-to-b from-red-950/55 to-[#120d15] border-red-500/70'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  {finished === 'victory' ? (
                    <Trophy className="w-6 h-6 text-amber-400" />
                  ) : (
                    <Skull className="w-6 h-6 text-red-400" />
                  )}
                  <h3 className="text-lg sm:text-xl font-extrabold text-amber-100">
                    {finished === 'victory'
                      ? context.mode === 'worldboss'
                        ? 'Assaut Héroïque sur le Titan !'
                        : 'Victoire Sanglante !'
                      : 'Défaite dans les Cendres...'}
                  </h3>
                </div>

                {leveledUpTo && finished === 'victory' && (
                  <div className="mt-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/25 border border-amber-300 text-xs font-bold text-amber-200">
                    <Sparkles className="w-3.5 h-3.5" /> NIVEAU SUPÉRIEUR ! Vous atteignez le Niveau {leveledUpTo} !
                  </div>
                )}

                {finished === 'victory' ? (
                  <div className="flex flex-wrap gap-3 mt-2 text-xs font-semibold">
                    <span className="text-amber-300">✨ +{context.rewards.xp} EXP</span>
                    <span className="text-stone-200">🪙 +{context.rewards.silver} Argent</span>
                    {context.rewards.rubies > 0 && (
                      <span className="text-red-400">♦️ +{context.rewards.rubies} Rubis</span>
                    )}
                    {context.rewards.soulShards > 0 && (
                      <span className="text-purple-300">
                        🔮 +{context.rewards.soulShards} Éclats d’Âme
                      </span>
                    )}
                    {context.rewards.honor && (
                      <span className="text-amber-400">🏆 +{context.rewards.honor} Honneur</span>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-stone-300 mt-1">
                    Conseil : Entraînez vos stats, raffinez vos armes chez Torvald ou recrutez un Mercenaire avant de retenter !
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={onCloseAfterSummary}
                className="px-5 py-2.5 rounded-xl gold-btn font-display font-bold text-sm text-amber-50 shrink-0 cursor-pointer"
              >
                Continuer →
              </button>
            </div>

            {/* Moral Choice on Act Boss Shard */}
            {finished === 'victory' && pendingMoralStageId && onChooseMoralAlignment && (
              <div className="mt-3 p-3.5 rounded-xl bg-gradient-to-r from-sky-950/60 via-[#17111e] to-red-950/60 border border-amber-400/70 space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  ⚖️ Choix du Destin — L’Éclat d’Obsidienne du Titan palpite entre vos mains :
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onChooseMoralAlignment(pendingMoralStageId, 'purity')}
                    className="p-2.5 rounded-lg bg-sky-950/80 hover:bg-sky-900 border border-sky-400/60 text-left cursor-pointer"
                  >
                    <div className="font-display font-bold text-xs text-sky-200">
                      ☀️ Purifier l’Éclat (Voie de l’Aube)
                    </div>
                    <div className="text-[11px] text-stone-300 mt-0.5">
                      +4% PV Max & +4% Armure définitifs + +25 Rubis
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChooseMoralAlignment(pendingMoralStageId, 'corruption')}
                    className="p-2.5 rounded-lg bg-red-950/80 hover:bg-red-900 border border-red-400/60 text-left cursor-pointer"
                  >
                    <div className="font-display font-bold text-xs text-red-200">
                      🌑 Dévorer l’Éclat (Voie de l’Abîme)
                    </div>
                    <div className="text-[11px] text-stone-300 mt-0.5">
                      +5% Force & +1.5% Critique définitifs + +20 Éclats d’Âme
                    </div>
                  </button>
                </div>
              </div>
            )}

            {/* Dropped Equipment Card */}
            {finished === 'victory' && lastLootDrop && (
              <div
                className={`mt-3 p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                  RARITY_META[lastLootDrop.rarity].bgClass
                } ${RARITY_META[lastLootDrop.rarity].borderClass}`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-xl">{SLOT_META[lastLootDrop.slot].icon}</span>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-amber-200/90 font-bold">
                      🎁 Butin Obtenu ({RARITY_META[lastLootDrop.rarity].label})
                    </div>
                    <div
                      className={`font-display font-bold text-xs sm:text-sm ${
                        RARITY_META[lastLootDrop.rarity].colorClass
                      }`}
                    >
                      {lastLootDrop.name}
                    </div>
                    <div className="text-[11px] text-stone-300 flex gap-2 mt-0.5">
                      {lastLootDrop.atk > 0 && <span>⚔️ +{lastLootDrop.atk}</span>}
                      {lastLootDrop.hp > 0 && <span>❤️ +{lastLootDrop.hp}</span>}
                      {lastLootDrop.def > 0 && <span>🛡️ +{lastLootDrop.def}</span>}
                      {lastLootDrop.crit > 0 && <span>💥 +{lastLootDrop.crit}%</span>}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] text-amber-200 font-semibold">Ajouté au Sac !</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Detailed Turn-by-Turn Combat Log */}
      <div className="obsidian-panel rounded-xl p-3">
        <div className="text-xs font-bold uppercase tracking-wider text-amber-300 mb-2">
          📜 Journal de Combat Détaillé
        </div>
        <div className="max-h-44 overflow-y-auto space-y-1 pr-1 text-xs">
          {logs.map((l) => (
            <div
              key={l.id}
              className={`px-2.5 py-1 rounded border ${
                l.tone === 'hero'
                  ? 'bg-amber-950/25 border-amber-800/30 text-amber-100'
                  : l.tone === 'merc'
                  ? 'bg-purple-950/25 border-purple-800/30 text-purple-200'
                  : l.tone === 'enemy'
                  ? 'bg-red-950/25 border-red-900/35 text-red-200'
                  : 'bg-stone-900/70 border-stone-700/40 text-amber-300 font-semibold'
              }`}
            >
              {l.text}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
