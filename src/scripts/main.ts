import { initAccount } from './account.ts';
import { initImages } from './images.ts';
import { initLatest } from './latest.ts';
import { initReader } from './reader.ts';
import { initTheme } from './theme.ts';
import { initSidebar } from './sidebar.ts';

type InitStep = () => void;

// Fixed order for every page load: theme, images, collection menu, drawer, search, reader.
const INIT_STEPS: InitStep[] = [
  initTheme,
  initImages,
  initAccount,
  initSidebar,
  initLatest,
  initReader,
];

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

  // Each step is isolated: one failing module must not disable the steps
  // after it (search, reader) or the focus handling below.
  for (const initialize of INIT_STEPS) {
    try {
      initialize();
    } catch (error) {
      console.error(`[indie-shelf] ${initialize.name} failed`, error);
    }
  }

  // The old router focused the blog heading after choosing a blog. Keep that
  // behavior for ClientRouter navigations without stealing focus on first load.
  // Pages without a blog heading (the home pages) focus the main landmark the
  // skip link points to, so focus never falls back to <body> after a swap.
  if (navigated) {
    navigated = false;
    const target =
      document.querySelector<HTMLElement>('#blog-title') ??
      document.querySelector<HTMLElement>('#main-content');
    target?.focus();
  }
}

init();
document.addEventListener('astro:page-load', init);
