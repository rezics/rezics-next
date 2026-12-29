// Portable author types. The host never imports this module or the author's build script.
export type Mod = { name: string; enabled: boolean };
export type Settings = Record<string, boolean>;
export type Command = (input: {
  argument: string;
  settings: Settings;
  instance?: { name: string; kind: string; minecraft?: { version: string; loader: string } };
}) => string;
export type Loader = (input: { files: string[]; state: string; settings: Settings; mods?: Mod[] }) => Mod[] | string;

// Pass a self-contained arrow function. Only its JavaScript source travels to the guest.
export function command(provider: Command): string {
  return provider.toString();
}

export function loader(provider: Loader): string {
  return provider.toString();
}

// A package requirement belongs at the top level of the manifest. Supply companion files separately.
export type ExtensionDependency = {
  id: string;
  version: string;
  optional?: boolean;
  github?: string;
};

export type GameSurfaceSlot =
  | 'overview'
  | 'mods'
  | 'packs'
  | 'content'
  | 'models'
  | 'journal'
  | 'catalog'
  | 'presets'
  | 'settings'
  | 'saves'
  | 'logs';
export type SurfaceSlot = GameSurfaceSlot | 'downloads' | 'online';
export type ExtensionResource = {
  id: string;
  title: string;
  game: 'rezics.minecraft';
  modId: string;
  folder: string;
  format: 'zip';
};

export type Check =
  | { kind: 'games' | 'views' | 'surfaces' | 'libraries'; id: string }
  | { kind: 'servers'; id: string; expect: string }
  | { kind: 'resources'; id: string; expect: Pick<ExtensionResource, 'modId' | 'folder' | 'format'> }
  | { kind: 'commands'; id: string; argument?: string; expect: string }
  | { kind: 'loaders'; id: string; files: string[]; state?: string; expect: Mod[] };

export type Fixture = {
  manifest: string;
  companions?: { id: string; manifest: string }[];
  game?: { name: string; executable: string; evidence?: string[] } | { kind: 'minecraft'; name: string };
  settings?: Settings;
  checks: Check[];
};
