import {
  syncAreas,
  isReplicaArea,
  type SyncEntry,
  type SyncMutation,
  type SyncArea,
} from '@rezics/operations/account-sync';
import type { FakeRoute } from '../fake-modules';

type Shelf = { generation: number; sequence: number; rows: Map<string, SyncEntry & { sequence: number }> };
const shelves = new Map<string, Shelf>();
export function prepareSyncEntries(owner: string, area: SyncArea, entries: readonly SyncEntry[]) {
  const name = '/v1/accounts/' + owner + '/application-data/sync/' + area;
  const shelf: Shelf = {
    generation: 0,
    sequence: entries.length,
    rows: new Map(entries.map((entry, index) => [entry.id, { ...entry, sequence: index + 1 }])),
  };
  shelves.set(name, shelf);
  return () => {
    if (shelves.get(name) === shelf) shelves.delete(name);
  };
}

const path = /^\/v1\/accounts\/[^/]+\/application-data\/sync\/([a-z-]+)$/;
async function answer({ request, match }: { request: Request; match: RegExpExecArray | null }) {
  if (!isReplicaArea(match?.[1])) return;
  const url = new URL(request.url);
  const state: Shelf = shelves.get(url.pathname) ?? { generation: 0, sequence: 0, rows: new Map() };
  if (request.method === 'GET') {
    const cursor = url.searchParams.get('cursor');
    if (cursor && !cursor.startsWith(state.generation + '-')) return { status: 409 };
    const after = cursor ? Number(cursor.split('-')[1]) : 0;
    const recent = [...state.rows.values()]
      .filter((item) => item.sequence > after)
      .sort((a, b) => a.sequence - b.sequence);
    const items = recent.slice(0, 32).map(({ id, revision, value }) => ({ id, revision, value }));
    return {
      status: 200,
      items,
      generation: state.generation,
      writable: true,
      hasMore: recent.length > 32,
      cursor: state.generation + '-' + (recent[31]?.sequence ?? state.sequence),
    };
  }
  const update = (await request.json()) as SyncMutation;
  if (update.operation === 'clear') {
    if (update.cursor !== state.generation + '-' + state.sequence) return { status: 409 };
    state.generation++;
    state.sequence = 0;
    state.rows.clear();
  } else {
    if (
      state.generation !== update.generation ||
      update.changes.some((c) => (state.rows.get(c.id)?.revision ?? 0) !== c.expectedRevision)
    )
      return { status: 409 };
    for (const { id, value, expectedRevision } of update.changes) {
      state.rows.set(id, { id, value, revision: expectedRevision + 1, sequence: ++state.sequence });
    }
  }
  shelves.set(url.pathname, state);
  return { status: 200, generation: state.generation };
}
export const routes: FakeRoute[] = ['GET', 'PUT'].map((method) => ({ method, path, story: answer, fixture: answer }));

function versions({ request }: { request: Request }) {
  const prefix = new URL(request.url).pathname.replace(/-heads$/, '/');
  const items = syncAreas.flatMap((area) => {
    const state = shelves.get(prefix + area);
    return state ? [{ area, generation: state.generation, sequence: String(state.sequence) }] : [];
  });
  return { status: 200, writable: true, items };
}
routes.push({
  method: 'GET',
  path: /^\/v1\/accounts\/[^/]+\/application-data\/sync-heads$/,
  story: versions,
  fixture: versions,
});
