import { formatNumber, localeOf, t, tn } from '../lib/i18n.ts';
import { toSearchKey } from '../lib/search.ts';

const compactQuery = window.matchMedia('(max-width: 64em)');

const currentLocale = () => localeOf(document.documentElement.lang);

const initializedSidebars = new WeakSet<Element>();
let sidebar: HTMLElement | null = null;
let sidebarToggle: HTMLElement | null = null;
let blogFilter: HTMLInputElement | null = null;
let blogCount: HTMLElement | null = null;
let blogListEmpty: HTMLElement | null = null;
let sidebarOpen = false;
let listening = false;
let savedNavScrollTop = 0;

// Selection comes from the server-rendered aria-current, so this only has to
// keep the selected blog visible when the drawer opens.
function revealSelectedBlog(): void {
  const selected = sidebar?.querySelector<HTMLElement>(
    '.blog-link[aria-current="true"]'
  );
  const nav = selected?.closest<HTMLElement>('.blog-nav');
  if (!nav || !selected) return;

  const navRect = nav.getBoundingClientRect();
  const selectedRect = selected.getBoundingClientRect();
  if (selectedRect.top >= navRect.top && selectedRect.bottom <= navRect.bottom) return;

  nav.scrollTop +=
    selectedRect.top - navRect.top - (nav.clientHeight - selected.offsetHeight) / 2;
}

// A real scroll position wins over centering the selected blog. Zero keeps the
// reveal so the current blog stays visible on a fresh drawer open.
function restoreSavedNavScroll(): void {
  if (!savedNavScrollTop) return;
  const nav = currentNav();
  if (nav) nav.scrollTop = savedNavScrollTop;
}

export function closeSidebar(): void {
  setSidebar(false);
}

function currentNav(): HTMLElement | null {
  return sidebar?.querySelector<HTMLElement>('.blog-nav') ?? null;
}

// The router replaces <body>, so save the shared blog list position and close
// the old drawer before it is swapped out.
document.addEventListener('astro:before-swap', () => {
  const nav = currentNav();
  // A closed compact drawer is display: none and reports 0; keep the value
  // tracked while it was open instead of overwriting it.
  if (nav?.scrollTop) savedNavScrollTop = nav.scrollTop;
  if (sidebarOpen) closeSidebar();
});

// On wide screens the new list is already visible, so restore immediately.
// On compact screens it is display: none and the value would be ignored;
// setSidebar() applies it after showPopover() instead.
document.addEventListener('astro:after-swap', () => {
  const nav = document.querySelector<HTMLElement>('.blog-nav');
  if (nav) nav.scrollTop = savedNavScrollTop;
});

// While the drawer is open, everything outside it is inert so the rest
// of the page cannot be scrolled or focused behind the backdrop.
function setPageInert(inert: boolean): void {
  let node: HTMLElement | null = sidebar;
  while (node && node.parentElement && node !== document.body) {
    const parent = node.parentElement;
    for (const sibling of parent.children) {
      if (sibling !== node) (sibling as HTMLElement).inert = inert;
    }
    node = parent;
  }
}

// The same <aside> is a static sidebar on wide screens. Only make it a
// popover dialog while the compact layout is active, and hand its role
// back to the surrounding landmark when it is no longer a drawer.
function syncDrawerMode(): void {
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
  setToggleLabel(t(currentLocale(), 'app.blogsToggle'));
  setPageInert(false);
  document.documentElement.classList.remove('drawer-open');
}

function setToggleLabel(label: string): void {
  const text = sidebarToggle?.querySelector<HTMLElement>('.sidebar-toggle-text');
  if (text) text.textContent = label;
}

function setSidebar(open: boolean, { returnFocus = false } = {}): void {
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
  setToggleLabel(
    t(currentLocale(), open ? 'app.blogsToggleHide' : 'app.blogsToggle')
  );
  if (!open && returnFocus) sidebarToggle.focus();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !sidebarOpen) return;
  event.stopPropagation();
  setSidebar(false, { returnFocus: true });
}

function onDocumentClick(event: MouseEvent): void {
  if (!sidebarOpen || !sidebar || !sidebarToggle) return;
  if (event.target instanceof Node && sidebarToggle.contains(event.target)) return;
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
function listen(): void {
  if (listening) return;
  listening = true;

  document.addEventListener('keydown', onKeydown);
  document.addEventListener('click', onDocumentClick);
  compactQuery.addEventListener('change', syncDrawerMode);
}

export function initSidebar(): void {
  const sidebarEl = document.querySelector<HTMLElement>('#blog-sidebar');
  const toggleEl = document.querySelector<HTMLElement>('#sidebar-toggle');
  const closeEl = document.querySelector<HTMLElement>('#sidebar-close');
  const filterEl = document.querySelector<HTMLInputElement>('#blog-filter');
  const countEl = document.querySelector<HTMLElement>('#blog-count');
  const listEl = document.querySelector<HTMLElement>('#blog-list');
  const listEmptyEl = document.querySelector<HTMLElement>('#blog-list-empty');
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
        blogFilter?.focus();
        revealSelectedBlog();
        restoreSavedNavScroll();
      });
    }
  });

  closeEl.addEventListener('click', () => setSidebar(false, { returnFocus: true }));

  listen();

  const navEl = listEl.closest<HTMLElement>('.blog-nav');
  if (navEl) {
    navEl.addEventListener(
      'scroll',
      () => {
        savedNavScrollTop = navEl.scrollTop;
      },
      { passive: true }
    );
  }

  const blogEntries = [...listEl.children].map((item) => ({
    item: item as HTMLElement,
    key: (item as HTMLElement).dataset.blogKey || '',
  }));
  let filterFrame = 0;

  function applyBlogFilter(): void {
    filterFrame = 0;
    if (!blogFilter || !blogCount || !blogListEmpty) return;
    const raw = blogFilter.value.trim();
    const query = toSearchKey(raw);
    let shown = 0;

    for (const entry of blogEntries) {
      const match = !query || entry.key.includes(query);
      entry.item.hidden = !match;
      if (match) shown += 1;
    }

    const label = query
      ? t(currentLocale(), 'sidebar.countFiltered', {
          shown: formatNumber(currentLocale(), shown),
          total: formatNumber(currentLocale(), blogEntries.length),
        })
      : tn(currentLocale(), 'sidebar.countBlogs', blogEntries.length);
    if (blogCount.textContent !== label) blogCount.textContent = label;
    blogListEmpty.hidden = shown !== 0;
  }

  function scheduleBlogFilter(): void {
    if (filterFrame) return;
    filterFrame = requestAnimationFrame(applyBlogFilter);
  }

  blogFilter.addEventListener('input', (event) => {
    if (!event.isComposing) scheduleBlogFilter();
  });
  blogFilter.addEventListener('compositionend', scheduleBlogFilter);
  blogFilter.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (!blogFilter) return;
    if (event.key === 'Escape' && blogFilter.value) {
      event.preventDefault();
      event.stopPropagation();
      blogFilter.value = '';
      applyBlogFilter();
    }
  });

  syncDrawerMode();
}
