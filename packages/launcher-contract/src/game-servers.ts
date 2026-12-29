import { rezicsSubjectIdPattern } from './subject-id.ts';
import type { Session } from './index.ts';

export type GameServerEntry = {
  name: string;
  address: string;
  gameId?: string;
  game?: string;
  version?: string;
  region?: string;
};

export const serverLimits = {
  name: 96,
  address: 128,
  game: 96,
  region: 64,
  version: 64,
  saved: 256,
  recent: 32,
  page: 20,
} as const;

function invalid(): never {
  throw new Error(
    'Enter a host, IPv4 address or bracketed IPv6 address, optionally followed by a port from 1 to 65535.',
  );
}

/** A connection target is never a URL, shell command, invite or option list. */
export function normalizeServerAddress(value: string): string {
  if (typeof value !== 'string' || value.length > serverLimits.address) invalid();
  const match = /^(\[[a-f0-9:.]+\]|[a-z0-9.-]+)(?::([0-9]{1,5}))?$/i.exec(value);
  if (!match || match[0] !== value) invalid();
  const host = match[1]!.toLowerCase();
  const port = match[2] && Number(match[2]);
  if (typeof port === 'number' && (port < 1 || port > 65535)) invalid();
  const parsed = URL.parse('http://' + host);
  if (!parsed) invalid();
  // Reject shorthand/octal IPv4 and alternate host spellings before a different client resolves them.
  if (
    !host.startsWith('[') &&
    (parsed.hostname !== host || host.split('.').some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))
  )
    invalid();
  return parsed.hostname + (port ? ':' + port : '');
}

export function serverText(input: unknown, length: number, label: string) {
  if (
    typeof input !== 'string' ||
    !input.trim() ||
    input.length > length ||
    /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(input)
  ) {
    throw new Error('Enter a valid ' + label + ' up to ' + length + ' characters.');
  }
  return input.trim();
}

export function normalizeServerEntry(value: unknown): GameServerEntry {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !['name', 'address', 'gameId', 'game', 'region', 'version'].includes(key))
  )
    throw new Error('Invalid server entry.');
  const row = value as GameServerEntry;
  const entry: GameServerEntry = {
    name: serverText(row.name, serverLimits.name, 'server name'),
    address: normalizeServerAddress(row.address),
  };
  for (const key of ['game', 'region', 'version'] as const)
    if (row[key] !== undefined) entry[key] = serverText(row[key], serverLimits[key], key);
  if (row.gameId !== undefined) {
    if (typeof row.gameId !== 'string' || !rezicsSubjectIdPattern.test(row.gameId))
      throw new Error('Invalid game Subject ID.');
    entry.gameId = row.gameId.toLowerCase();
  }
  return entry;
}

export type GameServerSource = { id: string; title: string; servers: GameServerEntry[] };
export type ServerLibrary = {
  revision: string;
  saved: { id: string; server: GameServerEntry }[];
  recent: { at: number; instanceId: string; server: GameServerEntry }[];
};
export type ServerChange = { revision: string } & (
  | { action: 'save'; id?: string; server: GameServerEntry }
  | { action: 'remove'; id: string }
  | { action: 'clear-recent' }
);
export type ServerSearch = { text?: string; gameId?: string; region?: string; version?: string; cursor?: string };
export type ServerHit = {
  id: string;
  name: string;
  description?: string;
  server?: GameServerEntry;
  listing?: Omit<GameServerEntry, 'address' | 'name'>;
};
export type ServerResults = { items: ServerHit[]; next: string | null };
export type ServerJoin = { instanceId: string; server: GameServerEntry; remember: boolean };
export type MinecraftStatus = {
  checkedAt: number;
  latencyMs: number;
  version?: string;
  online?: number;
  maximum?: number;
};

export interface GameServerApi {
  readGameServers(): Promise<ServerLibrary>;
  changeGameServers(change: ServerChange): Promise<ServerLibrary>;
  gameServerSources(): Promise<GameServerSource[]>;
  searchGameServers(request: ServerSearch): Promise<ServerResults>;
  openServerSubject(id: string): Promise<void>;
  joinGameServer(request: ServerJoin): Promise<{ session: Session; historyError?: string }>;
  checkMinecraftServer(address: string): Promise<MinecraftStatus>;
  copyServerAddress(address: string): Promise<void>;
}
