import { app, BrowserWindow, dialog, type WebContents } from 'electron';

/** Let the focused page decide first. A cancelled quit must leave the other windows alone. */
export function webWindowDepartures() {
  const windows = new Set<BrowserWindow>();
  let quitting: BrowserWindow | undefined;

  function closeNext() {
    const focused = BrowserWindow.getFocusedWindow();
    quitting = focused && windows.has(focused) ? focused : windows.values().next().value;
    if (quitting) quitting.close();
    else app.quit();
  }

  app.on('before-quit', (event) => {
    if (!windows.size) return;
    event.preventDefault();
    if (!quitting) closeNext();
  });

  return (window: BrowserWindow, contents: WebContents, stayed?: () => void, reading?: () => boolean) => {
    windows.add(window);
    let closing = false;
    window.once('closed', () => {
      windows.delete(window);
      if (quitting === window) setImmediate(closeNext);
    });

    contents.on('will-prevent-unload', (event) => {
      if (window.isDestroyed()) return;
      if (window.isMinimized()) window.restore();
      window.focus();
      const behindReader = reading?.();
      const choice = dialog.showMessageBoxSync(window, {
        type: 'warning',
        message: behindReader ? 'Leave the Web page behind this reader?' : 'Leave this page?',
        detail: behindReader
          ? 'Unsaved changes may be lost. Stay keeps both pages open. Use Back to return to your Web page.'
          : 'Unsaved changes may be lost. Stay to check your work before leaving.',
        buttons: ['Stay', 'Leave'],
        defaultId: 0,
        cancelId: 0,
      });
      if (window.isDestroyed()) return;
      window.focus();
      // Electron keeps the page unless the host explicitly overrides its veto.
      if (choice === 1) return event.preventDefault();
      closing = false;
      if (quitting === window) quitting = undefined;
      if (stayed) stayed();
      else if (!contents.isDestroyed()) contents.focus();
    });

    // Independent Web windows already dispatch beforeunload. The shell's child view
    // has a separate lifetime and must finish its own close before its parent.
    if (contents === window.webContents) return;
    window.on('close', (event) => {
      if (contents.isDestroyed()) return;
      event.preventDefault();
      if (closing) return;
      closing = true;
      contents.close({ waitForBeforeUnload: true });
    });
    contents.once('destroyed', () => {
      if (closing && !window.isDestroyed()) window.close();
    });
  };
}
