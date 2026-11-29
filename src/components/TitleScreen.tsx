import React, { useState } from 'react';
import {
  CLASSES,
  LINEAGES,
  WORLD_PROLOGUE,
  getArenaRank,
  getHeroPortrait,
  normalizeGenderId,
  normalizeLineageId,
} from '../data/loreAndClasses';
import { ComputedStats, GameSaveState, LineageId } from '../types/game';
import {
  BookOpen,
  Cloud,
  Crown,
  Flame,
  Play,
  QrCode,
  RotateCcw,
  Sparkles,
  Swords,
  Volume2,
  VolumeX,
} from 'lucide-react';

interface TitleScreenProps {
  state: GameSaveState;
  stats: ComputedStats;
  onContinueGame: () => void;
  onStartNewCharacter: () => void;
  onOpenCloudModal: () => void;
  onOpenShareModal: () => void;
  onToggleSound: () => void;
}

const EMBER_SEEDS = [
  { left: '8%', size: 4, duration: '6.5s', delay: '0s' },
  { left: '16%', size: 6, duration: '8.2s', delay: '1.4s' },
  { left: '24%', size: 3, duration: '5.8s', delay: '2.6s' },
  { left: '33%', size: 5, duration: '7.4s', delay: '0.7s' },
  { left: '42%', size: 4, duration: '6.9s', delay: '3.1s' },
  { left: '51%', size: 6, duration: '8.8s', delay: '1.9s' },
  { left: '61%', size: 3, duration: '6.1s', delay: '0.4s' },
  { left: '70%', size: 5, duration: '7.7s', delay: '2.2s' },
  { left: '79%', size: 4, duration: '6.4s', delay: '3.8s' },
  { left: '88%', size: 6, duration: '8.1s', delay: '1.1s' },
  { left: '94%', size: 4, duration: '7.0s', delay: '2.9s' },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  state,
  stats,
  onContinueGame,
  onStartNewCharacter,
  onOpenCloudModal,
  onOpenShareModal,
  onToggleSound,
}) => {
  const [showChronicles, setShowChronicles] = useState(false);
  const [confirmNewHero, setConfirmNewHero] = useState(false);

  const hasSavedHero = Boolean(state.created && state.heroName);
  const lineage = LINEAGES[normalizeLineageId(state.lineage)];
  const gender = normalizeGenderId(state.gender);
  const cls = CLASSES[state.classId] || CLASSES.executeur;
  const rank = getArenaRank(state.honor);
  const heroPortrait = getHeroPortrait(state.lineage, state.gender);

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden flex flex-col justify-between bg-[#07050a]">
      {/* Full-Screen Cinematic Backdrop */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <img
          src="./assets/title-portal-bg.jpg"
          alt="Portail de la Couronne d'Obsidienne"
          className="w-full h-full object-cover object-center scale-105 opacity-75"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#07050a]/80 via-[#0b0810]/55 to-[#07050a]/95" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_26%,rgba(245,158,11,0.18),transparent_58%)]" />

        {/* Rising Embers */}
        <div className="absolute inset-x-0 bottom-0 h-80 overflow-hidden">
          {EMBER_SEEDS.map((e, idx) => (
            <span
              key={idx}
              className="ember-particle"
              style={{
                left: e.left,
                bottom: '-12px',
                width: `${e.size}px`,
                height: `${e.size}px`,
                animationDuration: e.duration,
                animationDelay: e.delay,
              }}
            />
          ))}
        </div>
      </div>

      {/* Top Bar */}
      <header className="relative z-10 w-full max-w-5xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5 flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/70 border border-amber-500/40 backdrop-blur-md">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-[11px] sm:text-xs font-semibold text-amber-100 tracking-wide">
            Royaume S-Gravare #1
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenShareModal}
            className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-black/75 hover:bg-amber-950/60 border border-amber-500/45 text-xs font-semibold text-amber-200 flex items-center gap-1.5 transition cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5 text-amber-400" />
            <span>Partager</span>
          </button>

          <button
            type="button"
            onClick={onOpenCloudModal}
            className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-black/75 hover:bg-amber-950/60 border border-amber-500/45 text-xs font-semibold text-amber-200 flex items-center gap-1.5 transition cursor-pointer"
          >
            <Cloud className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden sm:inline">Code Cloud</span>
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            title={state.soundEnabled ? 'Couper le son' : 'Activer le son'}
            className="p-1.5 sm:p-2 rounded-lg bg-black/75 hover:bg-amber-950/60 border border-amber-500/45 text-amber-300 transition cursor-pointer"
          >
            {state.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-stone-400" />}
          </button>
        </div>
      </header>

      {/* Center Grand Portal */}
      <main className="relative z-10 w-full max-w-3xl mx-auto px-3 sm:px-6 py-6 flex flex-col items-center text-center">
        {/* Royal Crest */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-red-950/80 border border-amber-400/50 text-[11px] uppercase tracking-[0.2em] text-amber-300 shadow-lg mb-3">
          <Crown className="w-3.5 h-3.5 text-amber-400" /> RPG Dark Heroic Fantasy
        </div>

        <h1 className="font-display text-3xl sm:text-5xl md:text-6xl font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-amber-600 drop-shadow-[0_6px_24px_rgba(0,0,0,0.95)] leading-tight">
          {WORLD_PROLOGUE.title}
        </h1>
        <p className="mt-1.5 text-xs sm:text-base font-medium text-amber-100/90 tracking-wide drop-shadow">
          {WORLD_PROLOGUE.subtitle}
        </p>

        {/* Three Races Pill Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px] text-amber-200/90">
          <span className="px-2.5 py-0.5 rounded-full bg-black/65 border border-amber-600/35">
            🛡️ Humain
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-black/65 border border-red-500/40">
            🔥 Démon
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-black/65 border border-amber-400/45">
            🐉 Triad (Sang-Dragon)
          </span>
        </div>

        {/* Portal Card */}
        <div className="w-full max-w-xl mt-6 obsidian-panel rounded-2xl p-4 sm:p-6 border border-amber-500/45 backdrop-blur-md shadow-[0_16px_50px_rgba(0,0,0,0.85)]">
          {hasSavedHero ? (
            <div className="space-y-4">
              <div className="text-[11px] uppercase tracking-widest text-amber-400 font-bold flex items-center justify-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Héros Prêt au Combat
              </div>

              {/* Saved Hero Preview */}
              <div className="flex items-center gap-3.5 p-3 rounded-xl bg-black/65 border border-amber-500/35 text-left">
                <div className="w-16 h-20 sm:w-20 sm:h-24 rounded-lg overflow-hidden border-2 border-amber-400/70 shrink-0 bg-black">
                  <img
                    src={heroPortrait}
                    alt={state.heroName}
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-display font-extrabold text-base sm:text-lg text-amber-100 truncate">
                      {state.heroName}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[11px] font-bold text-amber-300">
                      Niv. {state.level}
                    </span>
                  </div>
                  <div className="text-xs text-amber-200/90 mt-0.5">
                    {lineage.name} ({gender === 'femme' ? 'Femme' : 'Homme'}) • {cls.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px] text-stone-300">
                    <span className="text-amber-300 font-bold">⚔️ Puissance {stats.power}</span>
                    <span>
                      {rank.badge} {rank.title}
                    </span>
                    <span>🪙 {state.silver.toLocaleString('fr-FR')}</span>
                  </div>
                </div>
              </div>

              {/* Primary Continue CTA */}
              <button
                type="button"
                onClick={onContinueGame}
                className="w-full py-3.5 px-6 rounded-xl gold-btn font-display font-extrabold text-base sm:text-lg tracking-wider text-amber-50 uppercase flex items-center justify-center gap-2.5 shadow-xl cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                Continuer la Légende
              </button>

              {/* New Hero Confirmation or Secondary Row */}
              {!confirmNewHero ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setConfirmNewHero(true)}
                    className="py-2.5 px-3 rounded-xl obsidian-card text-xs font-semibold text-amber-200 hover:text-amber-100 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                    Nouvelle Légende
                  </button>
                  <button
                    type="button"
                    onClick={onOpenCloudModal}
                    className="py-2.5 px-3 rounded-xl obsidian-card text-xs font-semibold text-sky-200 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Cloud className="w-3.5 h-3.5 text-sky-400" />
                    Code Héros / Cloud
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowChronicles(!showChronicles)}
                    className="py-2.5 px-3 rounded-xl obsidian-card text-xs font-semibold text-stone-200 hover:text-amber-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                    {showChronicles ? 'Masquer Lore' : 'Chroniques'}
                  </button>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/50 text-left space-y-2">
                  <div className="text-xs font-bold text-red-200">
                    Créer un nouveau personnage ?
                  </div>
                  <p className="text-[11px] text-stone-300">
                    Astuce : tu peux aussi changer librement de Race, Genre ou Nom dans l’onglet{' '}
                    <strong className="text-amber-300">Héros</strong> sans perdre ta progression !
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmNewHero(false);
                        onStartNewCharacter();
                      }}
                      className="flex-1 py-2 px-3 rounded-lg crimson-btn text-xs font-bold text-amber-100 cursor-pointer"
                    >
                      Créer un Nouveau Héros
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmNewHero(false)}
                      className="py-2 px-3 rounded-lg bg-black/60 border border-stone-600 text-xs text-stone-200 cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs sm:text-sm text-stone-200 leading-relaxed">
                Incarnez un <strong className="text-amber-300">Humain</strong>, un{' '}
                <strong className="text-red-300">Démon</strong> ou un{' '}
                <strong className="text-amber-300">Triad Sang-Dragon</strong>, forgez vos reliques maudites et renversez les Rois-Titans de S-Gravare.
              </p>

              <button
                type="button"
                onClick={onStartNewCharacter}
                className="w-full py-4 px-6 rounded-xl crimson-btn font-display font-extrabold text-base sm:text-lg tracking-wider text-amber-100 uppercase flex items-center justify-center gap-2.5 shadow-xl cursor-pointer"
              >
                <Swords className="w-5 h-5 text-amber-300" />
                Forger mon Héros & Jouer
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={onOpenCloudModal}
                  className="py-2.5 px-3 rounded-xl obsidian-card text-xs font-semibold text-sky-200 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Cloud className="w-3.5 h-3.5 text-sky-400" />
                  Importer un Code Héros
                </button>
                <button
                  type="button"
                  onClick={() => setShowChronicles(!showChronicles)}
                  className="py-2.5 px-3 rounded-xl obsidian-card text-xs font-semibold text-amber-200 hover:text-amber-100 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                  {showChronicles ? 'Masquer l’Histoire' : 'Chroniques & 3 Races'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Expandable Chronicles & 3 Races Showcase */}
        {showChronicles && (
          <div className="w-full max-w-3xl mt-4 obsidian-panel rounded-2xl p-4 sm:p-5 text-left space-y-4 border border-amber-500/40">
            <div className="flex items-center gap-2 text-amber-300 font-display font-bold text-sm uppercase tracking-wider">
              <Flame className="w-4 h-4 text-red-400" /> La Nuit du Soleil Noir
            </div>
            <div className="space-y-2 text-xs sm:text-sm text-stone-300 leading-relaxed">
              {WORLD_PROLOGUE.introParagraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              {(['humain', 'demon', 'triad'] as LineageId[]).map((id) => {
                const l = LINEAGES[id];
                return (
                  <div
                    key={id}
                    className="rounded-xl overflow-hidden bg-black/60 border border-amber-600/30 flex flex-col"
                  >
                    <div className="h-32 w-full overflow-hidden bg-black relative">
                      <img
                        src={l.portraits.homme}
                        alt={l.name}
                        className="w-full h-full object-cover object-top"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-transparent" />
                      <div className="absolute bottom-2 left-2.5">
                        <div className="font-display font-bold text-sm text-amber-100">{l.name}</div>
                        <div className="text-[10px] text-amber-300">{l.epithet}</div>
                      </div>
                    </div>
                    <div className="p-2.5 text-[11px] text-stone-300 space-y-1">
                      <div className="font-semibold text-amber-300">{l.passiveName}</div>
                      <p className="text-[10px] text-stone-400 leading-snug">{l.passiveDesc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full py-3 px-4 text-center text-[11px] text-stone-400/90">
        Couronne d’Obsidienne • Chroniques de S-Gravare — Lien rapide :{' '}
        <button
          type="button"
          onClick={onOpenShareModal}
          className="text-amber-300 hover:underline font-semibold cursor-pointer"
        >
          s-gravare.vercel.app
        </button>
      </footer>
    </div>
  );
};
