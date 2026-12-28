import { nativeWords } from './native-words';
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
  let words = nativeWords.en;
  const languageRoot = root === document.body ? document.documentElement : root;

  function actionLabel(route: ReturnType<typeof parseLaunchLink>) {
    return route ? ('chapter' in route ? words.openChapter : words.openSubject) : words.open;
  }

  function errorLabel(value: string) {
    return value.length > maxUrlLength ? words.tooLong : value ? words.invalidLink : words.emptyLink;
  }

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
    open.textContent = actionLabel(route);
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
    error.textContent = errorLabel(value);
    error.hidden = false;
    open.disabled = true;
    link.setAttribute('aria-invalid', 'true');
    link.focus();
    link.setSelectionRange(0, link.value.length, 'backward');
    link.scrollLeft = 0;
  }

  return (state: ShellState) => {
    webOrigin = state.webOrigin;
    const locale = state.locale ?? 'en';
    // A navigation can finish behind the open form. Keep the input, selection and validation state.
    if (languageRoot.lang !== locale || words !== nativeWords[locale]) {
      languageRoot.lang = locale;
      words = nativeWords[locale];
      entry.querySelector('label')!.textContent = words.linkTitle;
      entry.querySelector('#hint')!.textContent = words.linkHint;
      entry.querySelector('#cancel')!.textContent = words.cancel;
      paste.textContent = words.paste;
      if (state.entry) open.textContent = actionLabel(parseLaunchLink(link.value.trim(), webOrigin));
      if (!error.hidden) error.textContent = errorLabel(link.value.trim());
      recovery.querySelector('p')!.textContent = words.connection;
      retry.textContent = words.retry;
      back.textContent = words.goBack;
      downloads.textContent = words.downloads;
    }
    const entering = entry.hidden && state.entry;
    const recovering = recovery.hidden && !state.entry && state.recovery;
    recovery.hidden = state.entry || !state.recovery;
    title.textContent = words.failed(state.workspace ?? 'REZICS');
    downloads.hidden = !state.downloads || !desktop.downloads;
    entry.hidden = !state.entry;
    back.hidden = !state.canGoBack;
    if (!state.entry) {
      link.value = '';
      updateInput();
      if (recovering) retry.focus();
    } else if (entering) link.focus();
  };
}
