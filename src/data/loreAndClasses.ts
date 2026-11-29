import { ClassId, ClassInfo, LineageId, LineageInfo } from '../types/game';

export const WORLD_PROLOGUE = {
  title: "COURONNE D'OBSIDIENNE",
  subtitle: 'Chroniques de S-Gravare — Guerre des Titans Maudits',
  introParagraphs: [
    "Durant mille ans, les Sept Rois-Titans veillèrent sur le continent de S-Gravare, liés par le serment sacré de la Couronne d'Obsidienne.",
    "Mais lors de la Nuit du Soleil Noir, l'Archonte Malakor brisa la Couronne en cinq éclats sanglants. Leur corruption transforma les anciens Titans en colosses dévoreurs d'âmes et plongea les royaumes dans le fer et la cendre.",
    "Seule la cité-forteresse de Khar-Vael résiste encore au bord du Gouffre. Porteur d'un Éclat Sombre, forgez vos reliques, scellez un pacte avec les Mercenaires Déchus, bâtissez votre Bastion et renversez les Titans Maudits !"
  ],
};

export const LINEAGES: Record<LineageId, LineageInfo> = {
  valdris: {
    id: 'valdris',
    name: 'Valdris',
    epithet: 'Seigneurs du Sang-de-Fer',
    origin: 'Hauts-Bastions du Nord Calciné',
    lore: "Descendants des maisons chevaleresques de Valdr, ils gravent leurs serments de vengeance au fer rouge directement sur leurs cuirasses noires. Même brisés, les Valdris ne plient jamais le genou devant un Titan.",
    portrait: './assets/hero-valdris.jpg',
    bonuses: {
      atkPct: 8,
      hpPct: 14,
      defPct: 16,
      critPct: 4,
    },
    passiveName: 'Serment Indomptable',
    passiveDesc: '+16% Armure, +14% Vitalité, +8% Force. Forgés pour tenir face aux colosses.',
  },
  korrakhi: {
    id: 'korrakhi',
    name: 'Korrakhi',
    epithet: 'Fils du Brasier Noir',
    origin: 'Fosses Volcaniques d’Ur-Korrakh',
    lore: "Nés dans les cratères de lave où gisent les chaînes brisées des premiers géants, les Korrakhi portent dans leurs veines un magma ardent. Chaque blessure attise leur fureur meurtrière.",
    portrait: './assets/hero-korrakhi.jpg',
    bonuses: {
      atkPct: 18,
      hpPct: 10,
      defPct: 6,
      critPct: 8,
    },
    passiveName: 'Sang de Magma',
    passiveDesc: '+18% Force, +8% Critique, +10% Vitalité. Dégâts explosifs en duel et raid.',
  },
  morven: {
    id: 'morven',
    name: 'Morvën',
    epithet: 'Revenants d’Obsidienne',
    origin: 'Nécropole Royale de Vael-Mor',
    lore: "Aristocrates assassinés durant l'Éclipse et ramenés d'outre-tombe par la résonance des éclats maudits. Ils manient la lame et l'essence spectrale avec une grâce glaciale et mortelle.",
    portrait: './assets/hero-morven.jpg',
    bonuses: {
      atkPct: 14,
      hpPct: 8,
      defPct: 8,
      critPct: 12,
    },
    passiveName: 'Moisson Spectrale',
    passiveDesc: '+14% Force, +12% Critique. Précision létale et maîtrise des âmes déchues.',
  },
};

