import type { OverlayFailure } from './desktop';

export const overlayRecovery = {
  missing: 'The Overlay executable is missing. Check the REZICS Library installation.',
  hotkey: 'Overlay could not register the shortcut. Choose another shortcut or retry.',
  'shortcut-mismatch': 'This Overlay build could not confirm the selected shortcut. Try Ctrl+Shift+Space.',
  webview2: 'Overlay could not start Microsoft Edge WebView2. Install or repair the runtime, then retry Overlay.',
  'webview2-startup': 'WebView2 could not initialize. Retry Overlay, then check the runtime if startup fails again.',
  startup: 'Overlay could not start. Retry Overlay or check the REZICS Library installation.',
  timeout: 'Overlay took too long to become ready. Retry Overlay while the game is running.',
  exited: 'Overlay stopped unexpectedly. Retry Overlay while the game is running.',
  session: 'Overlay could not attach to this game. Retry while the game is running.',
} satisfies Record<OverlayFailure, string>;
