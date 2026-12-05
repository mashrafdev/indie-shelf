import { initAccount } from './account.ts';
import { initTheme } from './theme.ts';
import { initSidebar } from './sidebar.ts';

type InitStep = () => void;

// Fixed order for every page load: theme, collection menu, then the drawer.
const INIT_STEPS: InitStep[] = [initTheme, initAccount, initSidebar];

// The router replaces <body> on each client-side navigation, so the body
// element doubles as the "already initialized" marker.
const initializedBodies = new WeakSet<HTMLElement>();
let navigated = false;

document.addEventListener('astro:before-swap', () => {
  navigated = true;
});

function init(): void {
  const body = document.body;
  if (!body || initializedBodies.has(body)) return;
  initializedBodies.add(body);

  for (const initialize of INIT_STEPS) initialize();

  // The old router focused the blog heading after choosing a blog. Keep that
  // behavior for ClientRouter navigations without stealing focus on first load.
  if (navigated) {
    navigated = false;
    document.querySelector<HTMLElement>('#blog-title')?.focus();
  }
}

init();
document.addEventListener('astro:page-load', init);
