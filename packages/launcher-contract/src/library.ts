import type { InstallPlatform } from './install-source.ts';
import type { VisualNovelJournalStatus } from './visual-novel-journal.ts';
import type { Instance, MinecraftLoader } from './index.ts';

// References only. A workspace cannot change the host's launch authority or turn a shortcut into a game.
export type WorkspaceKey = `game:${string}` | `tool:${string}` | `resource:${string}`;

export const libraryLimits = {
  collections: 128,
  memberships: 32768,
  bytes: 4 * 1024 * 1024,
  title: 80,
  query: 160,
  installPlatforms: 64,
  batch: 500,
} as const;

export type LibraryFilter = {
  query?: string | undefined;
  kinds?: Instance['kind'][] | undefined;
  loaders?: MinecraftLoader[] | undefined;
  setup?: ('installed' | 'unprepared')[] | undefined;
  installPlatforms?: InstallPlatform[] | undefined;
  history?: ('played' | 'unplayed')[] | undefined;
  reading?: VisualNovelJournalStatus[] | undefined;
  favorite?: boolean | undefined;
  linked?: boolean | undefined;
  openSource?: boolean | undefined;
};

export type LibraryProvider = {
  id: string;
  title: string;
  eligible: string[];
  extension?: string;
};

export type PlayerCollection =
  | { id: string; title: string; mode: 'manual'; members: string[] }
  | { id: string; title: string; mode: 'dynamic'; filter: LibraryFilter };

export type LibraryPreferences = {
  collections: PlayerCollection[];
  favorites: string[];
  excluded: Record<string, string[]>;
  lastPlayed: Record<string, number>;
};

export type InstallationIssue = {
  id: string;
  reason: 'missing' | 'invalid' | 'unreadable';
  recovery?: { name: string; revision: string };
};

export type GameLibrary = LibraryPreferences & {
  damaged?: InstallationIssue[];
  revision: string;
  instances: Instance[];
  providers: LibraryProvider[];
  issue?: string;
};

export type LibraryChange =
  | { action: 'create'; title: string; instanceIds?: string[] | undefined; filter?: LibraryFilter | undefined }
  | { action: 'rename'; id: string; title: string }
  | { action: 'filter'; id: string; filter: LibraryFilter }
  | { action: 'delete'; id: string }
  | { action: 'membership'; id: string; instanceIds: string[]; include: boolean };

export type LibraryEdit = LibraryChange & { revision: string };
export interface LibraryDesktopApi {
  readGameLibrary(): Promise<GameLibrary>;
  editGameLibrary(change: LibraryEdit): Promise<GameLibrary>;
}
