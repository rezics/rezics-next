import type { Instance, MinecraftSelection } from './index.ts';

export type MinecraftFolderItem = {
  kind: 'world' | 'mod' | 'config' | 'resourcepack';
  name: string;
  worldVersion?: string;
  files: { path: string; bytes: number; sha256: string }[];
};

export function minecraftFolderDestination(path: string) {
  return path.startsWith('mods/') && path.endsWith('.jar') ? path + '.disabled' : path;
}

export type MinecraftFolderPreview = {
  layout: 'prism' | 'version' | 'manual';
  name: string;
  selection?: MinecraftSelection;
  items: MinecraftFolderItem[];
  skipped: number;
  revision: string;
};

export type MinecraftFolderChoice = {
  name: string;
  selection: MinecraftSelection;
  items: number[];
  confirmNewerWorlds: boolean;
  allowCatalogue: boolean;
};

export type MinecraftFolderDesktopApi = {
  previewMinecraftFolder(request: string): Promise<(MinecraftFolderPreview & { token: string }) | null>;
  importMinecraftFolder(token: string, choice: MinecraftFolderChoice): Promise<Instance | null>;
  cancelMinecraftFolder(request: string): Promise<void>;
};
