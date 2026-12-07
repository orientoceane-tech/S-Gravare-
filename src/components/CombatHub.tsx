import React, { useMemo } from 'react';
import {
  ChevronRight,
  Flame,
  Layers,
  ScrollText,
  Skull,
  Swords,
} from 'lucide-react';
import { CAMPAIGN_CHAPTERS } from '../data/content';
import { GameSaveState, NavTab } from '../types/game';

/**
 * Page centrale des combats (LOT A1).
 *
 * Rôle unique : présenter les quatre activités et ouvrir la bonne destination.
 *
 * CE QUE CE COMPOSANT NE FAIT PAS — volontairement
 *  • aucun calcul de combat : pas d'appel à l'engine, pas de statistique
 *    recalculée, pas de récompense estimée autrement qu'en affichage ;
 *  • aucune écriture d'état : il lit `state` en lecture seule ;
 *  • aucune règle de déblocage nouvelle : tout ce qui s'affiche provient de
 *    `state`, donc d'une sauvegarde existante.
 *
 * Les valeurs affichées (étages terminés, étage de la Fosse, PV du boss)
 * sont des MIROIRS de la progression du joueur. Si elles disparaissaient,
 * le jeu fonctionnerait identiquement : c'est la garantie qu'aucune
 * économie n'a été déplacée ici.
 */
interface CombatHubProps {
  state: GameSaveState;
  onNavigate: (tab: NavTab) => void;
}

interface ActivityCard {
  tab: NavTab;
  icon: React.ComponentType<{ className?: string }>;
  eyebrow: string;
  title: string;
  description: string;
  statLabel: string;
  statValue: string;
  accent: 'amber' | 'red' | 'purple' | 'crimson';
  locked?: boolean;
  lockedReason?: string;
}

const ACCENTS: Record<
  ActivityCard['accent'],
  { panel: string; iconBox: string; iconColor: string; eyebrow: string }
> = {
  amber: {
    panel: 'border-amber-700/45',
    iconBox: 'from-amber-900 to-black border-amber-500/60',
    iconColor: 'text-amber-300',
    eyebrow: 'text-amber-400',
  },
  red: {
    panel: 'border-red-700/45',
    iconBox: 'from-red-950 to-black border-red-500/60',
    iconColor: 'text-red-300',
    eyebrow: 'text-red-400',
  },
  purple: {
    panel: 'border-purple-700/45',
    iconBox: 'from-purple-950 to-black border-purple-400/60',
    iconColor: 'text-purple-300',
    eyebrow: 'text-purple-300',
  },
  crimson: {
    panel: 'border-rose-800/45',
    iconBox: 'from-rose-950 to-black border-rose-500/60',
    iconColor: 'text-rose-300',
    eyebrow: 'text-rose-400',
  },
};

