/**
 * Mode « rendu allégé » — correctif de l'artefact de grain sur mobile.
 *
 * Cause observée : les couches animées en boucle (braises) et les flous
 * d'arrière-plan (backdrop-filter) sont composées sur le GPU ; plusieurs
 * navigateurs mobiles (Chrome et Opera Android) répètent alors des tuiles
 * de la couche, ce qui produit des bandes de grain et des bordures doublées.
 *
 * Le mode allégé désactive ces deux familles d'effets. Il s'active
 * automatiquement sur les appareils mobiles modestes et reste débrayable
 * manuellement par le joueur.
 */

const STORAGE_KEY = 'sgrav_lite_render_v1';

type LitePref = 'auto' | 'on' | 'off';

function isModestMobile(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;

  const ua = navigator.userAgent || '';
  const mobile = /Android|iPhone|iPad|iPod|Opera Mini|Mobile/i.test(ua);
  if (!mobile) return false;

  // Appareil modestement doté : peu de cœurs ou peu de mémoire.
  const cores = navigator.hardwareConcurrency ?? 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;

  return cores <= 6 || memory <= 4;
}

export function getLiteRenderPreference(): LitePref {
  if (typeof localStorage === 'undefined') return 'auto';
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'on' || raw === 'off' || raw === 'auto') return raw;
  } catch {
    // stockage indisponible
  }
  return 'auto';
}

export function setLiteRenderPreference(pref: LitePref) {
  try {
    localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // stockage indisponible
  }
  applyLiteRender();
}

export function isLiteRenderActive(): boolean {
  const pref = getLiteRenderPreference();
  if (pref === 'on') return true;
  if (pref === 'off') return false;
  return isModestMobile();
}

/** Pose la classe `lite-render` sur <html> : le CSS allège alors les effets. */
export function applyLiteRender() {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('lite-render', isLiteRenderActive());
}

export function initLiteRender() {
  applyLiteRender();
  if (typeof window === 'undefined') return;

  // Un appareil peut changer de contexte (rotation, économie d'énergie)
  window.addEventListener('resize', applyLiteRender, { passive: true });
}
