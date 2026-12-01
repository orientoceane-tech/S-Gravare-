import { ClassId, ClassSkill, GenderId, LineageId } from '../types/game';

/**
 * LES NEUF HÉROS DE S-GRAVARE
 *
 * 3 races (Humain, Démon, Triad) × 3 archétypes (Tank, Mage, Ranger).
 * Chaque héros possède 4 compétences distinctives :
 *   2 attaques, 1 utilitaire, 1 ultime (100 % Fureur).
 *
 * L'archétype s'appuie sur les trois profils techniques déjà gérés par le
 * moteur de combat — le système de combat n'est donc pas modifié :
 *   Tank   -> 'rempart'  (PV et armure élevés)
 *   Mage   -> 'oracle'   (dégâts magiques, soin, affaiblissement)
 *   Ranger -> 'executeur' (critique, hémorragie, exécution)
 */

export type ArchetypeId = 'tank' | 'mage' | 'ranger';

export interface HeroArchetype {
  id: ArchetypeId;
  name: string;
  classId: ClassId;
  tagline: string;
  baseStats: { atk: number; hp: number; def: number; crit: number };
}

export const ARCHETYPES: Record<ArchetypeId, HeroArchetype> = {
  tank: {
    id: 'tank',
    name: 'Tank',
    classId: 'rempart',
    tagline: 'Bastion vivant — encaisse et protège l’escouade',
    baseStats: { atk: 36, hp: 440, def: 34, crit: 8 },
  },
  mage: {
    id: 'mage',
    name: 'Mage',
    classId: 'oracle',
    tagline: 'Foudroie à distance et scelle les blessures',
    baseStats: { atk: 44, hp: 320, def: 18, crit: 14 },
  },
  ranger: {
    id: 'ranger',
    name: 'Ranger',
    classId: 'executeur',
    tagline: 'Frappe vite et fort — bourreau des Titans',
    baseStats: { atk: 46, hp: 340, def: 22, crit: 12 },
  },
};

export interface HeroDefinition {
  id: string;
  race: LineageId;
  archetype: ArchetypeId;
  classId: ClassId;
  name: string;
  title: string;
  lore: string;
  baseStats: { atk: number; hp: number; def: number; crit: number };
  skills: ClassSkill[];
}

/* ------------------------------------------------------------------ */
/* COMPÉTENCES — 36 techniques originales, 4 par héros                 */
/* ------------------------------------------------------------------ */

/** HUMAIN — Tank : Valdris, le Serment de Fer */
const HUMAIN_TANK_SKILLS: ClassSkill[] = [
  {
    id: 'valdris_bouclier',
    name: 'Bouclier de Khar-Vael',
    description: 'Frappe à 110% Force et génère +25 Fureur.',
    icon: '🛡️',
    multiplier: 1.1,
    rageCost: 0,
    rageGain: 25,
    cooldown: 0,
  },
  {
    id: 'valdris_riposte',
    name: 'Riposte du Rempart',
    description: '130% Force, restaure 16% PV et érige une égide d’armure (2 tours).',
    icon: '⚔️',
    multiplier: 1.3,
    rageCost: 20,
    rageGain: 15,
    cooldown: 2,
    healPercent: 0.16,
    effect: { type: 'shield', value: 0.35, duration: 2 },
  },
  {
    id: 'valdris_pavois',
    name: 'Mur de Pavois Runiques',
    description: '150% Force et Étourdit la cible principale pendant 1 tour.',
    icon: '🧱',
    multiplier: 1.5,
    rageCost: 35,
    rageGain: 10,
    cooldown: 3,
    effect: { type: 'stun', value: 1, duration: 1 },
  },
  {
    id: 'valdris_ult',
    name: 'Serment de Khar-Vael',
    description: 'ULTIME : écrase tous les ennemis (210% Force) et rend 24% des PV max.',
    icon: '👑',
    multiplier: 2.1,
    rageCost: 100,
    rageGain: 0,
    cooldown: 4,
    isAoE: true,
    healPercent: 0.24,
  },
];

