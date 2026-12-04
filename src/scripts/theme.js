const THEME_KEY = 'webring-daily-theme';

function readStoredTheme() {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

export function initTheme() {
  const themeToggle = document.querySelector('#theme-toggle');
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  let themeOverride = readStoredTheme();

  const systemTheme = () =>
    window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';

  const currentTheme = () => themeOverride || systemTheme();

  const applyTheme = () => {
    if (colorSchemeMeta) colorSchemeMeta.content = themeOverride || 'light dark';
  };

  themeToggle?.addEventListener('click', () => {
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
  });

  window.addEventListener('storage', (event) => {
    if (event.key !== THEME_KEY) return;
    themeOverride = readStoredTheme();
    applyTheme();
  });

  window.addEventListener('pageshow', () => {
    themeOverride = readStoredTheme();
    applyTheme();
  });

  applyTheme();
}
