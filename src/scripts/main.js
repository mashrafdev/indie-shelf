import { initTheme } from './theme.js';
import { initLatestSearch } from './latest-search.js';
import { initSidebar } from './sidebar.js';
import { initArticleReader } from './article-reader.js';

// The router replaces <body> on each client-side navigation, so the body
// element doubles as the "already initialized" marker.
const initializedBodies = new WeakSet();
let navigated = false;

document.addEventListener('astro:before-swap', () => {
  navigated = true;
});

function init() {
  const body = document.body;
  if (!body || initializedBodies.has(body)) return;
  initializedBodies.add(body);

  initTheme();
  initLatestSearch();
  initSidebar();
  initArticleReader();

  // The old router focused the blog heading after choosing a blog. Keep that
  // behavior for ClientRouter navigations without stealing focus on first load.
  if (navigated) {
    navigated = false;
    document.querySelector('#blog-title')?.focus();
  }
}

init();
document.addEventListener('astro:page-load', init);
