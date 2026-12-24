import type { DesktopShell } from './shell-bridge';
import { mountShell } from './shell-view';

declare global {
  interface Window {
    desktopShell: DesktopShell;
  }
}

window.desktopShell.onState(mountShell(document.body, window.desktopShell));
