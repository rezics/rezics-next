import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopApi, DesktopRpc, RpcResult } from '../shared/desktop';
import { desktopCommands } from '../shared/desktop-commands';
import {
  automaticBackupChannel,
  extensionActivityChannel,
  extensionsChangedChannel,
  footprintRecordingChangedChannel,
  installedChangedChannel,
  launchReportChangedChannel,
  minecraftDownloadSourceChannel,
  minecraftPreparationChannel,
  minecraftSignInChannel,
  modFolderChangedChannel,
  overlayPreferencesChannel,
  overlayStatusChannel,
  gameVerificationProgressChannel,
  packageInstallProgressChannel,
  windowPickerLocaleChannel,
  releaseActivationChannel,
  rezicsDeviceChannel,
  rpcChannel,
  saveHistoryChangedChannel,
  sessionChannel,
  tasksChannel,
} from '../shared/desktop';

async function call<K extends keyof DesktopRpc>(
  method: K,
  ...args: Parameters<DesktopRpc[K]>
): Promise<Awaited<ReturnType<DesktopRpc[K]>>> {
  const result: RpcResult<Awaited<ReturnType<DesktopRpc[K]>>> = await ipcRenderer.invoke(rpcChannel, method, ...args);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

const commands = Object.fromEntries(
  desktopCommands.map((command) => [
    command,
    (...args: Parameters<DesktopRpc[typeof command]>) => call(command, ...args),
  ]),
) as DesktopRpc;

const api: DesktopApi = {
  ...commands,
  onTasksChanged(listener) {
    const receive = (_event: Electron.IpcRendererEvent, ...value: Parameters<typeof listener>) => listener(...value);
    ipcRenderer.on(tasksChannel, receive);
    return () => ipcRenderer.removeListener(tasksChannel, receive);
  },
  onRezicsDeviceChanged(listener) {
    const receive = () => listener();
    ipcRenderer.on(rezicsDeviceChannel, receive);
    return () => ipcRenderer.removeListener(rezicsDeviceChannel, receive);
  },
  onSession: (listener) => {
    const receive = (_event: Electron.IpcRendererEvent, value: Parameters<typeof listener>[0]) => listener(value);
    ipcRenderer.on(sessionChannel, receive);
    return () => ipcRenderer.removeListener(sessionChannel, receive);
  },
  onOverlayStatus(listener) {
    const receive = (_event: Electron.IpcRendererEvent, value: Parameters<typeof listener>[0]) => listener(value);
    ipcRenderer.on(overlayStatusChannel, receive);
    return () => ipcRenderer.removeListener(overlayStatusChannel, receive);
  },
  onOverlayPreferences(listener) {
    const receive = (_event: Electron.IpcRendererEvent, value: Parameters<typeof listener>[0]) => listener(value);
    ipcRenderer.on(overlayPreferencesChannel, receive);
    return () => ipcRenderer.removeListener(overlayPreferencesChannel, receive);
  },
  onMinecraftSignInChanged(listener) {
    const receive = () => listener();
    ipcRenderer.on(minecraftSignInChannel, receive);
    return () => ipcRenderer.removeListener(minecraftSignInChannel, receive);
  },
  onMinecraftDownloadSourceChanged(listener) {
    const receive = () => listener();
    ipcRenderer.on(minecraftDownloadSourceChannel, receive);
    return () => ipcRenderer.removeListener(minecraftDownloadSourceChannel, receive);
  },
  onMinecraftPreparation(listener) {
    const receive = (_event: Electron.IpcRendererEvent, value: Parameters<typeof listener>[0]) => listener(value);
    ipcRenderer.on(minecraftPreparationChannel, receive);
    return () => ipcRenderer.removeListener(minecraftPreparationChannel, receive);
  },
  onGameVerificationProgress(listener) {
    const receive = (_event: Electron.IpcRendererEvent, ...value: Parameters<typeof listener>) => listener(...value);
    ipcRenderer.on(gameVerificationProgressChannel, receive);
    return () => ipcRenderer.removeListener(gameVerificationProgressChannel, receive);
  },
  onPackageInstallProgress(listener) {
    const receive = (_event: Electron.IpcRendererEvent, ...value: Parameters<typeof listener>) => listener(...value);
    ipcRenderer.on(packageInstallProgressChannel, receive);
    return () => ipcRenderer.removeListener(packageInstallProgressChannel, receive);
  },
  onAutomaticBackup(listener) {
    const receive = (_event: Electron.IpcRendererEvent, ...value: Parameters<typeof listener>) => listener(...value);
    ipcRenderer.on(automaticBackupChannel, receive);
    return () => ipcRenderer.removeListener(automaticBackupChannel, receive);
  },
  onLaunchReportChanged(listener) {
    const receive = (_event: Electron.IpcRendererEvent, instanceId: string) => listener(instanceId);
    ipcRenderer.on(launchReportChangedChannel, receive);
    return () => ipcRenderer.removeListener(launchReportChangedChannel, receive);
  },
  onReleaseActivation(listener) {
    let received = 0;
    const receive = (
      _event: Electron.IpcRendererEvent,
      sequence: number,
      activation: Parameters<typeof listener>[0],
    ) => {
      if (sequence <= received) return;
      listener(activation);
      received = sequence;
      ipcRenderer.send(releaseActivationChannel, sequence);
    };
    ipcRenderer.on(releaseActivationChannel, receive);
    ipcRenderer.send(releaseActivationChannel);
    return () => ipcRenderer.removeListener(releaseActivationChannel, receive);
  },
  onInstalledChanged(listener) {
    const receive = (_event: Electron.IpcRendererEvent, archivedInstanceIds?: readonly string[]) =>
      listener(archivedInstanceIds);
    ipcRenderer.on(installedChangedChannel, receive);
    return () => ipcRenderer.removeListener(installedChangedChannel, receive);
  },
  onSaveHistoryChanged(listener) {
    const receive = (_event: Electron.IpcRendererEvent, instanceId: string) => listener(instanceId);
    ipcRenderer.on(saveHistoryChangedChannel, receive);
    return () => ipcRenderer.removeListener(saveHistoryChangedChannel, receive);
  },
  onModFolderChanged(listener) {
    const receive = (_event: Electron.IpcRendererEvent, instanceId: string) => listener(instanceId);
    ipcRenderer.on(modFolderChangedChannel, receive);
    return () => ipcRenderer.removeListener(modFolderChangedChannel, receive);
  },
  onExtensionActivityChanged(listener) {
    const receive = () => listener();
    ipcRenderer.on(extensionActivityChannel, receive);
    return () => ipcRenderer.removeListener(extensionActivityChannel, receive);
  },
  onExtensionsChanged(listener) {
    const receive = () => listener();
    ipcRenderer.on(extensionsChangedChannel, receive);
    return () => ipcRenderer.removeListener(extensionsChangedChannel, receive);
  },
  onFootprintRecordingChanged(listener) {
    const receive = () => listener();
    ipcRenderer.on(footprintRecordingChangedChannel, receive);
    return () => ipcRenderer.removeListener(footprintRecordingChangedChannel, receive);
  },
};
contextBridge.exposeInMainWorld('library', api);

// The isolated renderer owns the active UI language, including temporary overrides.
window.addEventListener(
  'DOMContentLoaded',
  () => {
    const root = document.documentElement;
    const changed = () => ipcRenderer.send(windowPickerLocaleChannel, root.lang);
    new MutationObserver(changed).observe(root, { attributes: true, attributeFilter: ['lang'] });
    changed();
  },
  { once: true },
);
