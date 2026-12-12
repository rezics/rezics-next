export type MinecraftModelProvider = {
  id: string;
  title: string;
  modId: string;
  folder: string;
  format: 'ysm' | 'zip';
  revision?: string;
};

const protectedPart =
  /^(?:auth|private|builtin|cache|export|credentials?|secret|token|session|password|login|yes_steve_model)|^(?:con|prn|aux|nul|com\d|lpt\d)$/u;

/** A contributed data ZIP provider can only own a dedicated subfolder of its own mod configuration. */
export function isMinecraftModelScope(modId: string, folder: string): boolean {
  if (
    typeof modId !== 'string' ||
    typeof folder !== 'string' ||
    folder.length > 180 ||
    !/^[a-z][a-z0-9_-]{1,63}$/u.test(modId)
  )
    return false;
  const [root, mod, ...parts] = folder.split('/');
  return (
    root === 'config' &&
    mod === modId &&
    parts.length > 0 &&
    parts.length <= 4 &&
    [modId, ...parts].every((part) => /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(part) && !protectedPart.test(part))
  );
}

export type MinecraftModelMod = { name: string; version: string; enabled: boolean };
export type MinecraftModelFile = {
  name: string;
  modelId: string;
  format: 'ysm' | 'zip' | 'folder';
  enabled: boolean;
  bytes?: number;
} & ({ owner: 'local'; revision: string } | { owner: 'folder' | 'pack' } | { owner: 'blocked'; reason: string });

export type MinecraftModelsListing = {
  provider: MinecraftModelProvider;
  exists: boolean;
  files: MinecraftModelFile[];
  mods: MinecraftModelMod[];
};

export type MinecraftModelToggle = { name: string; revision: string; enabled: boolean };
export type MinecraftModelPreview = {
  action: 'import' | 'enable' | 'disable';
  provider: MinecraftModelProvider;
  mod: MinecraftModelMod;
  name: string;
  modelId: string;
  format: 'ysm' | 'zip';
  bytes: number;
  sha256: string;
  entries?: number;
  title?: string;
  authors?: string[];
};

export type MinecraftModelsDesktopApi = {
  readMinecraftModels(instanceId: string, providerId?: string): Promise<MinecraftModelsListing>;
  previewMinecraftModel(
    instanceId: string,
    providerId: string,
    requestId: string,
    change?: MinecraftModelToggle,
  ): Promise<(MinecraftModelPreview & { token: string }) | null>;
  importMinecraftModel(token: string): Promise<boolean>;
  cancelMinecraftModel(requestId: string): Promise<void>;
  setMinecraftModelEnabled(token: string): Promise<boolean>;
  openMinecraftModelsFolder(instanceId: string, providerId: string): Promise<void>;
};
