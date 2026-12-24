import { maxUrlLength } from './protocol';
import type { DesktopShell } from './shell-bridge';

declare global {
  interface Window {
    desktopShell: DesktopShell;
  }
}

const retry = document.querySelector<HTMLButtonElement>('#retry')!;
const recovery = document.querySelector<HTMLElement>('#recovery')!;
const back = document.querySelector<HTMLElement>('#back')!;
const entry = document.querySelector<HTMLFormElement>('#link-entry')!;
const link = document.querySelector<HTMLInputElement>('#link-url')!;
const error = document.querySelector<HTMLElement>('#link-error')!;
const cancel = () => void window.desktopShell.cancelLink();

function clearError() {
  error.hidden = true;
  link.removeAttribute('aria-invalid');
}

window.desktopShell.onState((state) => {
  const entering = entry.hidden && state.entry;
  recovery.hidden = state.entry || !state.recovery;
  entry.hidden = !state.entry;
  back.hidden = !state.canGoBack;
  if (!state.entry) {
    link.value = '';
    clearError();
    if (state.recovery) retry.focus();
  } else if (entering) link.focus();
});

back.addEventListener('click', () => void window.desktopShell.back());
retry.addEventListener('click', () => void window.desktopShell.retry());
document.querySelector('#cancel')?.addEventListener('click', cancel);
entry.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !event.isComposing) cancel();
});
link.addEventListener('input', clearError);
entry.addEventListener('submit', async (event) => {
  event.preventDefault();
  const value = link.value.trim();
  if (value && value.length <= maxUrlLength && (await window.desktopShell.openLink(value))) return;
  if (entry.hidden || value !== link.value.trim()) return;
  error.textContent =
    value.length > maxUrlLength
      ? 'This link is too long. Copy a fresh link from REZICS.'
      : value
        ? 'Copy the full link from the REZICS Subject page or chapter reader.'
        : 'Paste a link first.';
  error.hidden = false;
  link.setAttribute('aria-invalid', 'true');
  link.focus();
  link.setSelectionRange(0, link.value.length, 'backward');
});