export const CombatHub: React.FC<CombatHubProps> = ({ state, onNavigate }) => {
  const { clearedStages, pitFloor, worldBossHp, worldBossMaxHp } = state;

  /**
   * Progression de campagne — lecture seule du catalogue officiel.
   * Aucun déblocage n'est inventé : on compte les étapes déjà terminées.
   */
  const campaignProgress = useMemo(() => {
    const total = CAMPAIGN_CHAPTERS.reduce(
      (sum, chapter) => sum + chapter.stages.length,
      0
    );
    const cleared = CAMPAIGN_CHAPTERS.reduce(
      (sum, chapter) =>
        sum + chapter.stages.filter((stage) => clearedStages.includes(stage.id)).length,
      0
    );
    const currentChapter =
      CAMPAIGN_CHAPTERS.find((chapter) =>
        chapter.stages.some((stage) => !clearedStages.includes(stage.id))
      ) ?? CAMPAIGN_CHAPTERS[CAMPAIGN_CHAPTERS.length - 1];

    return { total, cleared, currentChapter };
  }, [clearedStages]);

  const worldBossPct = Math.max(
    0,
    Math.min(100, Math.round((worldBossHp / Math.max(1, worldBossMaxHp)) * 100))
  );

  const activities: ActivityCard[] = [
    {
      tab: 'campaign',
      icon: ScrollText,
      eyebrow: 'Campagne / Histoire',
      title: currentChapterTitle(campaignProgress.currentChapter),
      description:
        'Avancez acte par acte à travers les Chroniques des Titans. Chaque étape terminée reste acquise.',
      statLabel: 'Étapes terminées',
      statValue: `${campaignProgress.cleared} / ${campaignProgress.total}`,
      accent: 'amber',
    },
    {
      tab: 'arena',
      icon: Swords,
      eyebrow: 'Arène',
      title: 'Duels & Challenges de royaume',
      description:
        'Affrontez les adversaires du royaume, ou la sauvegarde figée d’un autre joueur.',
      statLabel: 'Honneur',
      statValue: state.honor.toLocaleString('fr-FR'),
      accent: 'crimson',
    },
    {
      tab: 'pit',
      icon: Layers,
      eyebrow: 'Fosse sans fin',
      title: `Étage ${pitFloor}`,
      description:
        'Descendez sans limite sous S-Gravare. La difficulté augmente à chaque palier franchi.',
      statLabel: 'Étage atteint',
      statValue: `Étage ${pitFloor}`,
      accent: 'purple',
    },
    {
      tab: 'worldboss',
      icon: Skull,
      eyebrow: 'Boss mondial',
      title: 'Empereur Malakor',
      description:
        'Chaque assaut entame durablement la vie du Titan Mondial. Le butin suit vos dégâts.',
      statLabel: 'PV restants',
      statValue: `${worldBossPct}%`,
      accent: 'red',
    },
  ];

  return (
    <div className="space-y-3">
      {/* En-tête */}
      <div className="obsidian-panel rounded-xl p-4 bg-gradient-to-r from-red-950/50 via-[#17111a] to-amber-950/30">
        <div className="text-[11px] uppercase tracking-wider text-red-400 font-bold flex items-center gap-1.5">
          <Swords className="w-3.5 h-3.5" /> Salle des Combats
        </div>
        <h2 className="text-lg sm:text-xl font-extrabold text-amber-100 mt-0.5">
          Choisissez votre bataille
        </h2>
        <p className="text-xs text-stone-300 mt-0.5">
          Quatre terrains, une seule entrée. Votre progression est conservée
          quelle que soit la voie choisie.
        </p>
      </div>

      {/* Les quatre activités */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        {activities.map((activity) => {
          const Icon = activity.icon;
          const accent = ACCENTS[activity.accent];

          return (
            <button
              key={activity.tab}
              type="button"
              onClick={() => onNavigate(activity.tab)}
              className={`obsidian-panel rounded-xl p-3.5 text-left border ${accent.panel} hover:border-amber-500/70 transition-colors cursor-pointer flex flex-col gap-2.5 min-h-[44px]`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-11 h-11 rounded-xl bg-gradient-to-br ${accent.iconBox} border flex items-center justify-center shrink-0`}
                >
                  <Icon className={`w-5 h-5 ${accent.iconColor}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-[10px] uppercase tracking-wider font-bold ${accent.eyebrow}`}
                  >
                    {activity.eyebrow}
                  </div>
                  <h3 className="text-sm font-extrabold text-amber-100 leading-tight truncate">
                    {activity.title}
                  </h3>
                </div>
              </div>

              <p className="text-[11px] text-stone-300 leading-snug">
                {activity.description}
              </p>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-700/40">
                <div className="text-[11px] text-stone-400">
                  {activity.statLabel}{' '}
                  <strong className="text-amber-300">{activity.statValue}</strong>
                </div>
                <span className="text-[11px] font-bold text-amber-300 flex items-center gap-0.5 shrink-0">
                  Entrer <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Rappel : rien n'est perdu */}
      <div className="obsidian-card rounded-xl p-3 flex items-start gap-2">
        <Flame className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="text-[11px] text-stone-400 leading-snug">
          Les récompenses, l’expérience et les sauvegardes sont gérées par les
          systèmes existants. Cette page ne fait que vous y conduire.
        </p>
      </div>
    </div>
  );
};

/** Titre de l'acte en cours, avec repli sûr si le catalogue change. */
function currentChapterTitle(
  chapter: (typeof CAMPAIGN_CHAPTERS)[number] | undefined
): string {
  return chapter?.title ?? 'Chroniques des Titans';
}