/** HUMAIN — Mage : Sélène d’Aurefroide */
const HUMAIN_MAGE_SKILLS: ClassSkill[] = [
  {
    id: 'selene_trait',
    name: 'Trait d’Aurefroide',
    description: 'Projectile de givre à 112% Force qui génère +25 Fureur.',
    icon: '❄️',
    multiplier: 1.12,
    rageCost: 0,
    rageGain: 25,
    cooldown: 0,
  },
  {
    id: 'selene_voile',
    name: 'Voile de Lumière',
    description: '130% Force, rend 20% PV et affaiblit la cible (2 tours).',
    icon: '✨',
    multiplier: 1.3,
    rageCost: 20,
    rageGain: 15,
    cooldown: 2,
    healPercent: 0.2,
    effect: { type: 'weaken', value: 0.25, duration: 2 },
  },
  {
    id: 'selene_prisme',
    name: 'Prisme Éclaté',
    description: '160% Force sur la cible principale et draine 12% de sa vitalité.',
    icon: '🔮',
    multiplier: 1.6,
    rageCost: 35,
    rageGain: 10,
    cooldown: 3,
    effect: { type: 'lifesteal', value: 0.12, duration: 1 },
  },
  {
    id: 'selene_ult',
    name: 'Jugement des Cimes',
    description: 'ULTIME : déluge de lumière (235% Force sur tous) et soigne 30% PV max.',
    icon: '🌅',
    multiplier: 2.35,
    rageCost: 100,
    rageGain: 0,
    cooldown: 4,
    isAoE: true,
    healPercent: 0.3,
  },
];

/** HUMAIN — Ranger : Garrick Vif-Arc */
const HUMAIN_RANGER_SKILLS: ClassSkill[] = [
  {
    id: 'garrick_tir',
    name: 'Tir de Sang-Froid',
    description: 'Tir précis à 115% Force qui génère +25 Fureur.',
    icon: '🏹',
    multiplier: 1.15,
    rageCost: 0,
    rageGain: 25,
    cooldown: 0,
  },
  {
    id: 'garrick_entaille',
    name: 'Entaille Traçante',
    description: '125% Force et provoque une hémorragie profonde (3 tours).',
    icon: '🩸',
    multiplier: 1.25,
    rageCost: 20,
    rageGain: 15,
    cooldown: 2,
    effect: { type: 'bleed', value: 0.14, duration: 3 },
  },
  {
    id: 'garrick_oeil',
    name: 'Œil du Faucon',
    description: '145% Force, chance critique accrue sur la frappe.',
    icon: '🦅',
    multiplier: 1.45,
    rageCost: 35,
    rageGain: 10,
    cooldown: 3,
    effect: { type: 'rage_boost', value: 0.2, duration: 2 },
  },
  {
    id: 'garrick_ult',
    name: 'Salve du Dernier Jour',
    description: 'ULTIME : pluie de flèches (225% Force sur tous les ennemis).',
    icon: '🌠',
    multiplier: 2.25,
    rageCost: 100,
    rageGain: 0,
    cooldown: 4,
    isAoE: true,
  },
];

/** DÉMON — Tank : Korrakh l’Écorché */
const DEMON_TANK_SKILLS: ClassSkill[] = [
  {
    id: 'korrakh_corne',
    name: 'Coup de Corne',
    description: 'Charge frontale à 110% Force qui génère +25 Fureur.',
    icon: '🐗',
    multiplier: 1.1,
    rageCost: 0,
    rageGain: 25,
    cooldown: 0,
  },
  {
    id: 'korrakh_peau',
    name: 'Peau de Magma',
    description: '135% Force, rend 18% PV et durcit l’armure (2 tours).',
    icon: '🔥',
    multiplier: 1.35,
    rageCost: 20,
    rageGain: 15,
    cooldown: 2,
    healPercent: 0.18,
    effect: { type: 'shield', value: 0.4, duration: 2 },
  },
  {
    id: 'korrakh_fracas',
    name: 'Fracas Abyssal',
    description: '155% Force et Étourdit la cible sous le choc (1 tour).',
    icon: '💥',
    multiplier: 1.55,
    rageCost: 35,
    rageGain: 10,
    cooldown: 3,
    effect: { type: 'stun', value: 1, duration: 1 },
  },
  {
    id: 'korrakh_ult',
    name: 'Éruption du Gouffre',
    description: 'ULTIME : déchire tous les ennemis (215% Force) et se régénère de 25% PV.',
    icon: '🌋',
    multiplier: 2.15,
    rageCost: 100,
    rageGain: 0,
    cooldown: 4,
    isAoE: true,
    healPercent: 0.25,
  },
];

