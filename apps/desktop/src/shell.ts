import type { DesktopShell } from './shell-bridge';

declare global {
  interface Window {
    desktopShell: DesktopShell;
  }
}

document.querySelector('#retry')?.addEventListener('click', () => void window.desktopShell.retry());

const recovery = document.querySelector<HTMLElement>('#recovery')!;
const entry = document.querySelector<HTMLFormElement>('#subject-entry')!;
const link = document.querySelector<HTMLInputElement>('#subject-url')!;
const error = document.querySelector<HTMLElement>('#subject-error')!;
const cancel = () => void window.desktopShell.cancelSubject();

window.desktopShell.onSubjectEntry((visible) => {
  recovery.hidden = visible;
  entry.hidden = !visible;
  error.hidden = true;
  if (visible) {
    link.value = '';
    link.focus();
  }
});

document.querySelector('#cancel')?.addEventListener('click', cancel);
entry.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') cancel();
});
entry.addEventListener('submit', (event) => {
  event.preventDefault();
  void window.desktopShell.openSubject(link.value.trim()).then((opened) => {
    error.hidden = opened;
    if (!opened) link.focus();
  });
});
