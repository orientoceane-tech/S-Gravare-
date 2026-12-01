import React, { useEffect, useState } from 'react';
import {
  AuthActionResult,
  PlayerAccountSession,
  authenticateWithGoogle,
  getActivePlayerSession,
  isAuthSystemConnected,
  registerAccountWithEmail,
  signInAccountWithEmail,
  signOutPlayerAccount,
  subscribeToAuthChanges,
} from '../services/authService';
import {
  getMyAccess,
  isAdminSpaceAvailable,
  isTeamRole,
  MyAccessState,
  ROLE_LABELS,
} from '../services/adminService';
import { AdminSpace, RoleBadge } from './AdminSpace';
import { KingdomAnnouncements } from './KingdomAnnouncements';
import { ComputedStats, GameSaveState } from '../types/game';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Swords,
  User,
  UserPlus,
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

type HomeScreenView = 'welcome' | 'register' | 'login';

const EMBER_SEEDS = [
  { left: '9%', size: 4, duration: '7.0s', delay: '0s' },
  { left: '21%', size: 5, duration: '8.4s', delay: '1.3s' },
  { left: '35%', size: 3, duration: '6.2s', delay: '2.4s' },
  { left: '49%', size: 5, duration: '7.8s', delay: '0.8s' },
  { left: '64%', size: 4, duration: '6.9s', delay: '2.9s' },
  { left: '78%', size: 5, duration: '8.1s', delay: '1.7s' },
  { left: '90%', size: 4, duration: '7.2s', delay: '0.4s' },
];

const GoogleEmblem: React.FC = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 10.2v3.9h5.5c-.24 1.26-.96 2.33-2.04 3.05l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.46 0-.72-.06-1.41-.19-2.05H12z"
    />
    <path
      fill="#34A853"
      d="M12 22c2.75 0 5.06-.91 6.75-2.47l-3.3-2.56c-.91.61-2.08.98-3.45.98-2.65 0-4.9-1.79-5.7-4.2H2.89v2.64A10 10 0 0 0 12 22z"
    />
    <path
      fill="#4A90E2"
      d="M6.3 13.75A5.98 5.98 0 0 1 6 12c0-.61.11-1.2.3-1.75V7.61H2.89A10 10 0 0 0 2 12c0 1.61.39 3.14 1.09 4.39l3.21-2.64z"
    />
    <path
      fill="#FBBC05"
      d="M12 6.05c1.5 0 2.84.52 3.9 1.53l2.92-2.92C17.05 3.02 14.75 2 12 2A10 10 0 0 0 2.89 7.61l3.41 2.64c.8-2.41 3.05-4.2 5.7-4.2z"
    />
  </svg>
);

