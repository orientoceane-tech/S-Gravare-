import React, { useState } from 'react';
import { PRESET_CLANS } from '../data/content';
import { CRYSTALS, crystalTierFromKey } from '../data/crystals';
import { GameSaveState } from '../types/game';
import { getClanBonusPct } from '../engine/statsAndCombat';
import { Award, CalendarClock, CheckCircle2, Gift, MessageSquare, Send, Shield, Users } from 'lucide-react';

interface ClanTavernViewProps {
  state: GameSaveState;
  onClaimQuest: (questId: string) => void;
  onDonateClan: () => void;
  onSwitchClan: (name: string, tag: string) => void;
  onSendChat: (text: string, channel: 'Monde' | 'Clan') => void;
  onResetSave: () => void;
}

export const ClanTavernView: React.FC<ClanTavernViewProps> = ({
  state,
  onClaimQuest,
  onDonateClan,
  onSwitchClan,
  onSendChat,
  onResetSave,
}) => {
  const [subTab, setSubTab] = useState<'quests' | 'clan' | 'chat'>('quests');
  const [chatText, setChatText] = useState('');
  const [chatChannel, setChatChannel] = useState<'Monde' | 'Clan'>('Monde');
  const [customClanName, setCustomClanName] = useState('');
  const [customClanTag, setCustomClanTag] = useState('');

  const readyCount = state.quests.filter(
    (q) => q.current >= q.target && !q.claimed
  ).length;

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    onSendChat(chatText.trim(), chatChannel);
    setChatText('');
  };

  return (
    <div className="space-y-3">
      {/* Sub-navigation */}
      <div className="obsidian-panel rounded-xl p-2.5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab('quests')}
          className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'quests'
              ? 'gold-btn text-amber-50'
              : 'bg-black/45 text-stone-300 border border-stone-800'
          }`}
        >
          <Award className="w-4 h-4" /> Quêtes & Trophées
          {readyCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-red-600 text-white text-[10px]">
              {readyCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('clan')}
          className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'clan'
              ? 'gold-btn text-amber-50'
              : 'bg-black/45 text-stone-300 border border-stone-800'
          }`}
        >
          <Users className="w-4 h-4" /> Clan [{state.clanTag}]
        </button>

        <button
          type="button"
          onClick={() => setSubTab('chat')}
          className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === 'chat'
              ? 'crimson-btn text-amber-100'
              : 'bg-black/45 text-stone-300 border border-stone-800'
          }`}
        >
          <MessageSquare className="w-4 h-4" /> Taverne & Chat
        </button>
      </div>

      {/* TAB 1: QUESTS */}
      {subTab === 'quests' && (
        <div className="obsidian-panel rounded-xl p-4 space-y-2.5">
          <h2 className="text-base sm:text-lg font-extrabold text-amber-100 mb-1">
            Décrets Royaux de Khar-Vael
          </h2>
          <p className="text-[11px] text-stone-400 mb-2 leading-snug">
            Les quêtes sont la source des <strong className="text-amber-200">cristaux d’Éveil</strong>.
            Les quêtes journalières se réinitialisent chaque jour.
          </p>
          {state.quests.map((q) => {
            const done = q.current >= q.target;
            const pct = Math.min(100, Math.round((q.current / q.target) * 100));

            return (
              <div
                key={q.id}
                className={`obsidian-card rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  done && !q.claimed ? 'border-amber-400' : ''
                }`}
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-display font-bold text-sm text-amber-100">
                      {q.title}
                    </span>
                    <span className="text-xs text-amber-300 font-semibold">
                      ({Math.min(q.current, q.target)}/{q.target})
                    </span>
                    {q.daily && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-950/80 border border-sky-500/50 text-sky-300 font-bold uppercase tracking-wider flex items-center gap-0.5">
                        <CalendarClock className="w-2.5 h-2.5" /> Journalière
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-400 mt-0.5">{q.description}</p>
                  <div className="w-full max-w-xs h-1.5 bg-black rounded-full overflow-hidden mt-1.5">
                    <div
                      className="h-full bg-gradient-to-r from-amber-600 to-yellow-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex gap-3 mt-1.5 text-[11px] font-semibold">
                    <span className="text-stone-200">🪙 +{q.rewardSilver}</span>
                    <span className="text-red-400">♦️ +{q.rewardRubies} Rubis</span>
                    <span className="text-purple-300">🔮 +{q.rewardShards} Éclats</span>
                    {Object.entries(q.rewardCrystals || {}).map(([key, amount]) => {
                      const def = CRYSTALS[crystalTierFromKey(key)];
                      return (
                        <span key={key} className={`${def.colorClass}`}>
                          {def.icon} +{amount} {def.name}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {q.claimed ? (
                  <span className="text-xs text-emerald-400 font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" /> Réclamé
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={!done}
                    onClick={() => onClaimQuest(q.id)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 ${
                      done
                        ? 'gold-btn text-amber-50 cursor-pointer'
                        : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                    }`}
                  >
                    <Gift className="w-4 h-4" /> Réclamer
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: WAR CLAN */}
      {subTab === 'clan' && (
        <div className="space-y-3">
          <div className="obsidian-panel rounded-xl p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-amber-700/25">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-amber-400 font-bold">
                  Clan de Guerre Actif • Niveau {state.clanLevel}
                </div>
                <h2 className="text-lg font-extrabold text-amber-100">
                  [{state.clanTag}] {state.clanName}
                </h2>
                <p className="text-xs text-stone-300 mt-0.5">
                  Bénédiction de Bannière :{' '}
                  <strong className="text-emerald-300">
                    +{getClanBonusPct(state)}% Force, PV & Armure
                  </strong>{' '}
                  • Contribution : {state.clanContribution} pts
                </p>
              </div>

              <button
                type="button"
                disabled={state.silver < 300}
                onClick={onDonateClan}
                className={`px-4 py-2 rounded-xl text-xs font-bold ${
                  state.silver >= 300
                    ? 'gold-btn text-amber-50 cursor-pointer'
                    : 'bg-stone-900 border border-stone-800 text-stone-500 cursor-not-allowed'
                }`}
              >
                🔥 Offrande au Clan (🪙 300)
              </button>
            </div>

            {/* Join another preset clan or found custom clan */}
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 mt-3 mb-2">
              Rejoindre un Grand Ordre ou Fonder votre Clan :
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
              {PRESET_CLANS.map((c) => (
                <div
                  key={c.tag}
                  className="obsidian-card rounded-lg p-2.5 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="font-display font-bold text-xs text-amber-100">
                      [{c.tag}] {c.name}
                    </div>
                    <div className="text-[10px] text-stone-400 italic mt-0.5">{c.motto}</div>
                  </div>
                  <button
                    type="button"
                    disabled={state.clanTag === c.tag}
                    onClick={() => onSwitchClan(c.name, c.tag)}
                    className={`py-1 rounded text-[11px] font-bold ${
                      state.clanTag === c.tag
                        ? 'bg-emerald-950/60 text-emerald-300'
                        : 'bg-stone-800 hover:bg-amber-800 text-amber-100 cursor-pointer'
                    }`}
                  >
                    {state.clanTag === c.tag ? 'Membre actuel' : 'Rejoindre'}
                  </button>
                </div>
              ))}
            </div>

            {/* Custom Clan Creation */}
            <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-stone-800">
              <input
                type="text"
                maxLength={4}
                value={customClanTag}
                onChange={(e) => setCustomClanTag(e.target.value.toUpperCase())}
                placeholder="TAG (ex: SGRA)"
                className="sm:w-32 bg-black/60 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-100"
              />
              <input
                type="text"
                maxLength={24}
                value={customClanName}
                onChange={(e) => setCustomClanName(e.target.value)}
                placeholder="Nom de votre propre Clan..."
                className="flex-1 bg-black/60 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-100"
              />
              <button
                type="button"
                disabled={!customClanName.trim() || !customClanTag.trim()}
                onClick={() => {
                  onSwitchClan(customClanName.trim(), customClanTag.trim());
                  setCustomClanName('');
                  setCustomClanTag('');
                }}
                className="px-3.5 py-1.5 rounded-lg crimson-btn text-xs font-bold text-amber-100 disabled:opacity-40 cursor-pointer"
              >
                Fonder Clan (Gratuit)
              </button>
            </div>
          </div>

          <div className="obsidian-panel rounded-xl p-3 flex items-center justify-between text-xs">
            <span className="text-stone-400">
              Sauvegarde locale automatique activée dans votre navigateur.
            </span>
            <button
              type="button"
              onClick={onResetSave}
              className="px-2.5 py-1 rounded bg-red-950/60 border border-red-700/50 text-red-300 hover:text-white cursor-pointer"
            >
              Créer un nouveau Héros
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: TAVERN WORLD / CLAN CHAT */}
      {subTab === 'chat' && (
        <div className="obsidian-panel rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-amber-100">
              🍺 Taverne des Cendres — Discussion en Direct
            </h2>
            <div className="flex gap-1">
              {(['Monde', 'Clan'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChatChannel(ch)}
                  className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer ${
                    chatChannel === ch
                      ? 'bg-amber-700 text-white'
                      : 'bg-stone-900 text-stone-400'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleChatSubmit} className="flex gap-2">
            <input
              type="text"
              maxLength={140}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder={`Écrire sur le canal [${chatChannel}]...`}
              className="flex-1 bg-black/70 border border-amber-700/40 rounded-lg px-3 py-2 text-xs text-amber-100 focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg gold-btn text-xs font-bold text-amber-50 flex items-center gap-1 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" /> Envoyer
            </button>
          </form>

          <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
            {state.chatLog.map((m) => (
              <div
                key={m.id}
                className={`p-2.5 rounded-lg text-xs border ${
                  m.highlight
                    ? 'bg-red-950/35 border-red-500/40 text-amber-200'
                    : m.channel === 'Clan'
                    ? 'bg-sky-950/25 border-sky-700/35 text-sky-100'
                    : 'bg-black/45 border-stone-800 text-stone-200'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] text-stone-400 mb-0.5">
                  <div>
                    <span className="px-1.5 py-0.2 rounded bg-amber-950/90 text-amber-300 font-bold mr-1.5">
                      {m.badge}
                    </span>
                    <strong className="text-amber-100 text-xs">{m.sender}</strong>{' '}
                    <span className="text-stone-500">[{m.channel}]</span>
                  </div>
                  <span>{m.timestamp}</span>
                </div>
                <p>{m.text}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
