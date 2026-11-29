import React, { useState } from 'react';
import { CLASSES, LINEAGES, WORLD_PROLOGUE, getHeroPortrait } from '../data/loreAndClasses';
import { ClassId, GenderId, LineageId } from '../types/game';
import { ArrowLeft, Dices, Flame, Shield, Sparkles, Swords, User } from 'lucide-react';

interface CharacterCreationProps {
  onComplete: (name: string, lineage: LineageId, classId: ClassId, gender: GenderId) => void;
  onBackToTitle?: () => void;
}

const HERO_NAMES_BY_GENDER: Record<GenderId, string[]> = {
  homme: [
    'Aethelgard',
    'Kaelen Noir-Fer',
    'Malkorath',
    'Thorgar d’Ur',
    'Drakhar Triad',
    'Alaric le Brisé',
    'Vaelor Sang-Feu',
  ],
  femme: [
    'Sélène Sang-Rune',
    'Vespera d’Ombre',
    'Ysolde Cendre',
    'Nyxaria d’Obsidienne',
    'Kaelia Lame-Dragon',
    'Séraphine Valdr',
    'Lyris du Brasier',
  ],
};

export const CharacterCreation: React.FC<CharacterCreationProps> = ({
  onComplete,
  onBackToTitle,
}) => {
  const [selectedGender, setSelectedGender] = useState<GenderId>('homme');
  const [heroName, setHeroName] = useState('Aethelgard');
  const [selectedLineage, setSelectedLineage] = useState<LineageId>('humain');
  const [selectedClass, setSelectedClass] = useState<ClassId>('executeur');

  const lineage = LINEAGES[selectedLineage];
  const cls = CLASSES[selectedClass];
  const activePortrait = getHeroPortrait(selectedLineage, selectedGender);

  const handleSelectGender = (gender: GenderId) => {
    setSelectedGender(gender);
    // Update default suggestion if current name is in the opposite gender's preset list
    const otherGender: GenderId = gender === 'homme' ? 'femme' : 'homme';
    if (HERO_NAMES_BY_GENDER[otherGender].includes(heroName)) {
      setHeroName(HERO_NAMES_BY_GENDER[gender][0]);
    }
  };

  const randomizeName = () => {
    const pool = HERO_NAMES_BY_GENDER[selectedGender];
    const others = pool.filter((n) => n !== heroName);
    const pick = others[Math.floor(Math.random() * others.length)];
    setHeroName(pick);
  };

  return (
    <div className="min-h-screen py-4 px-3 sm:px-6 flex flex-col items-center justify-start max-w-5xl mx-auto">
      {/* Top Header Banner */}
      <div className="w-full obsidian-panel rounded-xl overflow-hidden mb-4">
        <div className="relative h-36 sm:h-44 w-full overflow-hidden">
          <img
            src="./assets/title-portal-bg.jpg"
            alt="Portail de S-Gravare"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0a10] via-[#0d0a10]/60 to-black/30" />

          {onBackToTitle && (
            <button
              type="button"
              onClick={onBackToTitle}
              className="absolute top-3 left-3 px-3 py-1.5 rounded-lg bg-black/75 hover:bg-black/95 border border-amber-500/45 text-xs font-semibold text-amber-200 flex items-center gap-1.5 transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Accueil
            </button>
          )}

          <div className="absolute bottom-3 left-4 right-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-950/85 border border-amber-500/40 text-[11px] uppercase tracking-widest text-amber-300 mb-1">
                <Flame className="w-3 h-3 text-red-400" /> Création de Personnage • {WORLD_PROLOGUE.title}
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-wide text-amber-100 drop-shadow">
                Forgez votre Légende de S-Gravare
              </h1>
            </div>
          </div>
        </div>
      </div>

      {/* Main Creation Grid */}
      <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Live Portrait, Gender Toggle & Name */}
        <div className="lg:col-span-5 obsidian-panel rounded-xl p-4 flex flex-col justify-between">
          <div>
            {/* Gender Selector right above Portrait */}
            <div className="mb-3">
              <div className="text-[11px] uppercase tracking-wider text-amber-300 font-bold mb-1.5 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" /> Genre du Personnage
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['homme', 'femme'] as GenderId[]).map((g) => {
                  const active = selectedGender === g;
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => handleSelectGender(g)}
                      className={`py-2 px-3 rounded-lg font-display font-bold text-xs uppercase tracking-wider border transition cursor-pointer ${
                        active
                          ? 'bg-amber-900/60 border-amber-400 text-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                          : 'bg-black/45 border-stone-700/70 text-stone-300 hover:border-amber-600/50'
                      }`}
                    >
                      {g === 'homme' ? '♂ Homme' : '♀ Femme'}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Portrait Preview */}
            <div className="relative rounded-xl overflow-hidden border-2 border-amber-500/45 aspect-[3/4] max-h-80 w-full mx-auto mb-3 bg-black shadow-lg">
              <img
                src={activePortrait}
                alt={`${lineage.name} ${selectedGender}`}
                className="w-full h-full object-cover object-top transition-all duration-300"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent" />
              <div className="absolute bottom-2.5 left-3 right-3">
                <span className="text-[11px] uppercase tracking-wider text-amber-400 font-semibold">
                  {lineage.name} ({selectedGender === 'homme' ? 'Homme' : 'Femme'}) • {cls.name}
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
                <Sparkles className="w-3.5 h-3.5" /> Don Racial ({lineage.name}) : {lineage.passiveName}
              </div>
              <div className="text-[11px] text-stone-300 mt-0.5">{lineage.passiveDesc}</div>
            </div>
          </div>

          {/* Hero Name Input */}
          <div className="space-y-2">
            <label className="block text-xs uppercase tracking-wider text-amber-200/80 font-semibold">
              Nom de votre Héros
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
                className="px-3 py-2 rounded-lg obsidian-card text-amber-300 hover:text-amber-100 flex items-center gap-1 text-xs cursor-pointer"
              >
                <Dices className="w-4 h-4" /> Nom
              </button>
            </div>
          </div>
        </div>

        {/* Right: 3 Races (Humain, Démon, Triad) & 3 Classes */}
        <div className="lg:col-span-7 space-y-4">
          {/* Step 1: 3 Races */}
          <div className="obsidian-panel rounded-xl p-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-amber-300 mb-2.5 flex items-center justify-between">
              <span>1. Choisissez votre Race</span>
              <span className="text-[11px] font-normal text-stone-400">
                Humain • Démon • Triad
              </span>
            </h3>
            <div className="grid grid-cols-3 gap-2.5">
              {(Object.keys(LINEAGES) as LineageId[]).map((id) => {
                const l = LINEAGES[id];
                const active = selectedLineage === id;
                const thumb = getHeroPortrait(id, selectedGender);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedLineage(id)}
                    className={`rounded-xl p-2 text-left transition border cursor-pointer ${
                      active
                        ? 'bg-amber-950/55 border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.28)]'
                        : 'bg-black/40 border-stone-700/60 hover:border-amber-600/50'
                    }`}
                  >
                    <div className="h-24 sm:h-28 w-full rounded-lg overflow-hidden mb-1.5 bg-black">
                      <img
                        src={thumb}
                        alt={l.name}
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                    <div className="font-display font-bold text-xs sm:text-sm text-amber-100">
                      {l.name}
                    </div>
                    <div className="text-[10px] text-amber-300/85 truncate">{l.epithet}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: 3 Classes */}
          <div className="obsidian-panel rounded-xl p-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-amber-300 mb-2.5">
              2. Choisissez votre Classe de Combat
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
                    className={`rounded-lg p-3 text-left transition border cursor-pointer ${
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
            onClick={() =>
              onComplete(
                heroName || (selectedGender === 'femme' ? 'Sélène' : 'Aethelgard'),
                selectedLineage,
                selectedClass,
                selectedGender
              )
            }
            className="w-full py-3.5 px-6 rounded-xl crimson-btn font-display font-extrabold text-base sm:text-lg tracking-wider text-amber-100 uppercase flex items-center justify-center gap-2 cursor-pointer"
          >
            <Swords className="w-5 h-5 text-amber-300" />
            Entrer dans le Royaume de S-Gravare
          </button>
        </div>
      </div>
    </div>
  );
};