/** DÉMON — Mage : Vharzeth, Voix du Brasier */
const DEMON_MAGE_SKILLS: ClassSkill[] = [
  {
    id: 'vharzeth_braise',
    name: 'Braise Noire',
    description: 'Brasier guidé à 114% Force qui génère +25 Fureur.',
    icon: '🕯️',
    multiplier: 1.14,
    rageCost: 0,
    rageGain: 25,
    cooldown: 0,
  },
  {
    id: 'vharzeth_pacte',
    name: 'Pacte de Cendre',
    description: '128% Force, draine 15% de vitalité et renforce la Fureur.',
    icon: '🔺',
    multiplier: 1.28,
    rageCost: 20,
    rageGain: 20,
    cooldown: 2,
    effect: { type: 'lifesteal', value: 0.15, duration: 1 },
  },
  {
    id: 'vharzeth_malediction',
    name: 'Malédiction du Gouffre',
    description: '158% Force et affaiblit la cible de 30% (2 tours).',
    icon: '☠️',
    multiplier: 1.58,
    rageCost: 35,
    rageGain: 10,
    cooldown: 3,
    effect: { type: 'weaken', value: 0.3, duration: 2 },
  },
  {
    id: 'vharzeth_ult',
    name: 'Apocalypse Écarlate',
    description: 'ULTIME : embrase le champ de bataille (240% Force sur tous).',
    icon: '☄️',
    multiplier: 2.4,
    rageCost: 100,
    rageGain: 0,
    cooldown: 4,
    isAoE: true,
  },
];

/** DÉMON — Ranger : Skarn le Sanguinaire */
const DEMON_RANGER_SKILLS: ClassSkill[] = [
  {
    id: 'skarn_lame',
    name: 'Lame Jumelle',
    description: 'Double entaille à 116% Force qui génère +25 Fureur.',
    icon: '🗡️',
    multiplier: 1.16,
    rageCost: 0,
    rageGain: 25,
    cooldown: 0,
  },
  {
    id: 'skarn_hemorragie',
    name: 'Saignée Rituelle',
    description: '126% Force et hémorragie durable (3 tours).',
    icon: '🩸',
    multiplier: 1.26,
    rageCost: 20,
    rageGain: 15,
    cooldown: 2,
    effect: { type: 'bleed', value: 0.16, duration: 3 },
  },
  {
    id: 'skarn_execution',
    name: 'Sentence Écarlate',
    description: '165% Force sur une cible affaiblie, dégâts accrus.',
    icon: '⚡',
    multiplier: 1.65,
    rageCost: 35,
    rageGain: 10,
    cooldown: 3,
    effect: { type: 'bleed', value: 0.1, duration: 2 },
  },
  {
    id: 'skarn_ult',
    name: 'Pluie de Lames Écarlates',
    description: 'ULTIME : lacère tous les ennemis (230% Force).',
    icon: '🌪️',
    multiplier: 2.3,
    rageCost: 100,
    rageGain: 0,
    cooldown: 4,
    isAoE: true,
  },
];

/** TRIAD — Tank : Draakh l’Écaillé */
const TRIAD_TANK_SKILLS: ClassSkill[] = [
  {
    id: 'draakh_ecaille',
    name: 'Frappe Écaillée',
    description: 'Coup de queue à 111% Force qui génère +25 Fureur.',
    icon: '🐉',
    multiplier: 1.11,
    rageCost: 0,
    rageGain: 25,
    cooldown: 0,
  },
  {
    id: 'draakh_carapace',
    name: 'Carapace d’Obsidienne',
    description: '132% Force, rend 17% PV et durcit les écailles (2 tours).',
    icon: '🪨',
    multiplier: 1.32,
    rageCost: 20,
    rageGain: 15,
    cooldown: 2,
    healPercent: 0.17,
    effect: { type: 'shield', value: 0.38, duration: 2 },
  },
  {
    id: 'draakh_souffle',
    name: 'Souffle Pétrifiant',
    description: '152% Force et Étourdit la cible (1 tour).',
    icon: '🌫️',
    multiplier: 1.52,
    rageCost: 35,
    rageGain: 10,
    cooldown: 3,
    effect: { type: 'stun', value: 1, duration: 1 },
  },
  {
    id: 'draakh_ult',
    name: 'Colère des Trois Flammes',
    description: 'ULTIME : embrase tous les ennemis (212% Force) et rend 22% PV.',
    icon: '🔱',
    multiplier: 2.12,
    rageCost: 100,
    rageGain: 0,
    cooldown: 4,
    isAoE: true,
    healPercent: 0.22,
  },
];

