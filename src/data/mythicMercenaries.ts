import type { MythicMercenaryDef, MythicEquipmentDef } from '../types/game';

/**
 * S-GRAVARE — CATÉGORIE MYTHIQUE (Dossier technique v1.0)
 *
 * Cette catégorie est INDÉPENDANTE des trois races principales (Humain, Démon, Triad).
 * Elle possède son propre catalogue, ses propres fiches et ses propres compétences ultimes.
 *
 * RÈGLES APPLIQUÉES ICI (validées par le créateur de S-Gravare) :
 *  - Une seule compétence ultime par mercenaire mythique, au coût de 100 points d'énergie.
 *  - Les dégâts, taux de soin et valeurs numériques ne sont PAS inventés : ils restent
 *    "à définir" jusqu'à la refonte du combat et la phase d'équilibrage.
 *  - Les illustrations validées servent de références officielles (aucune image générée
 *    aléatoirement ne doit les remplacer).
 */
/**
 * VERROU DE LA CATÉGORIE MYTHIQUE
 * ---------------------------------
 * Décision du créateur de S-Gravare (en attente d'ajustements) :
 * les mercenaires mythiques restent VISIBLES en consultation mais
 * NON RECRUTABLES, NON DÉPLOYABLES et NON ÉQUIPABLES.
 *
 * Pour réactiver toute la catégorie plus tard : passer cette constante à `false`.
 * Aucune autre modification n'est nécessaire dans le code.
 */
export const MYTHIC_CATEGORY_LOCKED = true;

/** Message affiché aux joueurs tant que la catégorie est verrouillée. */
export const MYTHIC_LOCK_MESSAGE =
  'Catégorie en cours de révision par le créateur de S-Gravare. Consultation autorisée, recrutement et équipement temporairement verrouillés.';

export const MYTHIC_MERCENARIES: MythicMercenaryDef[] = [
  {
    id: 'myth_saint_gadrel',
    name: 'Saint Gadrel',
    title: 'Mercenaire Mythique',
    category: 'mythique',
    gender: 'feminin',
    raceLabel: 'Mythique',
    classLabel: 'Guerrière céleste',
    appearance: 'Angélique, grandes ailes dorées et orangées, armure rouge et or, bouclier bleu.',
    illustration: './assets/mythic/saint-gadrel-illustration.jpg',
    portrait: './assets/mythic/saint-gadrel-portrait.jpg',
    combatArt: './assets/mythic/saint-gadrel-combat.jpg',
    lore:
      'Une guerrière céleste guidée par la lumière divine. Saint Gadrel incarne la justice et la protection. Sa présence sur le champ de bataille inspire courage et espoir à ses alliés.',
    strengths: [
      'Attaque puissante sur plusieurs ennemis',
      'Grande résistance',
      'Idéale pour protéger l’équipe',
    ],
    ultimate: {
      name: 'Frappe de la Sainte',
      description: 'Attaque les 3 ennemis du premier rang.',
      energyCost: 100,
      targetLabel: 'Premier rang (3 ennemis)',
      power: null,
      powerNote: 'Dégâts à définir lors de la refonte du combat.',
    },
    statut: 'valide',
  },
  {
    id: 'myth_elessania',
    name: 'Elessania la Guérisseuse',
    title: 'Mercenaire Mythique',
    category: 'mythique',
    gender: 'feminin',
    raceLabel: 'Mythique',
    classLabel: 'Guérisseuse',
    appearance: 'Guérisseuse mystique, tenue claire et élégante avec ornements magiques.',
    illustration: './assets/mythic/elessania-illustration.jpg',
    portrait: './assets/mythic/elessania-portrait.jpg',
    combatArt: './assets/mythic/elessania-combat.jpg',
    lore:
      'Elessania, la guérisseuse céleste, apporte son soutien et sa lumière sur le champ de bataille. Sa présence est un espoir pour ses alliés.',
    strengths: [
      'Soin continu pour le héros et sa personne',
      'Grande endurance',
      'Soutien indispensable',
    ],
    ultimate: {
      name: 'Soin Continu',
      description: 'Soigne le héros et sa propre personne à chaque tour.',
      energyCost: 100,
      targetLabel: 'Héros + elle-même',
      power: null,
      powerNote: 'Taux de récupération des PV à étudier ultérieurement.',
    },
    statut: 'valide',
  },
  {
    id: 'myth_dragon_primordial',
    name: 'Dragon Primordial',
    title: 'Mercenaire Mythique',
    category: 'mythique',
    gender: null,
    raceLabel: 'Dragon',
    classLabel: 'Dragon ancien',
    appearance: 'Dragon rouge majestueux, écailles rouges et dorées, grandes ailes.',
    illustration: './assets/mythic/dragon-primordial-illustration.jpg',
    portrait: './assets/mythic/dragon-primordial-portrait.jpg',
    combatArt: './assets/mythic/dragon-primordial-combat.jpg',
    lore:
      'Le Dragon Primordial, une légende vivante. Son souffle enflamme tout sur son passage et sa puissance est inégalée.',
    strengths: [
      'Attaque de zone dévastatrice',
      'Grande puissance',
      'Résistance exceptionnelle',
    ],
    ultimate: {
      name: 'Souffle du Dragon',
      description: 'Attaque de zone.',
      energyCost: 100,
      targetLabel: 'Zone (tous les ennemis)',
      power: null,
      powerNote: 'Dégâts et portée à déterminer lors de l’équilibrage.',
    },
    statut: 'valide',
  },
  {
    id: 'myth_vharzul',
    name: 'Vharzûl',
    title: 'Mercenaire Mythique',
    category: 'mythique',
    gender: null,
    raceLabel: 'Dragon',
    classLabel: 'Dragon sombre',
    appearance: 'Dragon violet et noir, écailles d’obsidienne, ailes imposantes, énergie magique violette.',
    illustration: './assets/mythic/vharzul-illustration.jpg',
    portrait: './assets/mythic/vharzul-portrait.jpg',
    combatArt: './assets/mythic/vharzul-combat.jpg',
    lore:
      'Vharzûl, le dragon des tempêtes, incarne la puissance et la destruction. Sa présence répand une aura de terreur sur ses ennemis.',
    strengths: [
      'Attaque puissante en arrière',
      'Grande résistance',
      'Contrôle du champ de bataille',
    ],
    ultimate: {
      name: 'Tempête de Griffes',
      description: 'Cible les ennemis en arrière.',
      energyCost: 100,
      targetLabel: 'Rang arrière',
      power: null,
      powerNote: 'Dégâts et portée à déterminer lors de l’équilibrage.',
    },
    statut: 'valide',
  },
  {
    id: 'myth_monticore',
    name: 'Monticore',
    title: 'Mercenaire Mythique',
    category: 'mythique',
    gender: null,
    raceLabel: 'Mythique',
    classLabel: 'À définir',
    appearance: 'Apparence en attente d’étude.',
    illustration: null,
    portrait: null,
    combatArt: null,
    lore:
      'Fiche en préparation. L’apparence et la compétence ultime de Monticore seront ajoutées uniquement après validation du créateur de S-Gravare.',
    strengths: [],
    ultimate: {
      name: 'Compétence ultime en attente d’étude',
      description: 'À définir après validation.',
      energyCost: 100,
      targetLabel: 'À définir',
      power: null,
      powerNote: 'Aucune donnée inventée : emplacement réservé.',
    },
    statut: 'en_attente',
  },
];

