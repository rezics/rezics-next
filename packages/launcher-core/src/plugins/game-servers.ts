import {
  gameServersPlugin,
  normalizeServerEntry,
  rezicsSubjectIdPattern,
  serverLimits,
  type GameServerSource,
  type ServerChange,
  type ServerJoin,
  type ServerLibrary,
  type Session,
} from '@rezics/launcher-contract';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileInfo, Locks, pathnameId, readJson, writeJson } from '../storage.ts';
import { minecraftStatus } from './minecraft-status.ts';
import { serverCatalogue } from './server-catalogue.ts';

export type ServerPorts = {
  endpoint: string;
  website: URL;
  locale?: string | undefined;
  fetch?: typeof fetch | undefined;
  open: (url: string) => Promise<void>;
  sources: () => Promise<GameServerSource[]>;
  start: (instanceId: string, address: string) => Promise<Session>;
};

function id(value: unknown) {
  if (typeof value !== 'string' || !rezicsSubjectIdPattern.test(value)) throw new Error('Invalid server ID.');
  return value;
}

export function createGameServers(root: string, ports: ServerPorts) {
  const path = join(root, 'game-servers.json');
  const locks = new Locks();
  async function read(): Promise<ServerLibrary> {
    const info = await fileInfo(path);
    if (!info) return { revision: 'empty', saved: [], recent: [] };
    if (!info.isFile() || info.size > 1024 * 1024) throw new Error('Check the local server list file.');
    const library = await readJson<ServerLibrary>(path);
    if (
      !library ||
      !Array.isArray(library.saved) ||
      library.saved.length > serverLimits.saved ||
      !Array.isArray(library.recent) ||
      library.recent.length > serverLimits.recent ||
      new Set(library.saved.map((item) => item.id)).size !== library.saved.length
    )
      throw new Error('Could not read the local server list.');
    return {
      revision: id(library.revision),
      saved: library.saved.map((item) => ({ id: id(item.id), server: normalizeServerEntry(item.server) })),
      recent: library.recent.map((item) => {
        if (!Number.isSafeInteger(item.at) || item.at < 0 || item.at > 8.64e15 || typeof item.instanceId !== 'string')
          throw new Error('Invalid recent server launch.');
        return { at: item.at, instanceId: pathnameId(item.instanceId), server: normalizeServerEntry(item.server) };
      }),
    };
  }

  function update(apply: (state: ServerLibrary) => void) {
    return locks.run('servers', async () => {
      const state = await read();
      apply(state);
      state.revision = randomUUID();
      await writeJson(path, state);
      return state;
    });
  }

  function change(input: ServerChange) {
    return update((state) => {
      if (!input || input.revision !== state.revision)
        throw new Error('Your local servers changed. Refresh and review them again.');
      if (input.action === 'clear-recent') {
        state.recent = [];
        return;
      }
      if (input.action !== 'save' && input.action !== 'remove') throw new Error('Invalid server edit.');
      const key = input.id === undefined ? undefined : id(input.id);
      const current = state.saved.find((entry) => entry.id === key);
      if (key && !current) throw new Error('This saved server is no longer available.');
      if (input.action === 'remove') {
        if (!current) throw new Error('Choose a saved server.');
        state.saved = state.saved.filter((item) => item !== current);
        return;
      }
      const server = normalizeServerEntry(input.server);
      if (
        state.saved.some(
          (other) =>
            other !== current &&
            other.server.address === server.address &&
            (other.server.gameId ?? other.server.game) === (server.gameId ?? server.game),
        )
      )
        throw new Error('This address is already saved for that game.');
      if (current) current.server = server;
      else {
        if (state.saved.length >= serverLimits.saved)
          throw new Error('Remove a saved server before adding another one.');
        state.saved.unshift({ id: randomUUID(), server });
      }
    });
  }

  async function joinServer(input: ServerJoin) {
    if (!input || typeof input.remember !== 'boolean' || typeof input.instanceId !== 'string')
      throw new Error('Choose a Minecraft installation and a history preference.');
    const server = normalizeServerEntry(input.server);
    const instanceId = pathnameId(input.instanceId);
    const session = await ports.start(instanceId, server.address);
    if (input.remember) {
      try {
        await update((state) => {
          state.recent = state.recent.filter(
            (item) => item.instanceId !== instanceId || item.server.address !== server.address,
          );
          state.recent.unshift({ at: session.startedAt, instanceId, server });
          state.recent.length = Math.min(state.recent.length, serverLimits.recent);
        });
      } catch {
        return { session, historyError: 'Minecraft started but the server could not be saved to Recent.' };
      }
    }
    return { session };
  }

  return {
    manifest: gameServersPlugin,
    read,
    change,
    join: joinServer,
    sources: ports.sources,
    status: minecraftStatus,
    search: serverCatalogue(ports.endpoint, ports.locale, ports.fetch),
    open: (subjectId: string) => ports.open(new URL('/subjects/' + id(subjectId), ports.website).href),
  };
}
