import React, { useState } from 'react';
import { CLASSES, LINEAGES, WORLD_PROLOGUE } from '../data/loreAndClasses';
import { ClassId, LineageId } from '../types/game';
import { Dices, Flame, Shield, Sparkles, Swords } from 'lucide-react';

interface CharacterCreationProps {
  onComplete: (name: string, lineage: LineageId, classId: ClassId) => void;
}

const RANDOM_HERO_NAMES = [
  'Aethelgard',
  'Kaelen Noir-Fer',
  'Vespera d’Ombre',
  'Malkorath',
  'Sélène Sang-Rune',
  'Thorgar d’Ur',
  'Nyxarion',
  'Alaric le Brisé',
  'Ysolde Cendre',
  'Drakhar Valdr',
];

export const CharacterCreation: React.FC<CharacterCreationProps> = ({ onComplete }) => {
  const [heroName, setHeroName] = useState('Aethelgard');
  const [selectedLineage, setSelectedLineage] = useState<LineageId>('valdris');
  const [selectedClass, setSelectedClass] = useState<ClassId>('executeur');
  const [showLoreModal, setShowLoreModal] = useState(false);

  const lineage = LINEAGES[selectedLineage];
  const cls = CLASSES[selectedClass];

  const randomizeName = () => {
    const others = RANDOM_HERO_NAMES.filter((n) => n !== heroName);
    const pick = others[Math.floor(Math.random() * others.length)];
    setHeroName(pick);
  };

  return (
    <div className="min-h-screen py-4 px-3 sm:px-6 flex flex-col items-center justify-start max-w-4xl mx-auto">
      {/* Hero Banner */}
      <div className="w-full obsidian-panel rounded-xl overflow-hidden mb-4">
        <div className="relative h-44 sm:h-56 w-full overflow-hidden">
          <img
            src="./assets/sanctuary-banner.jpg"
            alt="Sanctuaire de Khar-Vael sous l'Éclipse"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0a10] via-[#0d0a10]/55 to-transparent" />
          <div className="absolute bottom-3 left-4 right-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-950/85 border border-amber-500/40 text-[11px] uppercase tracking-widest text-amber-300 mb-1">
                <Flame className="w-3 h-3 text-red-400" /> MMORPG Dark Heroic • S-Gravare
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-wide text-amber-100 drop-shadow">
                {WORLD_PROLOGUE.title}
              </h1>
              <p className="text-xs sm:text-sm text-amber-200/80">{WORLD_PROLOGUE.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => setShowLoreModal(!showLoreModal)}
              className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-black/70 hover:bg-black/90 border border-amber-500/40 text-xs text-amber-300 transition"
            >
              {showLoreModal ? 'Masquer la Chronique' : '📜 Lire l’Histoire'}
            </button>
          </div>
        </div>

        {showLoreModal && (
          <div className="p-4 bg-[#120d15] border-t border-amber-600/30 space-y-2 text-xs sm:text-sm text-stone-300 leading-relaxed">
            {WORLD_PROLOGUE.introParagraphs.map((p, idx) => (
              <p key={idx}>{p}</p>
            ))}
          </div>
        )}
      </div>

      {/* Main Creation Grid */}
      <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Portrait & Name */}
        <div className="lg:col-span-5 obsidian-panel rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div className="relative rounded-lg overflow-hidden border border-amber-500/40 aspect-[3/4] max-h-80 w-full mx-auto mb-3 bg-black">
              <img
                src={lineage.portrait}
                alt={lineage.name}
                className="w-full h-full object-cover object-top"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent" />
              <div className="absolute bottom-2.5 left-3 right-3">
                <span className="text-[11px] uppercase tracking-wider text-amber-400 font-semibold">
                  Lignée {lineage.name} • {cls.name}
                </span>
                <h2 className="text-lg font-bold text-white leading-tight">{lineage.epithet}</h2>
                <p className="text-[11px] text-stone-300 mt-0.5">{lineage.origin}</p>
              </div>
            </div>

            <p className="text-xs text-stone-300/90 italic leading-relaxed mb-3 bg-black/35 p-2.5 rounded-lg border border-amber-900/30">
              « {lineage.lore} »
            </p>

            <div className="p-2.5 rounded-lg bg-amber-950/25 border border-amber-600/30 mb-4">
              <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Don de Lignée : {lineage.passiveName}
              </div>
              <div className="text-[11px] text-stone-300 mt-0.5">{lineage.passiveDesc}</div>
            </div>
          </div>

          {/* Hero Name Input */}
          <div className="space-y-2">
            <label className="block text-xs uppercase tracking-wider text-amber-200/80 font-semibold">
              Nom de votre Porteur d’Éclat
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={20}
                value={heroName}
                onChange={(e) => setHeroName(e.target.value)}
                placeholder="Ex: Aethelgard"
                className="flex-1 bg-[#0b080d] border border-amber-600/40 rounded-lg px-3 py-2 text-sm text-amber-100 focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={randomizeName}
                title="Générer un nom"
                className="px-3 py-2 rounded-lg obsidian-card text-amber-300 hover:text-amber-100 flex items-center gap-1 text-xs"
              >
                <Dices className="w-4 h-4" /> Nom
              </button>
            </div>
          </div>
        </div>

        {/* Right: Lineage & Class Selection */}
        <div className="lg:col-span-7 space-y-4">
          {/* Step 1: 3 Invented Lineages */}
          <div className="obsidian-panel rounded-xl p-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-amber-300 mb-2.5 flex items-center gap-2">
              <span>1. Choisissez votre Lignée (3 Peuples de S-Gravare)</span>
            </h3>
            <div className="grid grid-cols-3 gap-2.5">
              {(Object.keys(LINEAGES) as LineageId[]).map((id) => {
                const l = LINEAGES[id];
                const active = selectedLineage === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedLineage(id)}
                    className={`rounded-lg p-2 text-left transition border ${
                      active
                        ? 'bg-amber-950/50 border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.25)]'
                        : 'bg-black/40 border-stone-700/60 hover:border-amber-600/50'
                    }`}
                  >
                    <div className="h-20 w-full rounded overflow-hidden mb-1.5 bg-black">
                      <img
                        src={l.portrait}
                        alt={l.name}
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                    <div className="font-display font-bold text-xs sm:text-sm text-amber-100">
                      {l.name}
                    </div>
                    <div className="text-[10px] text-amber-300/80 truncate">{l.epithet}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: 3 Classes */}
          <div className="obsidian-panel rounded-xl p-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-amber-300 mb-2.5">
              2. Choisissez votre Voie de Guerre
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-3">
              {(Object.keys(CLASSES) as ClassId[]).map((id) => {
                const c = CLASSES[id];
                const active = selectedClass === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedClass(id)}
                    className={`rounded-lg p-3 text-left transition border ${
                      active
                        ? 'bg-red-950/50 border-amber-400 shadow-[0_0_15px_rgba(220,38,38,0.25)]'
                        : 'bg-black/40 border-stone-700/60 hover:border-amber-600/50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-display font-bold text-xs text-amber-100">
                      {id === 'executeur' && <Swords className="w-4 h-4 text-red-400 shrink-0" />}
                      {id === 'rempart' && <Shield className="w-4 h-4 text-amber-400 shrink-0" />}
                      {id === 'oracle' && <Flame className="w-4 h-4 text-purple-400 shrink-0" />}
                      <span>{c.name}</span>
                    </div>
                    <div className="text-[11px] text-stone-400 mt-1">{c.role}</div>
                  </button>
                );
              })}
            </div>

            <div className="bg-black/45 rounded-lg p-3 border border-stone-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-xs font-semibold text-amber-200">{cls.weaponStyle}</span>
                <div className="flex gap-3 text-[11px] text-stone-300">
                  <span>⚔️ Force {cls.baseStats.atk}</span>
                  <span>❤️ PV {cls.baseStats.hp}</span>
                  <span>🛡️ Armure {cls.baseStats.def}</span>
                  <span>💥 Crit {cls.baseStats.crit}%</span>
                </div>
              </div>
              <p className="text-xs text-stone-300">{cls.lore}</p>

              {/* Preview Class Skills */}
              <div className="pt-1">
                <div className="text-[11px] uppercase tracking-wider text-amber-400/90 font-semibold mb-1.5">
                  Compétences de Combat au Tour par Tour :
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {cls.skills.map((sk) => (
                    <div
                      key={sk.id}
                      className="flex items-start gap-2 p-2 rounded bg-[#140f18] border border-amber-900/30"
                    >
                      <span className="text-base leading-none mt-0.5">{sk.icon}</span>
                      <div>
                        <div className="text-xs font-semibold text-amber-100">{sk.name}</div>
                        <div className="text-[10px] text-stone-400 leading-snug">
                          {sk.description}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Launch Button */}
          <button
            type="button"
            onClick={() => onComplete(heroName || 'Aethelgard', selectedLineage, selectedClass)}
            className="w-full py-3.5 px-6 rounded-xl crimson-btn font-display font-extrabold text-base sm:text-lg tracking-wider text-amber-100 uppercase flex items-center justify-center gap-2 cursor-pointer"
          >
            <Swords className="w-5 h-5 text-amber-300" />
            Entrer dans le Sanctuaire de Khar-Vael
          </button>
        </div>
      </div>
    </div>
  );
};
