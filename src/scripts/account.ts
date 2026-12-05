let listening = false;

function currentSwitcher(): HTMLDetailsElement | null {
  return document.querySelector<HTMLDetailsElement>('#account-switch');
}

function closeSwitcher(switcher: HTMLDetailsElement, returnFocus = false): void {
  switcher.open = false;
  if (returnFocus) switcher.querySelector<HTMLElement>('summary')?.focus();
}

function listen(): void {
  if (listening) return;
  listening = true;

  // <details> handles the toggle and keyboard focus natively. These listeners
  // only add the two gestures the native element lacks: light dismiss and
  // Escape. The router replaces <body>, so resolve the switcher per event.
  document.addEventListener('click', (event) => {
    const switcher = currentSwitcher();
    if (!switcher?.open) return;
    if (event.target instanceof Node && switcher.contains(event.target)) return;
    closeSwitcher(switcher);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' && event.key !== 'Esc') return;
    const switcher = currentSwitcher();
    if (!switcher?.open) return;
    event.preventDefault();
    closeSwitcher(switcher, true);
  });
}

export function initAccount(): void {
  listen();
}
