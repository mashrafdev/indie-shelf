let listening = false;

/**
 * Remove images that already failed before this bundle ran. An image that
 * finished loading with no intrinsic size is a failure candidate, but
 * viewBox-only SVGs can report `naturalWidth === 0` after a successful
 * load in some engines, so `decode()` separates real failures from that
 * quirk before anything is removed.
 */
function sweepBrokenImages(): void {
  for (const img of document.querySelectorAll('img')) {
    if (!img.complete || img.naturalWidth !== 0 || !img.getAttribute('src')) continue;
    img.decode().catch(() => img.remove());
  }
}

/**
 * Single owner of broken-image cleanup for the whole page: one delegated
 * capture-phase listener (image `error` events do not bubble) plus the
 * init sweep. This replaces the inline `onerror` attributes so the CSP
 * can deny inline handlers.
 */
export function initImages(): void {
  if (!listening) {
    listening = true;
    document.addEventListener(
      'error',
      (event) => {
        if (event.target instanceof HTMLImageElement) event.target.remove();
      },
      true,
    );
  }
  sweepBrokenImages();
}
