import type { MinecraftLoader, ModrinthProject, Page } from './index.ts';

export type MinecraftContentKind = 'resourcepacks' | 'shaderpacks';

export function minecraftContentKind(value: unknown): MinecraftContentKind {
  if (value === 'resourcepacks' || value === 'shaderpacks') return value;
  throw new Error('Choose resource packs or shader packs.');
}

export type MinecraftContentFile = {
  name: string;
  bytes: number;
  enabled: boolean;
} & ({ owner: 'pack' } | { owner: 'local'; revision: string } | { owner: 'blocked'; reason: string });

export type MinecraftContentListing = { exists: boolean; files: MinecraftContentFile[] };

export type MinecraftContentPreview = {
  name: string;
  kind: MinecraftContentKind;
  bytes: number;
  files: number;
  sha256: string;
  format?: string;
};

export type MinecraftContentProject = ModrinthProject & { author: string; downloads: number };

export type MinecraftContentRelease = {
  id: string;
  title: string;
  version: string;
  channel: 'release' | 'beta' | 'alpha';
  publishedAt: string;
  loaders: string[];
  name: string;
  bytes: number;
};

export type MinecraftContentOnlinePreview = {
  instanceId: string;
  kind: MinecraftContentKind;
  gameVersion: string;
  loader: MinecraftLoader;
  loaderVersion?: string;
  destination: string;
  projectId: string;
  projectTitle: string;
  publisher: { username: string; id: string };
  release: MinecraftContentRelease;
  sha512: string;
  dependencies: {
    type: 'required' | 'optional' | 'embedded' | 'incompatible';
    projectId: string | null;
    versionId: string | null;
    fileName: string | null;
  }[];
};

export type MinecraftContentDesktopApi = {
  searchMinecraftContent(
    instanceId: string,
    kind: MinecraftContentKind,
    query: string,
    requestId: string,
    cursor?: string,
  ): Promise<Page<MinecraftContentProject> | null>;
  listMinecraftContentVersions(
    instanceId: string,
    kind: MinecraftContentKind,
    projectId: string,
    requestId: string,
    cursor?: string,
  ): Promise<Page<MinecraftContentRelease> | null>;
  previewOnlineMinecraftContent(
    instanceId: string,
    kind: MinecraftContentKind,
    projectId: string,
    versionId: string,
    requestId: string,
  ): Promise<(MinecraftContentOnlinePreview & { token: string }) | null>;
  readMinecraftContent(instanceId: string, kind: MinecraftContentKind): Promise<MinecraftContentListing>;
  previewMinecraftContent(
    instanceId: string,
    kind: MinecraftContentKind,
    requestId: string,
  ): Promise<(MinecraftContentPreview & { token: string }) | null>;
  importMinecraftContent(token: string): Promise<boolean>;
  cancelMinecraftContent(requestId: string): Promise<void>;
  setMinecraftContentEnabled(
    instanceId: string,
    kind: MinecraftContentKind,
    name: string,
    enabled: boolean,
    revision: string,
  ): Promise<void>;
  openMinecraftContentFolder(instanceId: string, kind: MinecraftContentKind): Promise<void>;
};