export const TitleScreen: React.FC<TitleScreenProps> = ({
  state,
  onContinueGame,
  onOpenShareModal,
  onToggleSound,
}) => {
  const [view, setView] = useState<HomeScreenView>('welcome');
  const [session, setSession] = useState<PlayerAccountSession | null>(null);
  const [checkingSession, setCheckingSession] = useState<boolean>(true);
  const [redirectedFromLaunch, setRedirectedFromLaunch] = useState<boolean>(false);
  const [access, setAccess] = useState<MyAccessState | null>(null);
  const [showAdminSpace, setShowAdminSpace] = useState(false);
  const [adminToast, setAdminToast] = useState<string | null>(null);

  useEffect(() => {
    if (!adminToast) return;
    const timer = window.setTimeout(() => setAdminToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [adminToast]);

  // Form states
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<AuthActionResult | null>(null);

  const authConnected = isAuthSystemConnected();
  const adminAvailable = isAdminSpaceAvailable();
  // Le bouton Google reste visible (architecture prête) mais annoncé comme non activé
  // tant que le fournisseur OAuth n'est pas configuré côté serveur.
  const googleReady = false;

  const refreshAccess = React.useCallback(() => {
    getMyAccess()
      .then((next) => setAccess(next))
      .catch(() => setAccess(null));
  }, []);

  useEffect(() => {
    refreshAccess();
  }, [refreshAccess, session?.userId]);

  const teamRole = access && isTeamRole(access.role) ? access.role : null;

  useEffect(() => {
    let mounted = true;
    getActivePlayerSession()
      .then((active) => {
        if (mounted) {
          setSession(active);
          setCheckingSession(false);
        }
      })
      .catch(() => {
        if (mounted) setCheckingSession(false);
      });

    const unsubscribe = subscribeToAuthChanges((nextSession) => {
      if (mounted) {
        setSession(nextSession);
        if (!nextSession) setAccess(null);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const openView = (nextView: HomeScreenView, fromLaunch = false) => {
    setFeedback(null);
    setRedirectedFromLaunch(fromLaunch);
    setShowPassword(false);
    setView(nextView);
  };

  /**
   * Accès n°3 : Lancer le jeu
   * - Si connecté : ouvre le jeu.
   * - Si non connecté : redirige vers la connexion / l'inscription.
   */
  const handleLaunchGame = () => {
    if (session) {
      onContinueGame();
      return;
    }
    openView('login', true);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const result = await registerAccountWithEmail({
        displayName,
        email,
        password,
        confirmPassword,
      });
      setFeedback(result);
      if (result.ok && result.session) {
        setSession(result.session);
        setView('welcome');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const result = await signInAccountWithEmail({ email, password });
      setFeedback(result);
      if (result.ok && result.session) {
        setSession(result.session);
        if (redirectedFromLaunch) {
          onContinueGame();
        } else {
          setView('welcome');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAuth = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const result = await authenticateWithGoogle();
      if (!result.ok) {
        setFeedback(result);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await signOutPlayerAccount();
    setSession(null);
    setAccess(null);
    setShowAdminSpace(false);
    setFeedback(null);
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden flex flex-col justify-between bg-[#07050a] select-none">
      {/* ===================================================================== */}
      {/* IMMERSIVE FANTASY KINGDOM, HEROES & DRAGON BACKDROP                   */}
      {/* ===================================================================== */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <img
          src="./assets/s-gravare-home-hero.jpg"
          alt="Royaume fantastique de S-Gravare, héros et dragon sous l'Éclipse"
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#07050a]/75 via-[#09060d]/50 to-[#07050a]/95" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_22%,rgba(245,158,11,0.16),transparent_60%)]" />

        {/* Subtle Rising Embers */}
        <div className="absolute inset-x-0 bottom-0 h-72 overflow-hidden">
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

      {/* ===================================================================== */}
      {/* TOP BAR (Light & Uncluttered)                                         */}
      {/* ===================================================================== */}
      <header className="relative z-10 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-3.5 sm:pt-5 flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/70 border border-amber-500/40 backdrop-blur-md">
          <span
            className={`w-2 h-2 rounded-full ${
              session ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
            }`}
          />
          <span className="text-[11px] sm:text-xs font-semibold text-amber-100 tracking-wide">
            {session ? `Connecté : ${session.displayName}` : 'Royaume de S-Gravare'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {teamRole && (
            <button
              type="button"
              onClick={() => setShowAdminSpace(true)}
              title={
                teamRole === 'admin'
                  ? 'Ouvrir votre Couronne d’Administration'
                  : 'Ouvrir l’espace de Modération'
              }
              className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 backdrop-blur-md transition cursor-pointer ${
                teamRole === 'admin'
                  ? 'bg-amber-500/25 border-amber-400/70 text-amber-100 hover:bg-amber-500/35'
                  : 'bg-sky-500/20 border-sky-400/60 text-sky-100 hover:bg-sky-500/30'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {teamRole === 'admin' ? 'Espace Admin' : 'Modération'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenShareModal}
            title="Partager S-Gravare (Lien court & QR Code)"
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-black/70 hover:bg-amber-950/60 border border-amber-500/40 text-xs font-semibold text-amber-200 flex items-center gap-1.5 backdrop-blur-md transition cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Partager</span>
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            title={state.soundEnabled ? 'Couper le son' : 'Activer le son'}
            aria-label={state.soundEnabled ? 'Couper le son' : 'Activer le son'}
            className="min-h-[38px] min-w-[38px] p-2 rounded-lg bg-black/70 hover:bg-amber-950/60 border border-amber-500/40 text-amber-300 flex items-center justify-center backdrop-blur-md transition cursor-pointer"
          >
            {state.soundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4 text-stone-400" />
            )}
          </button>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* MAIN CONTENT: WELCOME PORTAL OR AUTHENTICATION VIEWS                  */}
      {/* ===================================================================== */}
      <main className="relative z-10 w-full max-w-xl mx-auto px-4 sm:px-6 py-6 flex-1 flex flex-col items-center justify-center">
        {/* Emblem & Prominent S-GRAVARE Title */}
        <div className="text-center mb-5 sm:mb-7">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/70 border border-amber-400/45 text-[10px] sm:text-[11px] uppercase tracking-[0.22em] text-amber-300 backdrop-blur-sm shadow-lg mb-2.5">
            <Crown className="w-3.5 h-3.5 text-amber-400" />
            <span>Couronne d’Obsidienne</span>
          </div>

          <h1 className="font-display text-4xl sm:text-6xl md:text-7xl font-black tracking-[0.14em] text-transparent bg-clip-text bg-gradient-to-b from-amber-50 via-amber-300 to-amber-600 drop-shadow-[0_8px_28px_rgba(0,0,0,0.95)] leading-none">
            S-GRAVARE
          </h1>

          <p className="mt-2.5 max-w-md mx-auto text-xs sm:text-sm text-amber-100/90 leading-relaxed drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
            Forgez votre destinée dans un royaume de héros, de créatures ancestrales et de Titans maudits.
          </p>
        </div>

        {/* Annonces officielles du royaume */}
        <div className="w-full mb-3">
          <KingdomAnnouncements compact />
        </div>

        {/* =================================================================== */}
        {/* VIEW 1: WELCOME PORTAL (Les 3 Accès Principaux)                     */}
        {/* =================================================================== */}
        {view === 'welcome' && (
          <section
            aria-label="Portail principal de S-Gravare"
            className="w-full obsidian-panel rounded-2xl p-5 sm:p-6 border border-amber-500/45 backdrop-blur-md shadow-[0_20px_60px_rgba(0,0,0,0.9)] space-y-4"
          >
            {/* Connected Account Banner (if authenticated) */}
            {session && (
              <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 flex items-center justify-between gap-2 text-left">
                <div className="min-w-0">
                  <div className="text-[11px] uppercase tracking-wider text-emerald-300 font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    Compte connecté
                  </div>
                  <div className="text-xs sm:text-sm font-semibold text-amber-100 truncate mt-0.5">
                    {session.email || session.displayName}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-2.5 py-1.5 rounded-lg bg-black/60 hover:bg-red-950/60 border border-stone-700 hover:border-red-500/50 text-[11px] text-stone-300 hover:text-red-200 flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Quitter</span>
                </button>
              </div>
            )}

            {/* Rôle du joueur & accès à son espace réservé */}
            {access && access.authenticated && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] uppercase tracking-wider text-stone-400">
                    Votre rôle
                  </span>
                  <RoleBadge role={access.role} />
                </div>
                {teamRole && (
                  <button
                    type="button"
                    onClick={() => setShowAdminSpace(true)}
                    className={`min-h-[34px] px-3 py-1.5 rounded-lg border text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer ${
                      teamRole === 'admin'
                        ? 'bg-amber-500/20 border-amber-400/70 text-amber-100 hover:bg-amber-500/30'
                        : 'bg-sky-500/15 border-sky-400/60 text-sky-100 hover:bg-sky-500/25'
                    }`}
                  >
                    <Crown className="w-3.5 h-3.5" />
                    <span>
                      {teamRole === 'admin' ? 'Couronne d’Administration' : 'Espace Modération'}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Primary CTA: LANCER LE JEU */}
            <button
              type="button"
              disabled={checkingSession}
              onClick={handleLaunchGame}
              className="w-full min-h-[52px] py-3.5 px-6 rounded-xl gold-btn font-display font-extrabold text-sm sm:text-base tracking-[0.12em] text-amber-50 uppercase flex items-center justify-center gap-2.5 shadow-xl transition cursor-pointer disabled:opacity-60"
            >
              <Swords className="w-5 h-5" />
              <span>Lancer le jeu</span>
            </button>

            {/* Account Actions: CRÉER UN COMPTE & SE CONNECTER */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => openView('register', false)}
                className="w-full min-h-[48px] py-3 px-4 rounded-xl crimson-btn font-display font-bold text-xs sm:text-sm tracking-wider text-amber-100 uppercase flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-amber-300 shrink-0" />
                <span>Créer un compte</span>
              </button>

              <button
                type="button"
                onClick={() => openView('login', false)}
                className="w-full min-h-[48px] py-3 px-4 rounded-xl obsidian-card border-amber-500/45 hover:border-amber-400 font-display font-bold text-xs sm:text-sm tracking-wider text-amber-100 uppercase flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <LogIn className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Se connecter</span>
              </button>
            </div>

            <p className="text-center text-[11px] text-stone-400 leading-snug pt-0.5">
              {session
                ? 'Session active — cliquez sur « Lancer le jeu » pour entrer dans le royaume.'
                : 'Un compte joueur est requis pour sauvegarder votre progression en ligne et entrer dans S-Gravare.'}
            </p>
          </section>
        )}

        {/* =================================================================== */}
        {/* VIEW 2: CRÉER UN COMPTE (Inscription E-mail & Google)               */}
        {/* =================================================================== */}
        {view === 'register' && (
          <section
            aria-label="Créer un compte S-Gravare"
            className="w-full obsidian-panel rounded-2xl p-5 sm:p-6 border border-amber-500/45 backdrop-blur-md shadow-[0_20px_60px_rgba(0,0,0,0.9)] space-y-4 text-left"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-amber-700/30">
              <button
                type="button"
                onClick={() => openView('welcome', false)}
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-black/60 hover:bg-black/85 border border-amber-600/35 text-xs font-semibold text-amber-200 flex items-center gap-1.5 transition cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Accueil</span>
              </button>
              <h2 className="font-display font-extrabold text-sm sm:text-base uppercase tracking-wider text-amber-100">
                Créer un compte
              </h2>
              <div className="w-16 hidden sm:block" />
            </div>

            {redirectedFromLaunch && (
              <div className="p-3 rounded-xl bg-amber-950/45 border border-amber-500/45 flex items-start gap-2.5 text-xs text-amber-100">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Créez votre compte joueur ou connectez-vous pour pouvoir lancer S-Gravare.
                </span>
              </div>
            )}

            {/* Google Sign-Up */}
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleAuth}
              className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-[#141019] hover:bg-[#1e1726] border border-amber-500/40 hover:border-amber-400 text-xs sm:text-sm font-semibold text-amber-50 flex items-center justify-center gap-2.5 transition cursor-pointer disabled:opacity-60"
            >
              <GoogleEmblem />
              <span>S’inscrire avec Google</span>
              {!googleReady && (
                <span className="text-[10px] uppercase tracking-wider text-stone-500">
                  (bientôt)
                </span>
              )}
            </button>

            <div className="flex items-center gap-3 text-[11px] text-stone-400">
              <div className="h-px flex-1 bg-amber-800/30" />
              <span>ou par adresse e-mail</span>
              <div className="h-px flex-1 bg-amber-800/30" />
            </div>

            {/* Email Sign-Up Form */}
            <form onSubmit={handleRegisterSubmit} className="space-y-3" noValidate>
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-amber-200/85 font-semibold mb-1">
                  Pseudo de joueur <span className="text-stone-500 font-normal">(optionnel)</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-amber-400/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    maxLength={24}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ex: Aethelgard"
                    autoComplete="username"
                    className="w-full min-h-[44px] bg-[#09070d] border border-amber-600/35 focus:border-amber-400 rounded-xl pl-9 pr-3 py-2 text-sm text-amber-100 placeholder:text-stone-500 focus:outline-none select-text"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-amber-200/85 font-semibold mb-1">
                  Adresse e-mail
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-amber-400/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="votre@email.com"
                    autoComplete="email"
                    className="w-full min-h-[44px] bg-[#09070d] border border-amber-600/35 focus:border-amber-400 rounded-xl pl-9 pr-3 py-2 text-sm text-amber-100 placeholder:text-stone-500 focus:outline-none select-text"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-amber-200/85 font-semibold mb-1">
                    Mot de passe
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-amber-400/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min. 6 caractères"
                      autoComplete="new-password"
                      className="w-full min-h-[44px] bg-[#09070d] border border-amber-600/35 focus:border-amber-400 rounded-xl pl-9 pr-9 py-2 text-sm text-amber-100 placeholder:text-stone-500 focus:outline-none select-text"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Masquer' : 'Afficher'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-amber-300 p-1 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-amber-200/85 font-semibold mb-1">
                    Confirmation
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-amber-400/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Répéter"
                      autoComplete="new-password"
                      className="w-full min-h-[44px] bg-[#09070d] border border-amber-600/35 focus:border-amber-400 rounded-xl pl-9 pr-3 py-2 text-sm text-amber-100 placeholder:text-stone-500 focus:outline-none select-text"
                    />
                  </div>
                </div>
              </div>

              {feedback && (
                <div
                  role="alert"
                  className={`p-3 rounded-xl border text-xs leading-relaxed flex items-start gap-2 ${
                    feedback.ok
                      ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-200'
                      : feedback.code === 'AUTH_NOT_CONFIGURED'
                      ? 'bg-amber-950/55 border-amber-500/55 text-amber-100'
                      : 'bg-red-950/55 border-red-500/55 text-red-200'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>{feedback.message}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] py-3 px-5 rounded-xl crimson-btn font-display font-bold text-xs sm:text-sm uppercase tracking-wider text-amber-100 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
              >
                <UserPlus className="w-4 h-4 text-amber-300" />
                <span>{submitting ? 'Vérification...' : 'Créer mon compte'}</span>
              </button>
            </form>

            <div className="pt-2 border-t border-amber-800/25 flex items-center justify-between text-xs text-stone-300">
              <span>Déjà inscrit sur S-Gravare ?</span>
              <button
                type="button"
                onClick={() => openView('login', redirectedFromLaunch)}
                className="font-bold text-amber-300 hover:text-amber-200 underline cursor-pointer"
              >
                Se connecter
              </button>
            </div>
          </section>
        )}

        {/* =================================================================== */}
        {/* VIEW 3: SE CONNECTER (Connexion E-mail & Google)                    */}
        {/* =================================================================== */}
        {view === 'login' && (
          <section
            aria-label="Se connecter à S-Gravare"
            className="w-full obsidian-panel rounded-2xl p-5 sm:p-6 border border-amber-500/45 backdrop-blur-md shadow-[0_20px_60px_rgba(0,0,0,0.9)] space-y-4 text-left"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-amber-700/30">
              <button
                type="button"
                onClick={() => openView('welcome', false)}
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-black/60 hover:bg-black/85 border border-amber-600/35 text-xs font-semibold text-amber-200 flex items-center gap-1.5 transition cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Accueil</span>
              </button>
              <h2 className="font-display font-extrabold text-sm sm:text-base uppercase tracking-wider text-amber-100">
                Se connecter
              </h2>
              <div className="w-16 hidden sm:block" />
            </div>

            {redirectedFromLaunch && (
              <div className="p-3 rounded-xl bg-amber-950/45 border border-amber-500/45 flex items-start gap-2.5 text-xs text-amber-100">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-amber-300">Connexion requise pour jouer</div>
                  <p className="text-stone-300 mt-0.5 leading-snug">
                    Connectez-vous à votre compte existant ou{' '}
                    <button
                      type="button"
                      onClick={() => openView('register', true)}
                      className="text-amber-300 font-semibold underline cursor-pointer"
                    >
                      créez un nouveau compte
                    </button>{' '}
                    pour lancer S-Gravare.
                  </p>
                </div>
              </div>
            )}

            {/* Google Sign-In */}
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleAuth}
              className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-[#141019] hover:bg-[#1e1726] border border-amber-500/40 hover:border-amber-400 text-xs sm:text-sm font-semibold text-amber-50 flex items-center justify-center gap-2.5 transition cursor-pointer disabled:opacity-60"
            >
              <GoogleEmblem />
              <span>Se connecter avec Google</span>
              {!googleReady && (
                <span className="text-[10px] uppercase tracking-wider text-stone-500">
                  (bientôt)
                </span>
              )}
            </button>

            <div className="flex items-center gap-3 text-[11px] text-stone-400">
              <div className="h-px flex-1 bg-amber-800/30" />
              <span>ou avec votre e-mail</span>
              <div className="h-px flex-1 bg-amber-800/30" />
            </div>

            {/* Email Sign-In Form */}
            <form onSubmit={handleLoginSubmit} className="space-y-3" noValidate>
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-amber-200/85 font-semibold mb-1">
                  Adresse e-mail
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-amber-400/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="votre@email.com"
                    autoComplete="email"
                    className="w-full min-h-[44px] bg-[#09070d] border border-amber-600/35 focus:border-amber-400 rounded-xl pl-9 pr-3 py-2 text-sm text-amber-100 placeholder:text-stone-500 focus:outline-none select-text"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-amber-200/85 font-semibold mb-1">
                  Mot de passe
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-amber-400/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Votre mot de passe"
                    autoComplete="current-password"
                    className="w-full min-h-[44px] bg-[#09070d] border border-amber-600/35 focus:border-amber-400 rounded-xl pl-9 pr-9 py-2 text-sm text-amber-100 placeholder:text-stone-500 focus:outline-none select-text"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Masquer' : 'Afficher'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-amber-300 p-1 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {feedback && (
                <div
                  role="alert"
                  className={`p-3 rounded-xl border text-xs leading-relaxed flex items-start gap-2 ${
                    feedback.ok
                      ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-200'
                      : feedback.code === 'AUTH_NOT_CONFIGURED'
                      ? 'bg-amber-950/55 border-amber-500/55 text-amber-100'
                      : 'bg-red-950/55 border-red-500/55 text-red-200'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>{feedback.message}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] py-3 px-5 rounded-xl gold-btn font-display font-bold text-xs sm:text-sm uppercase tracking-wider text-amber-50 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{submitting ? 'Connexion...' : 'Se connecter'}</span>
              </button>
            </form>

            <div className="pt-2 border-t border-amber-800/25 flex items-center justify-between text-xs text-stone-300">
              <span>Pas encore de compte ?</span>
              <button
                type="button"
                onClick={() => openView('register', redirectedFromLaunch)}
                className="font-bold text-amber-300 hover:text-amber-200 underline cursor-pointer"
              >
                Créer un compte
              </button>
            </div>
          </section>
        )}
      </main>

      {/* ===================================================================== */}
      {/* FOOTER (Minimal & Clean)                                              */}
      {/* ===================================================================== */}
      <footer className="relative z-10 w-full py-3 px-4 text-center text-[11px] text-stone-400/90 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <span>S-GRAVARE • Couronne d’Obsidienne</span>
        <span className="text-stone-600">•</span>
        <span className="text-stone-400">
          Authentification :{' '}
          <strong className={authConnected ? 'text-emerald-400' : 'text-amber-300/90'}>
            {authConnected ? 'Serveur en ligne actif' : 'En attente de liaison serveur'}
          </strong>
        </span>
        {access && access.authenticated && (
          <>
            <span className="text-stone-600">•</span>
            <span className="text-stone-400">
              Rôle : <strong className="text-amber-200">{ROLE_LABELS[access.role]}</strong>
            </span>
          </>
        )}
        <button
          type="button"
          onClick={() => setShowAdminSpace(true)}
          className="text-stone-500 hover:text-amber-300 underline decoration-dotted underline-offset-2 cursor-pointer"
          title="Espace réservé au propriétaire et à l’équipe"
        >
          {adminAvailable ? 'Espace réservé' : 'Espace administrateur'}
        </button>
      </footer>

      {showAdminSpace && (
        <AdminSpace
          access={
            access ?? {
              authenticated: false,
              userId: null,
              role: 'player',
              email: null,
              displayName: null,
              isSuspended: false,
              isMuted: false,
              statusReason: null,
            }
          }
          onClose={() => setShowAdminSpace(false)}
          onNotify={(message) => setAdminToast(message)}
          onAccessChanged={refreshAccess}
        />
      )}

      {adminToast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#26171d] via-[#1a1218] to-[#26171d] border border-amber-400 text-xs sm:text-sm font-semibold text-amber-100 shadow-2xl max-w-[92vw] text-center">
          {adminToast}
        </div>
      )}
    </div>
  );
};