/** TRIAD — Mage : Morven, Voix de l’Éclipse */
const TRIAD_MAGE_SKILLS: ClassSkill[] = [
  {
    id: 'morven_eclat',
    name: 'Éclat d’Obsidienne',
    description: 'Éclat téléguidé à 113% Force qui génère +25 Fureur.',
    icon: '💠',
    multiplier: 1.13,
    rageCost: 0,
    rageGain: 25,
    cooldown: 0,
  },
  {
    id: 'morven_brume',
    name: 'Brume Draconique',
    description: '129% Force, rend 19% PV et affaiblit la cible (2 tours).',
    icon: '🌫️',
    multiplier: 1.29,
    rageCost: 20,
    rageGain: 15,
    cooldown: 2,
    healPercent: 0.19,
    effect: { type: 'weaken', value: 0.25, duration: 2 },
  },
  {
    id: 'morven_sceau',
    name: 'Sceau du Sang-Dragon',
    description: '162% Force et draine 14% de la vitalité de la cible.',
    icon: '🩶',
    multiplier: 1.62,
    rageCost: 35,
    rageGain: 10,
    cooldown: 3,
    effect: { type: 'lifesteal', value: 0.14, duration: 1 },
  },
  {
    id: 'morven_ult',
    name: 'Éclipse Draconique',
    description: 'ULTIME : voile le ciel et foudroie tout (238% Force) en soignant 26% PV.',
    icon: '🌑',
    multiplier: 2.38,
    rageCost: 100,
    rageGain: 0,
    cooldown: 4,
    isAoE: true,
    healPercent: 0.26,
  },
];

/** TRIAD — Ranger : Nyx Ardent-Perçant */
const TRIAD_RANGER_SKILLS: ClassSkill[] = [
  {
    id: 'nyx_pique',
    name: 'Pique Écarlate',
    description: 'Estoc rapide à 117% Force qui génère +25 Fureur.',
    icon: '🔺',
    multiplier: 1.17,
    rageCost: 0,
    rageGain: 25,
    cooldown: 0,
  },
  {
    id: 'nyx_venin',
    name: 'Venin de Flamme',
    description: '124% Force et hémorragie ardente (3 tours).',
    icon: '🐍',
    multiplier: 1.24,
    rageCost: 20,
    rageGain: 15,
    cooldown: 2,
    effect: { type: 'bleed', value: 0.13, duration: 3 },
  },
  {
    id: 'nyx_frappe',
    name: 'Frappe du Serpent',
    description: '150% Force et montée de Fureur accélérée (2 tours).',
    icon: '🌀',
    multiplier: 1.5,
    rageCost: 35,
    rageGain: 10,
    cooldown: 3,
    effect: { type: 'rage_boost', value: 0.25, duration: 2 },
  },
  {
    id: 'nyx_ult',
    name: 'Danse des Trois Lames',
    description: 'ULTIME : tourbillon d’éclats (228% Force sur tous les ennemis).',
    icon: '🌪️',
    multiplier: 2.28,
    rageCost: 100,
    rageGain: 0,
    cooldown: 4,
    isAoE: true,
  },
];

/* ------------------------------------------------------------------ */
/* LES NEUF HÉROS                                                      */
/* ------------------------------------------------------------------ */

