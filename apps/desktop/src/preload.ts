import { contextBridge, ipcRenderer } from 'electron';
import {
  cancelSubjectChannel,
  openSubjectChannel,
  retryChannel,
  showSubjectEntryChannel,
  type DesktopShell,
} from './shell-bridge';

const desktop: DesktopShell = {
  retry: () => ipcRenderer.invoke(retryChannel),
  openSubject: (link) => ipcRenderer.invoke(openSubjectChannel, link),
  cancelSubject: () => ipcRenderer.invoke(cancelSubjectChannel),
  onSubjectEntry: (listener) => {
    ipcRenderer.on(showSubjectEntryChannel, (_event, visible: boolean) => listener(visible));
  },
};

contextBridge.exposeInMainWorld('desktopShell', desktop);
