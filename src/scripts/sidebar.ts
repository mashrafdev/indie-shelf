import { formatNumber, localeOf, t, tn } from '../lib/i18n.ts';
import { blogSearchKey, matchesSearchKey, toSearchKey } from '../lib/search.ts';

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
// The directory list is a shared fragment (#66): the parsed <ul> node is
// cached per fragment URL in module state and re-appended after each
// ClientRouter swap, so navigations neither refetch nor re-parse it.
let blogList: HTMLElement | null = null;
let directorySlot: HTMLElement | null = null;
let directoryLoading: HTMLElement | null = null;
let directoryError: HTMLElement | null = null;
let blogEntries: Array<{ item: HTMLElement; key: string }> = [];
let directoryReady = false;
let currentFragmentUrl = '';
let filterFrame = 0;
const directoryCache = new Map<string, HTMLElement>();
const directoryRequests = new Map<string, Promise<HTMLElement>>();
// Crossing the compact breakpoint can drop focus to <body> before the
// matchMedia change listener runs (CSS hides the focused element first),
// so remember where focus last was inside the sidebar or on the toggle.
let lastSidebarFocus: HTMLElement | null = null;
let lastToggleFocus = false;

// Selection is derived from the URL after the directory is inserted
// (applyAriaCurrent), so this only has to keep the selected blog visible:
// when the compact drawer opens, and on wide screens after insert when
// no saved scroll position exists (#39). The scroll is an instant
// scrollTop adjustment of the nav container only, so it neither moves
// the page nor animates under reduced motion.
function revealSelectedBlog(): void {
  const selected = sidebar?.querySelector<HTMLElement>('.blog-link[aria-current="true"]');
  const nav = selected?.closest<HTMLElement>('.blog-nav');
  if (!nav || !selected) return;

  const navRect = nav.getBoundingClientRect();
  const selectedRect = selected.getBoundingClientRect();
  if (selectedRect.top >= navRect.top && selectedRect.bottom <= navRect.bottom) return;

  nav.scrollTop += selectedRect.top - navRect.top - (nav.clientHeight - selected.offsetHeight) / 2;
}

// A real scroll position wins over centering the selected blog. Zero keeps the
// reveal so the current blog stays visible on a fresh drawer open.
function restoreSavedNavScroll(): void {
  if (!savedNavScrollTop) return;
  const nav = currentNav();
  if (nav) nav.scrollTop = savedNavScrollTop;
}

function buildBlogEntries(): void {
  if (!blogList) {
    blogEntries = [];
    return;
  }
  blogEntries = [...blogList.children].map((item) => {
    const element = item as HTMLElement;
    const name = element.querySelector('.blog-name')?.textContent ?? '';
    return { item: element, key: blogSearchKey(name, element.dataset.host ?? '') };
  });
}

