import { maxUrlLength, parseLaunchLink } from './protocol';
import type { DesktopShell, ShellState } from './shell-bridge';

export function mountShell(root: HTMLElement, desktop: Omit<DesktopShell, 'onState'>) {
  const retry = root.querySelector<HTMLButtonElement>('#retry')!;
  const recovery = root.querySelector<HTMLElement>('#recovery')!;
  const title = recovery.querySelector('h1')!;
  const downloads = recovery.querySelector<HTMLButtonElement>('#downloads')!;
  const back = root.querySelector<HTMLButtonElement>('#back')!;
  const entry = root.querySelector<HTMLFormElement>('#link-entry')!;
  const link = root.querySelector<HTMLInputElement>('#link-url')!;
  const paste = root.querySelector<HTMLButtonElement>('#paste')!;
  const open = root.querySelector<HTMLButtonElement>('#open')!;
  const error = root.querySelector<HTMLElement>('#link-error')!;
  const cancel = () => void desktop.cancelLink();
  let webOrigin = '';

  function updateInput(event?: Event) {
    error.hidden = true;
    link.removeAttribute('aria-invalid');
    const value = link.value.trim();
    open.disabled = !value;
    const route = parseLaunchLink(value, webOrigin);
    if (event instanceof InputEvent && event.inputType === 'insertFromPaste') {
      if (value && !route) showError(value);
      else link.setSelectionRange(0, 0);
    }
    paste.hidden = Boolean(value);
    open.textContent = route ? ('chapter' in route ? 'Open chapter' : 'Open Subject') : 'Open';
  }

  back.addEventListener('click', () => void desktop.back());
  retry.addEventListener('click', () => void desktop.retry());
  downloads.addEventListener('click', () => void desktop.downloads?.());
  paste.addEventListener('click', () => {
    link.focus();
    link.select();
    void desktop.paste();
  });
  root.querySelector('#cancel')!.addEventListener('click', cancel);
  entry.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.isComposing) cancel();
  });
  link.addEventListener('paste', (event) => {
    if (!event.clipboardData?.getData('text/plain').trim()) {
      event.preventDefault();
      if (!link.value.trim()) showError('');
    }
  });
  link.addEventListener('input', updateInput);
  entry.addEventListener('submit', async (event) => {
    event.preventDefault();
    const value = link.value.trim();
    if (value && value.length <= maxUrlLength && (await desktop.openLink(value))) return;
    if (entry.hidden || value !== link.value.trim()) return;
    showError(value);
  });

  function showError(value: string) {
    error.textContent =
      value.length > maxUrlLength
        ? 'This link is too long. Copy a fresh link from REZICS.'
        : value
          ? 'This link isn’t supported. Copy a full Subject or chapter link from REZICS.'
          : 'Copy a REZICS link, then paste it here.';
    error.hidden = false;
    open.disabled = true;
    link.setAttribute('aria-invalid', 'true');
    link.focus();
    link.setSelectionRange(0, link.value.length, 'backward');
    link.scrollLeft = 0;
  }

  return (state: ShellState) => {
    webOrigin = state.webOrigin;
    const entering = entry.hidden && state.entry;
    recovery.hidden = state.entry || !state.recovery;
    title.textContent = `${state.workspace ?? 'REZICS'} couldn’t load`;
    downloads.hidden = !state.downloads || !desktop.downloads;
    entry.hidden = !state.entry;
    back.hidden = !state.canGoBack;
    if (!state.entry) {
      link.value = '';
      updateInput();
      if (state.recovery) retry.focus();
    } else if (entering) link.focus();
  };
}