export const CLASSES: Record<ClassId, ClassInfo> = {
  executeur: {
    id: 'executeur',
    name: 'Exécuteur d’Obsidienne',
    role: 'Assaut Sanglant & Rupture',
    weaponStyle: 'Espadon Maudit & Chaînes de Guerre',
    lore: "Maître des exécutions brutales inspiré des champions d'arène. Il lacère l'armure des Titans, inflige des hémorragies profondes et libère un coup fatal dévastateur.",
    baseStats: {
      atk: 46,
      hp: 340,
      def: 22,
      crit: 12,
    },
    skills: [
      {
        id: 'exec_slash',
        name: 'Entaille d’Obsidienne',
        description: 'Frappe lourde à 115% Force qui génère +25 Fureur.',
        icon: '⚔️',
        multiplier: 1.15,
        rageCost: 0,
        rageGain: 25,
        cooldown: 0,
      },
      {
        id: 'exec_bleed',
        name: 'Lame Écorcheuse',
        description: 'Inflige 145% Force et fait saigner la cible pendant 2 tours.',
        icon: '🩸',
        multiplier: 1.45,
        rageCost: 20,
        rageGain: 15,
        cooldown: 2,
        effect: { type: 'bleed', value: 0.35, duration: 2 },
      },
      {
        id: 'exec_shatter',
        name: 'Brise-Titan',
        description: '165% Force et réduit la Défense ennemie de 30% (2 tours).',
        icon: '💥',
        multiplier: 1.65,
        rageCost: 30,
        rageGain: 10,
        cooldown: 3,
        effect: { type: 'weaken', value: 0.3, duration: 2 },
      },
      {
        id: 'exec_ult',
        name: 'Jugement du Sans-Couronne',
        description: 'ULTIME : Déchaîne 250% Force sur tous les ennemis et draine 15% des PV max.',
        icon: '👑',
        multiplier: 2.5,
        rageCost: 60,
        rageGain: 0,
        cooldown: 4,
        isAoE: true,
        healPercent: 0.15,
      },
    ],
  },
  rempart: {
    id: 'rempart',
    name: 'Rempart des Titans',
    role: 'Bastion Vivant & Contre-Choc',
    weaponStyle: 'Marteau de Siège & Grand Pavois Runique',
    lore: "Forteresse humaine capable d'encaisser la colère des colosses. Ses frappes sismiques étourdissent les boss tandis que son égide protège toute l'escouade.",
    baseStats: {
      atk: 36,
      hp: 440,
      def: 34,
      crit: 8,
    },
    skills: [
      {
        id: 'guard_strike',
        name: 'Heurt de Basalte',
        description: 'Coup de marteau à 110% Force qui génère +25 Fureur.',
        icon: '🔨',
        multiplier: 1.1,
        rageCost: 0,
        rageGain: 25,
        cooldown: 0,
      },
      {
        id: 'guard_aegis',
        name: 'Égide du Serment',
        description: '125% Force, restaure 18% PV et érige un Bouclier d’Armure (2 tours).',
        icon: '🛡️',
        multiplier: 1.25,
        rageCost: 20,
        rageGain: 15,
        cooldown: 2,
        healPercent: 0.18,
        effect: { type: 'shield', value: 0.35, duration: 2 },
      },
      {
        id: 'guard_stun',
        name: 'Onde Sismique',
        description: '155% Force et Étourdit la cible principale pendant 1 tour.',
        icon: '⚡',
        multiplier: 1.55,
        rageCost: 35,
        rageGain: 10,
        cooldown: 3,
        effect: { type: 'stun', value: 1, duration: 1 },
      },
      {
        id: 'guard_ult',
        name: 'Courroux de Khar-Vael',
        description: 'ULTIME : Écrase tous les ennemis (215% Force) et soigne 25% PV max.',
        icon: '🌋',
        multiplier: 2.15,
        rageCost: 60,
        rageGain: 0,
        cooldown: 4,
        isAoE: true,
        healPercent: 0.25,
      },
    ],
  },
  oracle: {
    id: 'oracle',
    name: 'Oracle des Cendres',
    role: 'Magie Abyssale & Faucheuse d’Âmes',
    weaponStyle: 'Faux Spectrale & Lanterne d’Obsidienne',
    lore: "Érudit interdit ayant dompté le feu noir de l'Éclipse. Il consume l'essence vitale des Titans maudits pour régénérer ses alliés et embraser le champ de bataille.",
    baseStats: {
      atk: 49,
      hp: 315,
      def: 19,
      crit: 15,
    },
    skills: [
      {
        id: 'ora_bolt',
        name: 'Trait d’Éclipse',
        description: 'Projectile d’ombre à 120% Force qui génère +25 Fureur.',
        icon: '🔮',
        multiplier: 1.2,
        rageCost: 0,
        rageGain: 25,
        cooldown: 0,
      },
      {
        id: 'ora_drain',
        name: 'Moisson d’Essence',
        description: 'Inflige 150% Force et convertit l’âme ennemie en soin (20% PV max).',
        icon: '👻',
        multiplier: 1.5,
        rageCost: 20,
        rageGain: 15,
        cooldown: 2,
        healPercent: 0.2,
      },
      {
        id: 'ora_curse',
        name: 'Chaînes du Néant',
        description: 'Frappe tous les ennemis (140% Force) et affaiblit leur armure.',
        icon: '⛓️',
        multiplier: 1.4,
        rageCost: 30,
        rageGain: 10,
        cooldown: 3,
        isAoE: true,
        effect: { type: 'weaken', value: 0.25, duration: 2 },
      },
      {
        id: 'ora_ult',
        name: 'Cataclysme du Soleil Noir',
        description: 'ULTIME : Pluie d’obsidienne à 265% Force sur tous les ennemis + Brûlure.',
        icon: '🌑',
        multiplier: 2.65,
        rageCost: 60,
        rageGain: 0,
        cooldown: 4,
        isAoE: true,
        effect: { type: 'bleed', value: 0.4, duration: 2 },
      },
    ],
  },
};

export const MENTOR_NPCS = {
  vespera: {
    name: 'Dame Vespera',
    title: 'Chroniqueuse Aveugle de Khar-Vael',
    portrait: './assets/hero-morven.jpg',
  },
  torvald: {
    name: 'Torvald l’Écorché',
    title: 'Maître de la Forge Maudite',
    portrait: './assets/hero-korrakhi.jpg',
  },
  nyxia: {
    name: 'Nyxia des Lanternes',
    title: 'Scelleuse des Âmes Mercenaires',
    portrait: './assets/merc-lyra.jpg',
  },
  vorgath: {
    name: 'Haut-Seigneur Vorgath',
    title: 'Maître de l’Arène Sanglante',
    portrait: './assets/hero-valdris.jpg',
  },
};

export const ARENA_RANKS = [
  { minHonor: 0, title: 'Recrue des Cendres', badge: '🪨', bonusAtkPct: 0 },
  { minHonor: 150, title: 'Fer-Juré du Gouffre', badge: '⚔️', bonusAtkPct: 3 },
  { minHonor: 400, title: 'Gladiateur Écarlate', badge: '🩸', bonusAtkPct: 6 },
  { minHonor: 800, title: 'Pourfendeur de Géants', badge: '🔥', bonusAtkPct: 10 },
  { minHonor: 1400, title: 'Archonte de Guerre', badge: '🦅', bonusAtkPct: 15 },
  { minHonor: 2200, title: 'Souverain d’Obsidienne', badge: '👑', bonusAtkPct: 22 },
];

export function getArenaRank(honor: number) {
  let current = ARENA_RANKS[0];
  for (const r of ARENA_RANKS) {
    if (honor >= r.minHonor) current = r;
  }
  return current;
}
