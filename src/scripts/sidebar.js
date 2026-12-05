import { toSearchKey } from '../lib/search.js';

const NUMBER_FMT = new Intl.NumberFormat('en-US');
const compactQuery = window.matchMedia('(max-width: 64em)');

const initializedSidebars = new WeakSet();
let sidebar = null;
let sidebarToggle = null;
let blogFilter = null;
let blogCount = null;
let blogListEmpty = null;
let sidebarOpen = false;
let listening = false;

// Selection comes from the server-rendered aria-current, so this only has to
// keep the selected blog visible when the drawer opens.
function revealSelectedBlog() {
  const selected = sidebar?.querySelector('.blog-link[aria-current="true"]');
  const nav = selected?.closest('.blog-nav');
  if (!nav) return;

  const navRect = nav.getBoundingClientRect();
  const selectedRect = selected.getBoundingClientRect();
  if (selectedRect.top >= navRect.top && selectedRect.bottom <= navRect.bottom) return;

  nav.scrollTop +=
    selectedRect.top - navRect.top - (nav.clientHeight - selected.offsetHeight) / 2;
}

export function closeSidebar() {
  setSidebar(false);
}

// The router replaces <body>, so close the old drawer before it is swapped out.
document.addEventListener('astro:before-swap', () => {
  if (sidebarOpen) closeSidebar();
});

// While the drawer is open, everything outside it is inert so the rest
// of the page cannot be scrolled or focused behind the backdrop.
function setPageInert(inert) {
  let node = sidebar;
  while (node && node.parentElement && node !== document.body) {
    for (const sibling of node.parentElement.children) {
      if (sibling !== node) sibling.inert = inert;
    }
    node = node.parentElement;
  }
}

// The same <aside> is a static sidebar on wide screens. Only make it a
// popover dialog while the compact layout is active, and hand its role
// back to the surrounding landmark when it is no longer a drawer.
function syncDrawerMode() {
  if (!sidebar || !sidebarToggle) return;

  if (compactQuery.matches) {
    if (!sidebar.hasAttribute('popover')) {
      sidebar.setAttribute('popover', 'manual');
      sidebar.setAttribute('role', 'dialog');
    }
    return;
  }

  if (sidebar.matches(':popover-open')) sidebar.hidePopover();
  sidebarOpen = false;
  sidebar.removeAttribute('popover');
  sidebar.removeAttribute('role');
  sidebar.removeAttribute('aria-modal');
  sidebarToggle.setAttribute('aria-expanded', 'false');
  sidebarToggle.querySelector('.sidebar-toggle-text').textContent = 'Blogs';
  setPageInert(false);
  document.documentElement.classList.remove('drawer-open');
}

function setSidebar(open, { returnFocus = false } = {}) {
  if (!compactQuery.matches || !sidebar || !sidebarToggle) return;
  sidebarOpen = open;

  if (open) {
    if (!sidebar.matches(':popover-open')) sidebar.showPopover();
    sidebar.setAttribute('aria-modal', 'true');
    setPageInert(true);
    document.documentElement.classList.add('drawer-open');
  } else {
    if (sidebar.matches(':popover-open')) sidebar.hidePopover();
    sidebar.removeAttribute('aria-modal');
    setPageInert(false);
    document.documentElement.classList.remove('drawer-open');
  }

  sidebarToggle.setAttribute('aria-expanded', String(open));
  sidebarToggle.querySelector('.sidebar-toggle-text').textContent = open ? 'Hide blogs' : 'Blogs';
  if (!open && returnFocus) sidebarToggle.focus();
}

function onKeydown(event) {
  if (event.key !== 'Escape' || !sidebarOpen) return;
  event.stopPropagation();
  setSidebar(false, { returnFocus: true });
}

function onDocumentClick(event) {
  if (!sidebarOpen || sidebarToggle.contains(event.target)) return;
  const rect = sidebar.getBoundingClientRect();
  const inside =
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom;
  if (!inside) setSidebar(false, { returnFocus: true });
}

// The router swaps <body> but keeps the script, so the document-level
// listeners are bound once and read the current nodes from module state.
function listen() {
  if (listening) return;
  listening = true;

  document.addEventListener('keydown', onKeydown);
  document.addEventListener('click', onDocumentClick);
  compactQuery.addEventListener('change', syncDrawerMode);
}

export function initSidebar() {
  const sidebarEl = document.querySelector('#blog-sidebar');
  const toggleEl = document.querySelector('#sidebar-toggle');
  const closeEl = document.querySelector('#sidebar-close');
  const filterEl = document.querySelector('#blog-filter');
  const countEl = document.querySelector('#blog-count');
  const listEl = document.querySelector('#blog-list');
  const listEmptyEl = document.querySelector('#blog-list-empty');
  if (!sidebarEl || !toggleEl || !closeEl || !filterEl || !countEl || !listEl || !listEmptyEl) {
    return;
  }
  if (initializedSidebars.has(sidebarEl)) return;
  initializedSidebars.add(sidebarEl);

  sidebar = sidebarEl;
  sidebarToggle = toggleEl;
  blogFilter = filterEl;
  blogCount = countEl;
  blogListEmpty = listEmptyEl;

  toggleEl.addEventListener('click', () => {
    setSidebar(!sidebarOpen);
    if (sidebarOpen) {
      requestAnimationFrame(() => {
        blogFilter.focus();
        revealSelectedBlog();
      });
    }
  });

  closeEl.addEventListener('click', () => setSidebar(false, { returnFocus: true }));

  listen();

  const blogEntries = [...listEl.children].map((item) => ({
    item,
    key: item.dataset.blogKey || '',
  }));
  let filterFrame = 0;

  function applyBlogFilter() {
    filterFrame = 0;
    const raw = blogFilter.value.trim();
    const query = toSearchKey(raw);
    let shown = 0;

    for (const entry of blogEntries) {
      const match = !query || entry.key.includes(query);
      entry.item.hidden = !match;
      if (match) shown += 1;
    }

    const label = query
      ? `${NUMBER_FMT.format(shown)} of ${NUMBER_FMT.format(blogEntries.length)} blogs`
      : `${NUMBER_FMT.format(blogEntries.length)} blogs`;
    if (blogCount.textContent !== label) blogCount.textContent = label;
    blogListEmpty.hidden = shown !== 0;
  }

  function scheduleBlogFilter() {
    if (filterFrame) return;
    filterFrame = requestAnimationFrame(applyBlogFilter);
  }

  blogFilter.addEventListener('input', (event) => {
    if (!event.isComposing) scheduleBlogFilter();
  });
  blogFilter.addEventListener('compositionend', scheduleBlogFilter);
  blogFilter.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && blogFilter.value) {
      event.preventDefault();
      event.stopPropagation();
      blogFilter.value = '';
      applyBlogFilter();
    }
  });

  syncDrawerMode();
}
