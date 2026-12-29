import {
  normalizeServerAddress,
  type ServerChange,
  type ServerJoin,
  type ServerSearch,
} from '@rezics/launcher-contract';
import type { Launcher } from '@rezics/launcher-core';
import type { PluginAutomationHandlers } from '../automation-types';
import type { DesktopPluginEntries } from '../rpc-types';
import { record, text } from '../rpc-values';

type Port = Pick<Launcher, 'gameServers'>;

// Both transports enter the same parsers before accessing storage, search or launch.
function join(core: Port, input: unknown) {
  const { server, instanceId, remember, ...extra } = record(input);
  if (Object.keys(extra).length || typeof remember !== 'boolean')
    throw new Error('Choose the instance, server and history setting.');
  return core.gameServers.join({ instanceId: text(instanceId, 120), server: server as ServerJoin['server'], remember });
}

function change(core: Port, input: unknown) {
  const { revision, action, id, server, ...extra } = record(input);
  if (
    Object.keys(extra).length ||
    (action !== 'save' && server !== undefined) ||
    (action === 'clear-recent' && id !== undefined)
  )
    throw new Error('Invalid server change.');
  const base = { revision: text(revision, 36) };
  if (action === 'clear-recent') return core.gameServers.change({ ...base, action });
  if (action === 'remove') return core.gameServers.change({ ...base, action, id: text(id, 36) });
  if (action !== 'save') throw new Error('Select a server action.');
  return core.gameServers.change({
    ...base,
    action,
    ...(id !== undefined && { id: text(id, 36) }),
    server: server as Extract<ServerChange, { action: 'save' }>['server'],
  });
}

export const serverCommands = {
  'read-game-servers': { run: async (core) => ({ value: await core.gameServers.read() }) },
  'game-server-sources': { run: async (core) => ({ value: await core.gameServers.sources() }) },
  'search-game-servers': {
    run: async (core, input, signal) => ({
      value: await core.gameServers.search(record(input) as ServerSearch, signal),
    }),
  },
  'change-game-servers': { run: async (core, input) => ({ value: await change(core, input) }) },
  'join-game-server': { run: async (core, input) => ({ value: await join(core, input) }) },
} satisfies PluginAutomationHandlers<'game-servers', Port>;

export function serverDesktop(core: Port, copy: (address: string) => void): DesktopPluginEntries['game-servers'] {
  let search: AbortController | undefined;
  let checking: AbortController | undefined;
  return {
    handlers: {
      readGameServers: () => core.gameServers.read(),
      gameServerSources: () => core.gameServers.sources(),
      changeGameServers: (input) => change(core, input),
      joinGameServer: (input) => join(core, input),
      async copyServerAddress(address) {
        copy(normalizeServerAddress(text(address, 128)));
      },
      openServerSubject: (id) => core.gameServers.open(text(id, 36)),
      searchGameServers(input) {
        search?.abort();
        search = new AbortController();
        return core.gameServers.search(record(input) as ServerSearch, search.signal);
      },
      async checkMinecraftServer(address) {
        if (checking) throw new Error('Wait for the current server check to finish.');
        checking = new AbortController();
        try {
          return await core.gameServers.status(
            text(address, 128),
            AbortSignal.any([checking.signal, AbortSignal.timeout(6000)]),
          );
        } finally {
          checking = undefined;
        }
      },
    },
    abandonRendererRequests() {
      search?.abort();
      checking?.abort();
    },
  };
}