/** Les quatre équipements propres à chaque mercenaire mythique. */
export const MYTHIC_EQUIPMENT_TEMPLATE: Array<{
  slot: MythicEquipmentDef['slot'];
  name: string;
  illustrationHint: string;
}> = [
  { slot: 'griffe', name: 'Griffe de l’ours', illustrationHint: 'Arme à griffes acérées' },
  { slot: 'dent', name: 'Dent de dinosaure', illustrationHint: 'Dent fossile massive' },
  { slot: 'aile', name: 'Aile de démon', illustrationHint: 'Aile membraneuse corrompue' },
  { slot: 'hache', name: 'Hache de guerre', illustrationHint: 'Hache lourde de bataille' },
];

/**
 * Catalogue d'équipements mythiques.
 * Règles validées : équipements individuels (liés à un mercenaire), évolution
 * individuelle, non transférables, prix prévu 200 diamants, statistiques fixes
 * définies séparément (non inventées ici).
 */
export const MYTHIC_EQUIPMENT_CATALOG: MythicEquipmentDef[] = MYTHIC_EQUIPMENT_TEMPLATE.map((item) => ({
  slot: item.slot,
  name: item.name,
  illustrationHint: item.illustrationHint,
  priceDiamonds: 200,
  boundToOwner: true,
  transferable: false,
  stats: null,
  statsNote: 'Statistiques fixes à définir séparément.',
}));

export const MYTHIC_RULES_SUMMARY = [
  'Une seule compétence ultime par mercenaire mythique, au coût de 100 points d’énergie.',
  'Les mercenaires n’ont qu’une compétence ultime ; le héros conserve ses 3 compétences normales + 1 ultime.',
  'Les 4 équipements (Griffe de l’ours, Dent de dinosaure, Aile de démon, Hache de guerre) appartiennent individuellement à chaque mercenaire et ne peuvent pas être transférés.',
  'Prix prévu en boutique : 200 diamants par équipement — boutique à réorganiser ultérieurement.',
  'Dégâts, soins et statistiques restent à définir : aucune valeur n’est inventée à cette étape.',
  'Le système de combat actuel n’est pas modifié dans cette phase.',
];
