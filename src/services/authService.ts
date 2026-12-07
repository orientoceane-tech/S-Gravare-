import type { User } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabaseCloud';

/**
 * Architecture évolutive des comptes joueurs de S-GRAVARE.
 * - S'appuie sur le client d'authentification réel (Supabase Auth) lorsqu'il est configuré.
 * - Ne simule AUCUNE inscription ou connexion factice si aucun système d'authentification
 *   n'est encore relié au projet.
 */

export type AuthProviderType = 'email' | 'google';

export interface PlayerAccountSession {
  userId: string;
  email: string;
  displayName: string;
  provider: AuthProviderType;
}

export type AuthResultCode =
  | 'OK'
  | 'AUTH_NOT_CONFIGURED'
  | 'VALIDATION_ERROR'
  | 'EMAIL_CONFIRMATION_REQUIRED'
  | 'PROVIDER_ERROR';

export interface AuthActionResult {
  ok: boolean;
  code: AuthResultCode;
  message: string;
  session?: PlayerAccountSession;
}

export interface SignUpInput {
  displayName?: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface SignInInput {
  email: string;
  password: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/**
 * Traduction en français des principaux refus renvoyés par le serveur d'authentification,
 * pour que le joueur comprenne toujours ce qui bloque.
 */
function translateAuthError(rawMessage: string): string {
  const msg = rawMessage.toLowerCase();
  if (msg.includes('already registered') || msg.includes('already exists')) {
    return 'Un compte existe déjà avec cette adresse e-mail. Utilisez « Se connecter ».';
  }
  if (msg.includes('invalid login credentials')) {
    return 'E-mail ou mot de passe incorrect.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Votre adresse e-mail n’est pas encore confirmée. Vérifiez votre boîte e-mail.';
  }
  if (msg.includes('provider is not enabled') || msg.includes('unsupported provider')) {
    return 'La connexion Google n’est pas encore activée par l’administration du royaume. Utilisez l’adresse e-mail et le mot de passe.';
  }
  if (msg.includes('password should be at least')) {
    return 'Le mot de passe est trop court (6 caractères minimum).';
  }
  if (msg.includes('unable to validate email') || msg.includes('invalid email')) {
    return 'Cette adresse e-mail est refusée par le serveur. Essayez une autre adresse.';
  }
  if (msg.includes('rate limit') || msg.includes('too many')) {
    return 'Trop de tentatives en peu de temps. Patientez une minute avant de réessayer.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Connexion au serveur impossible. Vérifiez votre réseau puis réessayez.';
  }
  return rawMessage;
}


function mapSupabaseUserToSession(user: User): PlayerAccountSession {
  const providerRaw = user.app_metadata?.provider;
  const provider: AuthProviderType = providerRaw === 'google' ? 'google' : 'email';
  const metaName =
    (user.user_metadata?.display_name as string | undefined) ||
    (user.user_metadata?.full_name as string | undefined) ||
    (user.email ? user.email.split('@')[0] : 'Joueur');

  return {
    userId: user.id,
    email: user.email || '',
    displayName: metaName,
    provider,
  };
}

/**
 * Indique si un véritable service d'authentification en ligne est actuellement relié.
 */
export function isAuthSystemConnected(): boolean {
  return Boolean(getSupabaseClient());
}

/**
 * Récupère la session réelle du joueur s'il est connecté auprès du serveur d'authentification.
 */
export async function getActivePlayerSession(): Promise<PlayerAccountSession | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;

  try {
    const { data, error } = await sb.auth.getSession();
    if (error || !data.session?.user) return null;
    return mapSupabaseUserToSession(data.session.user);
  } catch {
    return null;
  }
}

/**
 * Écoute en temps réel les changements d'état d'authentification (connexion, OAuth Google, déconnexion).
 */
export function subscribeToAuthChanges(
  onChange: (session: PlayerAccountSession | null) => void
): () => void {
  const sb = getSupabaseClient();
  if (!sb) {
    return () => {};
  }

  const { data } = sb.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      onChange(mapSupabaseUserToSession(session.user));
    } else {
      onChange(null);
    }
  });

  return () => {
    data.subscription.unsubscribe();
  };
}