export const HEROES: HeroDefinition[] = [
  // HUMAINS
  {
    id: 'humain_tank',
    race: 'humain',
    archetype: 'tank',
    classId: 'rempart',
    name: 'Valdris',
    title: 'Serment de Fer de Khar-Vael',
    lore: "Dernier gardien du pavois royal, Valdris tient la ligne quand les colosses avancent. Aucune brèche ne s'ouvre derrière lui.",
    baseStats: { atk: 36, hp: 460, def: 36, crit: 8 },
    skills: HUMAIN_TANK_SKILLS,
  },
  {
    id: 'humain_mage',
    race: 'humain',
    archetype: 'mage',
    classId: 'oracle',
    name: 'Sélène d’Aurefroide',
    title: 'Voix de Lumière Froide',
    lore: "Élève prodige des tours d'Aurefroide, elle canalise la lumière d'hiver pour aveugler les Titans et refermer les blessures de ses alliés.",
    baseStats: { atk: 44, hp: 320, def: 18, crit: 14 },
    skills: HUMAIN_MAGE_SKILLS,
  },
  {
    id: 'humain_ranger',
    race: 'humain',
    archetype: 'ranger',
    classId: 'executeur',
    name: 'Garrick Vif-Arc',
    title: 'L’Œil qui ne Tremble pas',
    lore: "Traqueur des chemins de ronde, Garrick abat les éclaireurs avant même qu'ils ne sonnent le cor. Chaque flèche coûte un Titan.",
    baseStats: { atk: 46, hp: 340, def: 22, crit: 12 },
    skills: HUMAIN_RANGER_SKILLS,
  },
  // DÉMONS
  {
    id: 'demon_tank',
    race: 'demon',
    archetype: 'tank',
    classId: 'rempart',
    name: 'Korrakh l’Écorché',
    title: 'Mur de Magma du Gouffre',
    lore: "Son épiderme a fondu mille fois dans les failles d'Ur-Korrakh. Il encaisse la fureur des Titans comme on respire la cendre.",
    baseStats: { atk: 38, hp: 450, def: 33, crit: 9 },
    skills: DEMON_TANK_SKILLS,
  },
  {
    id: 'demon_mage',
    race: 'demon',
    archetype: 'mage',
    classId: 'oracle',
    name: 'Vharzeth, Voix du Brasier',
    title: 'Héraut des Braises Noires',
    lore: "Il parle aux flammes qui ne s'éteignent jamais. Ses pactes de cendre dévorent la vitalité des colosses pour nourrir son armée.",
    baseStats: { atk: 46, hp: 310, def: 16, crit: 15 },
    skills: DEMON_MAGE_SKILLS,
  },
  {
    id: 'demon_ranger',
    race: 'demon',
    archetype: 'ranger',
    classId: 'executeur',
    name: 'Skarn le Sanguinaire',
    title: 'Bourreau du Brasier Abyssal',
    lore: "Deux lames, aucune hésitation. Skarn ne laisse jamais une cible respirer assez longtemps pour appeler à l'aide.",
    baseStats: { atk: 48, hp: 330, def: 20, crit: 14 },
    skills: DEMON_RANGER_SKILLS,
  },
  // TRIADS
  {
    id: 'triad_tank',
    race: 'triad',
    archetype: 'tank',
    classId: 'rempart',
    name: 'Draakh l’Écaillé',
    title: 'Rempart du Sanctuaire Draconique',
    lore: "Sa carapace d'obsidienne a arrêté les marteaux de siège des Sept Rois. Draakh ne recule pas : il devient le mur.",
    baseStats: { atk: 37, hp: 455, def: 35, crit: 9 },
    skills: TRIAD_TANK_SKILLS,
  },
  {
    id: 'triad_mage',
    race: 'triad',
    archetype: 'mage',
    classId: 'oracle',
    name: 'Morven, Voix de l’Éclipse',
    title: 'Sang-Dragon des Trois Flammes',
    lore: "Née sous l'Éclipse, elle lit l'avenir dans les écailles des Dragons Primordiaux et referme le ciel sur ses ennemis.",
    baseStats: { atk: 45, hp: 315, def: 17, crit: 15 },
    skills: TRIAD_MAGE_SKILLS,
  },
  {
    id: 'triad_ranger',
    race: 'triad',
    archetype: 'ranger',
    classId: 'executeur',
    name: 'Nyx Ardent-Perçant',
    title: 'Danseuse des Trois Lames',
    lore: "Chasseuse du sanctuaire, Nyx frappe en spirale et disparaît dans la brume avant que le premier coup ne retombe.",
    baseStats: { atk: 47, hp: 335, def: 21, crit: 13 },
    skills: TRIAD_RANGER_SKILLS,
  },
];

/* ------------------------------------------------------------------ */
/* ACCÈS                                                               */
/* ------------------------------------------------------------------ */

export const DEFAULT_HERO_ID = 'demon_ranger';

export function getHeroById(heroId?: string | null): HeroDefinition {
  return HEROES.find((h) => h.id === heroId) || HEROES.find((h) => h.id === DEFAULT_HERO_ID) || HEROES[0];
}

/** Retrouve le héros à partir des anciens champs (race + classe). */
export function resolveHeroFromLegacy(
  lineage?: string | null,
  classId?: string | null
): HeroDefinition {
  const race: LineageId =
    lineage === 'humain' || lineage === 'demon' || lineage === 'triad' ? lineage : 'demon';
  const archetype: ArchetypeId =
    classId === 'rempart' ? 'tank' : classId === 'oracle' ? 'mage' : 'ranger';
  return (
    HEROES.find((h) => h.race === race && h.archetype === archetype) ||
    getHeroById(DEFAULT_HERO_ID)
  );
}

/** Les héros d'une race donnée (pour l'écran de création). */
export function getHeroesByRace(race: LineageId): HeroDefinition[] {
  return HEROES.filter((h) => h.race === race);
}

/** Portrait du héros : illustration de sa race, selon le genre choisi. */
export function getHeroPortraitFor(
  hero: HeroDefinition,
  gender: GenderId,
  lineages: Record<LineageId, { portraits: Record<GenderId, string>; portrait: string }>
): string {
  const lineage = lineages[hero.race];
  if (!lineage) return '';
  return lineage.portraits[gender] || lineage.portrait;
}
