import type { FabricModInfo, MinecraftLoader } from './index.ts';

export type MinecraftJarPlan = {
  fabric?: FabricModInfo;
  instanceId: string;
  instanceName: string;
  gameVersion: string;
  loader: Exclude<MinecraftLoader, 'vanilla'>;
  loaderVersion: string;
  sourceName: string;
  fileName: string;
  title: string;
  version: string;
  jarIds: string[];
  size: number;
  sha256: string;
  enabled: true;
  replaced?: {
    fileName: string;
    title: string;
    version: string;
    jarIds: string[];
    enabled: boolean;
    file: { size: number; sha256: string } | null;
  };
  conflicts: string[];
  uncheckedFiles: string[];
};

export type MinecraftJarReview = MinecraftJarPlan & { token: string };

export type MinecraftJarDesktopApi = {
  previewMinecraftJar(instanceId: string, requestId: string): Promise<MinecraftJarReview | null>;
  confirmMinecraftJar(instanceId: string, token: string, allowCode: boolean): Promise<boolean>;
  cancelMinecraftJar(requestId: string): Promise<boolean>;
};
