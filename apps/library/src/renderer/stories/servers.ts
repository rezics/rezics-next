import {
  normalizeServerEntry,
  serverLimits,
  type GameServerApi,
  type ServerHit,
  type ServerLibrary,
  type Session,
} from '@rezics/launcher-contract';

const valley = {
  name: 'Willow Valley',
  game: 'Minecraft Java',
  address: 'valley.example',
  version: '1.21.1',
  region: 'Europe',
};
const ferry = {
  name: 'Night Ferry',
  gameId: '018943aa-abcd-4abc-9abc-0123456789ab',
  game: 'Harbor Pilot',
  address: 'ferry.example:2777',
  region: 'East Asia',
};
const garden = {
  name: 'Island Garden',
  game: 'Minecraft Java',
  address: 'garden.example',
  region: 'South America',
  version: '1.20.4',
};
function identifier(i: number) {
  return '0195ec11-ff12-7281-8a11-' + String(i).padStart(12, '0');
}
const hits: ServerHit[] = [
  {
    id: identifier(0),
    name: 'Juniper Club',
    listing: { game: 'Minecraft Java', region: 'Europe' },
    description: 'Members can request an invitation on the club page.',
  },
  ...[
    garden,
    ferry,
    ...Array.from({ length: 19 }, (_, i) => ({
      ...valley,
      name: 'Willow Valley ' + (i + 1),
      address: 'world' + (i + 1) + '.example',
    })),
  ].map((server, i) => ({ id: identifier(i + 1), name: server.name, server })),
];

export function serverFixture(launch: (id: string) => Promise<Session>, populated: boolean): GameServerApi {
  const state: ServerLibrary = {
    revision: identifier(80),
    saved: populated ? [valley, ferry, garden].map((server, index) => ({ id: identifier(index + 40), server })) : [],
    recent: [],
  };
  return {
    readGameServers: async () => structuredClone(state),
    async changeGameServers(change) {
      if (change.revision !== state.revision) throw new Error('Refresh your local list.');
      if (change.action === 'clear-recent') state.recent = [];
      else if (change.action === 'remove') state.saved = state.saved.filter((row) => row.id !== change.id);
      else {
        const server = normalizeServerEntry(change.server);
        const existing = state.saved.find((row) => row.id === change.id);
        if (
          state.saved.some(
            (row) => row !== existing && row.server.address === server.address && row.server.game === server.game,
          )
        )
          throw new Error('This address is already saved for that game.');
        if (existing) existing.server = server;
        else state.saved.unshift({ id: crypto.randomUUID(), server });
      }
      state.revision = crypto.randomUUID();
      return structuredClone(state);
    },
    gameServerSources: async () => [],
    async searchGameServers({ text, gameId, region, version, cursor }) {
      const matches = hits.filter(
        ({ name, server, listing }) =>
          (!text || name.toLowerCase().includes(text.toLowerCase())) &&
          (!gameId || server?.gameId === gameId) &&
          (!region || (server ?? listing)?.region === region) &&
          (!version || server?.version === version),
      );
      const offset = Number(cursor ?? 0);
      const end = offset + serverLimits.page;
      return { items: matches.slice(offset, end), next: end < matches.length ? String(end) : null };
    },
    openServerSubject: async () => {},
    copyServerAddress: async () => {},
    async checkMinecraftServer(address) {
      if (address === ferry.address) throw new Error('No Java status reply.');
      return {
        checkedAt: Date.now(),
        latencyMs: address === garden.address ? 97 : 34,
        online: address === garden.address ? 26 : 12,
        maximum: 40,
        version: address === garden.address ? garden.version : valley.version,
      };
    },
    async joinGameServer({ instanceId, server, remember }) {
      const session = await launch(instanceId);
      if (remember) {
        state.recent.unshift({ instanceId, at: session.startedAt, server });
        state.revision = crypto.randomUUID();
      }
      return { session };
    },
  };
}
