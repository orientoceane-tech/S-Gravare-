import React from 'react';
import { ARCHETYPES, HEROES, HeroDefinition } from '../data/heroes';
import { CLASSES, LINEAGES } from '../data/loreAndClasses';
import { ClassId, GenderId, LineageId } from '../types/game';
import { Lock, Shield, Sparkles, Swords, Flame, Target } from 'lucide-react';

interface HeroSelectionProps {
  selectedHeroId: string;
  selectedGender: GenderId;
  onSelectHero: (heroId: string) => void;
}

const ARCHETYPE_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  tank: Shield,
  mage: Flame,
  ranger: Target,
};

const ARCHETYPE_ACCENT: Record<string, string> = {
  tank: 'text-sky-300 border-sky-600/50',
  mage: 'text-purple-300 border-purple-600/50',
  ranger: 'text-red-300 border-red-600/50',
};

/**
 * Étape 2 de la création : choix parmi les NEUF héros.
 * Chaque héros est définitif — le joueur choisit un personnage, pas une classe.
 */
export const HeroSelection: React.FC<HeroSelectionProps> = ({
  selectedHeroId,
  selectedGender,
  onSelectHero,
}) => {
  const races: LineageId[] = ['humain', 'demon', 'triad'];

  return (
    <div className="obsidian-panel rounded-xl p-4">
      <h3 className="text-sm font-bold uppercase tracking-wider text-amber-300 mb-2.5 flex items-center justify-between">
        <span>2. Choisissez votre Héros</span>
        <span className="inline-flex items-center gap-1 text-[10px] font-normal text-red-300">
          <Lock className="w-3 h-3" /> Choix définitif
        </span>
      </h3>

      <div className="space-y-3">
        {races.map((race) => {
          const lineage = LINEAGES[race];
          const heroes = HEROES.filter((h) => h.race === race);

          return (
            <div key={race}>
              <div className="text-[10px] uppercase tracking-wider text-amber-400/80 font-bold mb-1.5">
                {lineage.name} — {lineage.epithet}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {heroes.map((hero) => (
                  <HeroCard
                    key={hero.id}
                    hero={hero}
                    gender={selectedGender}
                    active={selectedHeroId === hero.id}
                    onSelect={() => onSelectHero(hero.id)}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const HeroCard: React.FC<{
  hero: HeroDefinition;
  gender: GenderId;
  active: boolean;
  onSelect: () => void;
}> = ({ hero, gender, active, onSelect }) => {
  const lineage = LINEAGES[hero.race];
  const archetype = ARCHETYPES[hero.archetype];
  const Icon = ARCHETYPE_ICON[hero.archetype] || Swords;
  const portrait = lineage.portraits[gender] || lineage.portrait;

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={`rounded-lg p-2 text-left transition border cursor-pointer ${
        active
          ? 'bg-amber-950/55 border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.28)]'
          : 'bg-black/40 border-stone-700/60 hover:border-amber-600/50'
      }`}
    >
      <div className="flex items-center gap-2">
        <div className="w-11 h-11 rounded-md overflow-hidden bg-black shrink-0 border border-amber-800/40">
          <img
            src={portrait}
            alt={hero.name}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover object-top"
          />
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-amber-100 truncate">{hero.name}</div>
          <div
            className={`text-[10px] font-semibold inline-flex items-center gap-1 ${
              ARCHETYPE_ACCENT[hero.archetype]
            }`}
          >
            <Icon className="w-3 h-3" /> {archetype.name}
          </div>
        </div>
      </div>

      <div className="mt-1.5 flex gap-2 text-[9px] text-stone-400">
        <span>⚔️ {hero.baseStats.atk}</span>
        <span>❤️ {hero.baseStats.hp}</span>
        <span>🛡️ {hero.baseStats.def}</span>
        <span>💥 {hero.baseStats.crit}%</span>
      </div>
    </button>
  );
};

/** Aperçu détaillé du héros sélectionné (lore, stats, 4 compétences). */
export const HeroPreview: React.FC<{ hero: HeroDefinition }> = ({ hero }) => {
  const archetype = ARCHETYPES[hero.archetype];
  const legacy = CLASSES[hero.classId as ClassId];

  return (
    <div className="bg-black/45 rounded-lg p-3 border border-stone-800 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="text-xs font-bold text-amber-100">
          {hero.title}
        </span>
        <span className="text-[10px] uppercase tracking-wider text-amber-400/90">
          {archetype.name} • {legacy.weaponStyle}
        </span>
      </div>
      <p className="text-xs text-stone-300 leading-snug">{hero.lore}</p>

      <div className="pt-1">
        <div className="text-[11px] uppercase tracking-wider text-amber-400/90 font-semibold mb-1.5 flex items-center gap-1">
          <Sparkles className="w-3 h-3" /> 4 Compétences distinctives
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {hero.skills.map((sk) => (
            <div
              key={sk.id}
              className="flex items-start gap-2 p-2 rounded bg-[#140f18] border border-amber-900/30"
            >
              <span className="text-base leading-none mt-0.5">{sk.icon}</span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-amber-100 flex items-center gap-1">
                  {sk.name}
                  {sk.rageCost >= 100 && (
                    <span className="text-[8px] px-1 rounded bg-amber-800/70 text-amber-100">
                      ULTIME
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-stone-400 leading-snug">{sk.description}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
