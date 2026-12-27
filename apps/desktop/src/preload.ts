import { contextBridge, ipcRenderer } from 'electron';
import {
  backChannel,
  cancelLinkChannel,
  downloadsChannel,
  openLinkChannel,
  pasteChannel,
  retryChannel,
  shellStateChannel,
  type DesktopShell,
  type ShellState,
} from './shell-bridge';

const desktop: DesktopShell = {
  back: () => ipcRenderer.invoke(backChannel),
  retry: () => ipcRenderer.invoke(retryChannel),
  downloads: () => ipcRenderer.invoke(downloadsChannel),
  paste: () => ipcRenderer.invoke(pasteChannel),
  openLink: (link) => ipcRenderer.invoke(openLinkChannel, link),
  cancelLink: () => ipcRenderer.invoke(cancelLinkChannel),
  onState: (listener) => {
    ipcRenderer.on(shellStateChannel, (_event, state: ShellState) => listener(state));
  },
};

contextBridge.exposeInMainWorld('desktopShell', desktop);