/**
 * Inscription par adresse e-mail et mot de passe.
 */
export async function registerAccountWithEmail(
  input: SignUpInput
): Promise<AuthActionResult> {
  const email = input.email.trim();
  const displayName = (input.displayName || '').trim();

  if (!email || !EMAIL_REGEX.test(email)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'Veuillez saisir une adresse e-mail valide.',
    };
  }

  if (input.password.length < 6) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'Le mot de passe doit contenir au moins 6 caractères.',
    };
  }

  if (input.password !== input.confirmPassword) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'Les deux mots de passe ne correspondent pas.',
    };
  }

  const sb = getSupabaseClient();
  if (!sb) {
    return {
      ok: false,
      code: 'AUTH_NOT_CONFIGURED',
      message:
        'Le système d’authentification n’est pas encore connecté au serveur. Aucune inscription factice n’a été créée — ce module s’activera dès la liaison des comptes en ligne.',
    };
  }

  const { data, error } = await sb.auth.signUp({
    email,
    password: input.password,
    options: {
      data: displayName ? { display_name: displayName } : undefined,
    },
  });

  if (error) {
    return {
      ok: false,
      code: 'PROVIDER_ERROR',
      message: translateAuthError(error.message),
    };
  }

  if (data.session?.user) {
    return {
      ok: true,
      code: 'OK',
      message: 'Compte créé avec succès. Bienvenue dans S-Gravare !',
      session: mapSupabaseUserToSession(data.session.user),
    };
  }

  return {
    ok: true,
    code: 'EMAIL_CONFIRMATION_REQUIRED',
    message:
      'Votre demande de compte a été enregistrée. Vérifiez votre boîte e-mail pour confirmer votre inscription avant de vous connecter.',
  };
}

/**
 * Connexion par adresse e-mail et mot de passe.
 */
export async function signInAccountWithEmail(
  input: SignInInput
): Promise<AuthActionResult> {
  const email = input.email.trim();

  if (!email || !EMAIL_REGEX.test(email)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'Veuillez saisir votre adresse e-mail.',
    };
  }

  if (!input.password) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'Veuillez saisir votre mot de passe.',
    };
  }

  const sb = getSupabaseClient();
  if (!sb) {
    return {
      ok: false,
      code: 'AUTH_NOT_CONFIGURED',
      message:
        'Aucun serveur d’authentification n’est encore connecté. La connexion par e-mail sera opérationnelle dès l’activation du système de comptes joueurs.',
    };
  }

  const { data, error } = await sb.auth.signInWithPassword({
    email,
    password: input.password,
  });

  if (error || !data.user) {
    return {
      ok: false,
      code: 'PROVIDER_ERROR',
      message: translateAuthError(error?.message || 'Identifiants incorrects.'),
    };
  }

  return {
    ok: true,
    code: 'OK',
    message: 'Connexion réussie.',
    session: mapSupabaseUserToSession(data.user),
  };
}

/**
 * Inscription / Connexion via Google OAuth.
 */
export async function authenticateWithGoogle(): Promise<AuthActionResult> {
  const sb = getSupabaseClient();
  if (!sb) {
    return {
      ok: false,
      code: 'AUTH_NOT_CONFIGURED',
      message:
        'La connexion avec Google n’est pas encore active : aucun système d’authentification OAuth n’est connecté pour le moment.',
    };
  }

  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
    },
  });

  if (error) {
    return {
      ok: false,
      code: 'PROVIDER_ERROR',
      message: translateAuthError(error.message),
    };
  }

  return {
    ok: true,
    code: 'OK',
    message: 'Redirection vers Google en cours...',
  };
}

/**
 * Déconnexion du compte joueur actif.
 */
export async function signOutPlayerAccount(): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  await sb.auth.signOut();
}
