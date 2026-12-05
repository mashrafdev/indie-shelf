const THEME_KEY = 'webring-daily-theme';

let themeOverride = null;
let listening = false;

function readStoredTheme() {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

const systemTheme = () =>
  window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';

const currentTheme = () => themeOverride || systemTheme();

function applyTheme() {
  // The router can replace the head meta, so resolve it on every apply.
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (colorSchemeMeta) colorSchemeMeta.content = themeOverride || 'light dark';
}

function syncTheme() {
  themeOverride = readStoredTheme();
  applyTheme();
}

function toggleTheme() {
  const nextTheme = currentTheme() === 'dark' ? 'light' : 'dark';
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

function listen() {
  if (listening) return;
  listening = true;

  // The router swaps <body>, so bind once on the persistent document and
  // resolve the current toggle from the event target.
  document.addEventListener('click', (event) => {
    if (!event.target.closest?.('#theme-toggle')) return;
    toggleTheme();
  });

  window.addEventListener('storage', (event) => {
    if (event.key !== THEME_KEY) return;
    syncTheme();
  });

  window.addEventListener('pageshow', syncTheme);
}

export function initTheme() {
  syncTheme();
  listen();
}