// aria-current is set from the live URL after insert (and on every swap),
// never mirrored in client state: the shared fragment cannot bake in a
// per-page selection.
function applyAriaCurrent(): void {
  if (!blogList) return;
  const normalize = (path: string): string => (path.endsWith('/') ? path : `${path}/`);
  const current = normalize(location.pathname);
  for (const link of blogList.querySelectorAll<HTMLAnchorElement>('.blog-link')) {
    if (normalize(new URL(link.href).pathname) === current) {
      link.setAttribute('aria-current', 'true');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

function applyBlogFilter(): void {
  filterFrame = 0;
  if (!directoryReady || !blogFilter || !blogCount || !blogListEmpty) return;
  const raw = blogFilter.value.trim();
  const query = toSearchKey(raw);
  let shown = 0;

  for (const entry of blogEntries) {
    const match = matchesSearchKey(entry.key, query);
    entry.item.hidden = !match;
    if (match) shown += 1;
  }

  const label = query
    ? tn(currentLocale(), 'sidebar.countFiltered', blogEntries.length, {
        shown: formatNumber(currentLocale(), shown),
      })
    : tn(currentLocale(), 'sidebar.countBlogs', blogEntries.length);
  if (blogCount.textContent !== label) blogCount.textContent = label;
  blogListEmpty.hidden = shown !== 0;
}

function scheduleBlogFilter(): void {
  if (filterFrame) return;
  filterFrame = requestAnimationFrame(applyBlogFilter);
}

function insertDirectory(node: HTMLElement): void {
  if (!directorySlot) return;
  directorySlot.replaceChildren(node);
  blogList = node;
  directoryReady = true;
  currentNav()?.removeAttribute('aria-busy');
  directoryLoading?.remove();
  directoryLoading = null;
  if (directoryError) directoryError.hidden = true;
  buildBlogEntries();
  applyAriaCurrent();
  // The filter input is fresh on every page, so applying it here resets
  // the filter on navigation exactly as a server-rendered list did.
  applyBlogFilter();
  restoreSavedNavScroll();
  // Wide screens show the directory immediately: reveal the selected
  // blog when no saved scroll position exists (#39). A saved position
  // (restored above) still wins.
  if (!compactQuery.matches && !savedNavScrollTop) {
    requestAnimationFrame(() => {
      if (!compactQuery.matches && !savedNavScrollTop) revealSelectedBlog();
    });
  }
  if (sidebarOpen) {
    requestAnimationFrame(() => {
      revealSelectedBlog();
      restoreSavedNavScroll();
    });
  }
}

function showDirectoryError(): void {
  currentNav()?.removeAttribute('aria-busy');
  directoryLoading?.remove();
  directoryLoading = null;
  if (directoryError) directoryError.hidden = false;
  if (blogListEmpty) blogListEmpty.hidden = true;
}

function fetchDirectory(url: string): Promise<HTMLElement> {
  const cached = directoryCache.get(url);
  if (cached) return Promise.resolve(cached);
  const pending = directoryRequests.get(url);
  if (pending) return pending;

  const request = (async (): Promise<HTMLElement> => {
    const response = await fetch(url, { headers: { Accept: 'text/html' } });
    if (!response.ok) throw new Error(`Directory fragment failed: ${response.status}`);
    const template = document.createElement('template');
    template.innerHTML = (await response.text()).trim();
    const list = template.content.querySelector<HTMLElement>('#blog-list');
    if (!list) throw new Error('Directory fragment has no blog list');
    directoryCache.set(url, list);
    return list;
  })();
  directoryRequests.set(url, request);
  // Failures are not cached: a later drawer intent (or navigation) retries.
  request.catch(() => {
    if (directoryRequests.get(url) === request) directoryRequests.delete(url);
  });
  return request;
}

// Desktop loads the fragment immediately; compact screens wait for the
// first drawer intent (toggle pointerdown/focus, falling back to the
// opening click) so mobile readers who never open the drawer never pay
// for the directory. Widening past the breakpoint also counts as intent.
function ensureDirectory(): void {
  if (directoryReady || !directorySlot || !currentFragmentUrl) return;
  const url = currentFragmentUrl;
  const cached = directoryCache.get(url);
  if (cached) {
    insertDirectory(cached);
    return;
  }
  if (directoryError) directoryError.hidden = true;
  void fetchDirectory(url)
    .then((node) => {
      if (currentFragmentUrl === url && directorySlot?.isConnected) insertDirectory(node);
    })
    .catch(() => {
      if (currentFragmentUrl === url && directorySlot?.isConnected) showDirectoryError();
    });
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

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

// Tabbable elements inside the sidebar in sequential-focus order: visible,
// enabled, and reachable by Tab. Filtered-out blog links (display: none)
// and the wide-layout close button drop out through the visibility check.
function sidebarFocusables(): HTMLElement[] {
  if (!sidebar) return [];
  const visible = [...sidebar.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
    (element) => {
      if (element.tabIndex < 0) return false;
      const style = getComputedStyle(element);
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        element.getClientRects().length > 0
      );
    },
  );
  // Positive tabindex values come first in ascending order; the stable
  // sort keeps DOM order for the rest, matching native Tab order.
  const rank = (element: HTMLElement) =>
    element.tabIndex > 0 ? element.tabIndex : Number.MAX_SAFE_INTEGER;
  return visible.sort((a, b) => rank(a) - rank(b));
}

function restoreSidebarFocus(target: HTMLElement | null): void {
  const focusables = sidebarFocusables();
  if (target && focusables.includes(target)) {
    target.focus();
    return;
  }
  focusables[0]?.focus();
}

// The sidebar is a complementary landmark on wide screens and a modal
// drawer on compact ones. It renders as a neutral <div> so both roles
// are legal on the element (ARIA in HTML allows only complementary on
// <aside>, never dialog); syncDrawerMode swaps the role with the mode.
function syncDrawerMode(): void {
  if (!sidebar || !sidebarToggle) return;

  const active = document.activeElement;
  const activeInSidebar = active instanceof HTMLElement && sidebar.contains(active) ? active : null;
  const trackedInSidebar =
    lastSidebarFocus && sidebar.contains(lastSidebarFocus) ? lastSidebarFocus : null;
  const focusInSidebar = activeInSidebar ?? (active === document.body ? trackedInSidebar : null);
  const focusOnToggle = active === sidebarToggle || (active === document.body && lastToggleFocus);

  if (compactQuery.matches) {
    if (!sidebar.hasAttribute('popover')) {
      sidebar.setAttribute('popover', 'manual');
      sidebar.setAttribute('role', 'dialog');
    }
    // The static sidebar just became a hidden drawer; keep keyboard users
    // on the toggle that reopens it instead of dropping focus to <body>.
    if (focusInSidebar) sidebarToggle.focus();
    return;
  }

  if (sidebar.matches(':popover-open')) sidebar.hidePopover();
  sidebarOpen = false;
  sidebar.removeAttribute('popover');
  sidebar.setAttribute('role', 'complementary');
  sidebar.removeAttribute('aria-modal');
  sidebarToggle.setAttribute('aria-expanded', 'false');
  setToggleLabel(t(currentLocale(), 'app.blogsToggle'));
  setPageInert(false);
  document.documentElement.classList.remove('drawer-open');

  // Hiding the popover (or the toggle) drops focus to <body>; put it back
  // on the element that had it, falling back to the first visible control
  // when that element only exists in the drawer (the close button).
  if (focusInSidebar) restoreSidebarFocus(focusInSidebar);
  else if (focusOnToggle) restoreSidebarFocus(blogFilter);

  // The static sidebar is visible now, so the directory is needed even if
  // the drawer was never opened while compact.
  ensureDirectory();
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
  setToggleLabel(t(currentLocale(), open ? 'app.blogsToggleHide' : 'app.blogsToggle'));
  if (!open && returnFocus) sidebarToggle.focus();
}

// Inert keeps the page behind the drawer out of the tab order, but
// sequential navigation does not wrap: Tab past the last control (or
// Shift+Tab before the first) would leak focus to <body> and the browser
// chrome while the modal drawer is still open. Wrap both ends, and pull
// focus that already escaped back to the filter, matching drawer open.
function trapTab(event: KeyboardEvent): void {
  const focusables = sidebarFocusables();
  if (!focusables.length) {
    event.preventDefault();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  const activeIndex = active instanceof HTMLElement ? focusables.indexOf(active) : -1;

  if (activeIndex === -1) {
    event.preventDefault();
    restoreSidebarFocus(blogFilter);
    return;
  }
  if (!event.shiftKey && activeIndex === focusables.length - 1) {
    event.preventDefault();
    first.focus();
  } else if (event.shiftKey && activeIndex === 0) {
    event.preventDefault();
    last.focus();
  }
  // Mid-cycle Tab needs no help: the inert page cannot take focus, so the
  // native order already stays inside the drawer.
}

function onKeydown(event: KeyboardEvent): void {
  if (!sidebarOpen) return;
  if (event.key === 'Tab') {
    trapTab(event);
    return;
  }
  if (event.key !== 'Escape') return;
  event.stopPropagation();
  setSidebar(false, { returnFocus: true });
}

function onFocusIn(event: FocusEvent): void {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (sidebar?.contains(target)) {
    lastSidebarFocus = target;
    lastToggleFocus = false;
  } else if (sidebarToggle && (target === sidebarToggle || sidebarToggle.contains(target))) {
    lastSidebarFocus = null;
    lastToggleFocus = true;
  } else if (target !== document.body) {
    lastSidebarFocus = null;
    lastToggleFocus = false;
  }
  // Focus landing on <body> keeps the tracked target: that is exactly the
  // state a breakpoint crossing leaves behind for syncDrawerMode to repair.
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
  document.addEventListener('focusin', onFocusIn);
  compactQuery.addEventListener('change', syncDrawerMode);
}

export function initSidebar(): void {
  const sidebarEl = document.querySelector<HTMLElement>('#blog-sidebar');
  const toggleEl = document.querySelector<HTMLElement>('#sidebar-toggle');
  const closeEl = document.querySelector<HTMLElement>('#sidebar-close');
  const filterEl = document.querySelector<HTMLInputElement>('#blog-filter');
  const countEl = document.querySelector<HTMLElement>('#blog-count');
  const listEl = document.querySelector<HTMLElement>('#blog-list');
  const slotEl = document.querySelector<HTMLElement>('#blog-directory-slot');
  const listEmptyEl = document.querySelector<HTMLElement>('#blog-list-empty');
  if (
    !sidebarEl ||
    !toggleEl ||
    !closeEl ||
    !filterEl ||
    !countEl ||
    !listEmptyEl ||
    (!listEl && !slotEl)
  ) {
    return;
  }
  if (initializedSidebars.has(sidebarEl)) return;
  initializedSidebars.add(sidebarEl);

  sidebar = sidebarEl;
  sidebarToggle = toggleEl;
  blogFilter = filterEl;
  blogCount = countEl;
  blogListEmpty = listEmptyEl;
  blogList = listEl;
  directorySlot = slotEl;
  directoryLoading = document.querySelector<HTMLElement>('#blog-list-loading');
  directoryError = document.querySelector<HTMLElement>('#blog-list-error');
  blogEntries = [];
  directoryReady = false;
  currentFragmentUrl = sidebarEl.dataset.fragmentUrl ?? '';
  filterFrame = 0;
  // A swapped-in body means the tracked focus target belonged to the old
  // page; the initial sync must not resurrect it on the new one.
  lastSidebarFocus = null;
  lastToggleFocus = false;

  // First drawer intent starts the fragment fetch; the click handler is
  // the fallback for keyboard activation without a pointerdown.
  toggleEl.addEventListener('pointerdown', ensureDirectory);
  toggleEl.addEventListener('focus', ensureDirectory);
  toggleEl.addEventListener('click', () => {
    ensureDirectory();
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

  const navEl = sidebarEl.querySelector<HTMLElement>('.blog-nav');
  if (navEl) {
    navEl.addEventListener(
      'scroll',
      () => {
        savedNavScrollTop = navEl.scrollTop;
      },
      { passive: true },
    );
  }

  blogFilter.addEventListener('focus', ensureDirectory);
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

  // Only now may the compact CSS hide the directory behind the drawer: the
  // toggle is bound and the popover mode is synced. Before this point (slow
  // or failed bundle, or this step throwing) the sidebar stays reachable as
  // the static no-JS block. The router swaps <html> attributes, so this is
  // re-added on every page load.
  document.documentElement.classList.add('js-ready');

  if (listEl) {
    // Directory page: the list is server-rendered, so it is ready now.
    directoryReady = true;
    buildBlogEntries();
    applyAriaCurrent();
    applyBlogFilter();
    restoreSavedNavScroll();
    if (!compactQuery.matches && !savedNavScrollTop) {
      requestAnimationFrame(() => {
        if (!compactQuery.matches && !savedNavScrollTop) revealSelectedBlog();
      });
    }
  } else if (!compactQuery.matches) {
    // Wide screens show the sidebar immediately, so fetch on load. The
    // cached-node path inside ensureDirectory makes ClientRouter swaps
    // re-append the parsed list synchronously.
    ensureDirectory();
  }
}
