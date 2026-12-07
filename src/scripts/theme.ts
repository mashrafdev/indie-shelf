const THEME_KEY = 'indie-shelf-theme';
const LEGACY_THEME_KEY = 'webring-daily-theme';

// Browser-chrome tints matching the --bg token per theme (#49).
const THEME_COLORS: Record<Theme, string> = { light: '#f4f1e7', dark: '#11130e' };

type Theme = 'light' | 'dark';

let themeOverride: Theme | null = null;
let listening = false;

function readStoredTheme(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_KEY) ?? localStorage.getItem(LEGACY_THEME_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

/** Carries an override saved under the previous brand key to the new one. */
function migrateLegacyTheme(): void {
  try {
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy === null) return;
    if (legacy === 'light' || legacy === 'dark') {
      if (localStorage.getItem(THEME_KEY) === null) {
        localStorage.setItem(THEME_KEY, legacy);
      }
    }
    localStorage.removeItem(LEGACY_THEME_KEY);
  } catch {
    // The boot script already applied the legacy value for this page view.
  }
}

const systemTheme = (): Theme =>
  window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';

const currentTheme = (): Theme => themeOverride || systemTheme();

function applyTheme(): void {
  // The router can replace the head meta, so resolve it on every apply.
  const colorSchemeMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (colorSchemeMeta) colorSchemeMeta.content = themeOverride || 'light dark';

  // Mirror the resolved theme into browser chrome: with an override both
  // media-scoped metas carry its color; without one they return to their
  // media defaults and the system scheme picks.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    if (themeOverride) {
      meta.content = THEME_COLORS[themeOverride];
    } else {
      meta.content = meta.media.includes('dark') ? THEME_COLORS.dark : THEME_COLORS.light;
    }
  }
}

function syncTheme(): void {
  themeOverride = readStoredTheme();
  applyTheme();
}

function toggleTheme(): void {
  const nextTheme: Theme = currentTheme() === 'dark' ? 'light' : 'dark';
  themeOverride = nextTheme === systemTheme() ? null : nextTheme;
  try {
    if (themeOverride) {
      localStorage.setItem(THEME_KEY, themeOverride);
    } else {
      localStorage.removeItem(THEME_KEY);
    }
  } catch {
    // The theme still applies for this page view when storage is unavailable.
  }
  applyTheme();
}

function listen(): void {
  if (listening) return;
  listening = true;

  // The router swaps <body>, so bind once on the persistent document and
  // resolve the current toggle from the event target.
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    if (!event.target.closest('#theme-toggle')) return;
    toggleTheme();
  });

  window.addEventListener('storage', (event) => {
    if (event.key !== THEME_KEY) return;
    syncTheme();
  });

  window.addEventListener('pageshow', syncTheme);
}

export function initTheme(): void {
  migrateLegacyTheme();
  syncTheme();
  listen();
}
