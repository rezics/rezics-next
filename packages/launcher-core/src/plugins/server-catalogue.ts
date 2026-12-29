import { createKernelClient } from '@rezics/client';
import { localeChain, pickText } from '@rezics/composition';
import {
  maxSubjectSearchCursorLength,
  normalizeServerAddress,
  rezicsSubjectIdPattern,
  serverLimits,
  serverText,
  type GameServerEntry,
  type ServerHit,
  type ServerResults,
  type ServerSearch,
} from '@rezics/launcher-contract';

const type = 'schema:GameServer';
const properties = ['schema:game', 'rezics:serverAddress', 'rezics:serverRegion', 'rezics:serverVersion'];

function cursor(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > maxSubjectSearchCursorLength ||
    /[\u0000-\u001f\u007f]/u.test(value)
  )
    throw new Error('Restart the server search.');
  return value;
}

function label(raw: unknown, max: number) {
  if (typeof raw !== 'string') return;
  const text = raw.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, ' ').trim();
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

export function serverCatalogue(endpoint: string, locale = 'en', fetcher?: typeof fetch) {
  const client = createKernelClient(
    endpoint.replace(/\/+$/, '').replace(/\/v1$/, ''),
    fetcher ? { fetch: fetcher } : {},
  );
  const languages = [...new Set([...localeChain(locale), 'zh-Hans'])].slice(0, 8);
  return async (input: ServerSearch, cancellation?: AbortSignal): Promise<ServerResults> => {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.keys(input).some((key) => !['text', 'gameId', 'region', 'version', 'cursor'].includes(key))
    )
      throw new Error('Invalid server search.');
    const included: { statement: { property: string; in: string[] } }[] = [];
    if (input.gameId !== undefined) {
      if (typeof input.gameId !== 'string' || !rezicsSubjectIdPattern.test(input.gameId))
        throw new Error('Select a game from REZICS.');
      included.push({ statement: { property: 'schema:game', in: [input.gameId.toLowerCase()] } });
    }
    for (const key of ['region', 'version'] as const) {
      if (input[key] !== undefined)
        included.push({
          statement: {
            property: key === 'region' ? 'rezics:serverRegion' : 'rezics:serverVersion',
            in: [serverText(input[key], serverLimits[key], key)],
          },
        });
    }
    const byType = { type: { in: [type] } };
    const deadline = AbortSignal.timeout(15_000);
    const signal = cancellation ? AbortSignal.any([cancellation, deadline]) : deadline;
    const { data, status } = await client.subjects.$search.post(
      {
        filter: included.length ? { and: [byType, ...included] } : byType,
        ...(input.text !== undefined && { text: serverText(input.text, 120, 'search') }),
        ...(input.cursor !== undefined && { cursor: cursor(input.cursor) }),
        properties,
        descriptions: true,
        emptyRecovery: false,
        languages,
        limit: serverLimits.page,
      },
      { fetch: { signal, cache: 'no-store', redirect: 'error', credentials: 'omit' } },
    );
    signal.throwIfAborted();
    if (status === 403 && included.length)
      throw new Error(
        'This catalogue restricts advanced filters. Clear the game, version and region to search by name.',
      );
    if (
      status !== 200 ||
      !data ||
      !('subjects' in data) ||
      !Array.isArray(data.subjects) ||
      data.subjects.length > serverLimits.page
    )
      throw new Error(
        input.cursor
          ? 'Could not continue this server search. Start again from the first page.'
          : 'REZICS server search is unavailable. Retry or choose a local source.',
      );
    const next = data.next === null ? null : cursor(data.next);
    if (next === input.cursor) throw new Error('Restart the server search.');
    const items: ServerHit[] = [];
    const seen = new Set<string>();
    for (const hit of data.subjects) {
      if (hit?.type !== type || typeof hit.id !== 'string' || !rezicsSubjectIdPattern.test(hit.id) || seen.has(hit.id))
        continue;
      seen.add(hit.id);
      const name = label(pickText(hit.labels ?? {}, locale).text, serverLimits.name) || hit.id;
      const description = label(pickText(hit.descriptions ?? {}, locale).text, 200);
      const row: ServerHit = { id: hit.id, name, ...(description && { description }) };
      items.push(row);
      // A withheld or ambiguous address is still an indexed server. Never guess its endpoint.
      const single = (key: string) => {
        const values = hit.facts?.[key];
        return Array.isArray(values) && values.length === 1 ? values[0] : undefined;
      };
      const server: Omit<GameServerEntry, 'name' | 'address'> = {};
      const game = single('schema:game');
      if (game?.kind === 'item' && rezicsSubjectIdPattern.test(game.id)) {
        server.gameId = game.id;
        const title = label(pickText(game.labels ?? {}, locale).text, serverLimits.game);
        if (title) server.game = title;
      }
      for (const key of ['region', 'version'] as const) {
        const fact = single(key === 'region' ? 'rezics:serverRegion' : 'rezics:serverVersion');
        if (fact?.kind === 'code' && typeof fact.value === 'string' && fact.value.length <= serverLimits[key]) {
          const value = label(fact.value, serverLimits[key]);
          if (value) server[key] = value;
        }
      }
      const address = single('rezics:serverAddress');
      if (address?.kind === 'code') {
        try {
          row.server = { ...server, name, address: normalizeServerAddress(address.value) };
        } catch {
          // Continue to show disclosed metadata even if this address cannot be used.
        }
      }
      if (!row.server) row.listing = server;
    }
    return { items, next };
  };
}
