import {
  FeedRefusedError,
  type FeedDiscoveryPort,
  type FeedLaneCandidate,
  type FeedLaneLoad,
} from '../contract/index.ts';

type Input = Parameters<FeedDiscoveryPort['page']>[0];
type Position = FeedLaneLoad['next'];

function positions(cursor: string | undefined): [Position, Position] {
  if (!cursor) return [null, null];
  let values: unknown;
  try {
    values = JSON.parse(cursor);
  } catch {
    throw new FeedRefusedError('invalid_cursor');
  }
  if (
    !Array.isArray(values) ||
    values.length !== 2 ||
    values.some((value) => value !== false && value !== null && (typeof value !== 'string' || !value))
  )
    throw new FeedRefusedError('invalid_cursor');
  return [values[0], values[1]];
}

async function settle<T>(work: Promise<T>[]) {
  const results = await Promise.allSettled(work);
  return results.map((result) => {
    if (result.status === 'rejected') throw result.reason;
    return result.value;
  });
}

/** Two disjoint parts of one admitted population. Each can supply a whole
 * page when the other is quiet. Only the consumed prefix advances. */
export async function discoveryWindow(port: FeedDiscoveryPort, input: Input): Promise<FeedLaneLoad> {
  if (!input.focus) return port.page(input);
  const { focus, cursor, limit, ...query } = input;
  const [preferred, general] = positions(cursor);
  const pages: FeedLaneLoad[] = [];
  const close = async () => {
    await settle(pages.map(async (page) => page.retainedDiscovery?.close()));
  };
  try {
    async function read(after: Position, outside: boolean) {
      if (after === false) return;
      return port.page({
        ...query,
        limit,
        ...(outside ? { outsideFocus: focus } : { focus }),
        ...(after && { cursor: after }),
      });
    }
    const results = await Promise.allSettled([read(preferred, false), read(general, true)]);
    for (const result of results) if (result.status === 'fulfilled' && result.value) pages.push(result.value);
    const selections = results.map((result) => {
      if (result.status === 'rejected') throw result.reason;
      return result.value;
    });
    const nextPositions = selections.map((page) => (page ? page.next : false));
    const next = nextPositions.every((value) => value === false) ? false : JSON.stringify(nextPositions);
    const start = [preferred, general].map((position, index) => selections[index]?.replay ?? position);
    const after = start.map((position, index) =>
      selections[index]?.candidates.length ? position : nextPositions[index],
    );
    const owners = new Map<string, FeedLaneLoad>();
    const candidates: FeedLaneCandidate[] = [];
    for (let i = 0; i < limit; i++) {
      for (const [index, page] of selections.entries()) {
        const candidate = page?.candidates[i];
        if (!page || !candidate) continue;
        const last = i + 1 === page.candidates.length;
        if (!last && !candidate.after) throw new FeedRefusedError('dependency_unavailable');
        after[index] = last ? page.next : candidate.after;
        if (!candidate.item || owners.has(candidate.item.id)) continue;
        owners.set(candidate.item.id, page);
        candidates.push({ ...candidate, after: JSON.stringify(after) });
      }
    }
    const asOf = pages[0]?.asOf;
    // An empty first window must reopen at its start, before exhaustion.
    const replay = !cursor && start.some(Boolean) ? JSON.stringify(start) : undefined;
    const result = { candidates, next, ...(asOf && { asOf }), ...(replay && { replay }) } satisfies FeedLaneLoad;
    if (!pages.some((page) => page.retainedDiscovery)) return result;
    if (!pages.every((page) => page.retainedDiscovery)) throw new FeedRefusedError('dependency_unavailable');
    return {
      ...result,
      retainedDiscovery: {
        async current(ids) {
          const rows = await settle(
            pages.map(async (page) => {
              const keys = ids.filter((id) => owners.get(id) === page);
              return keys.length ? page.retainedDiscovery!.current(keys) : [];
            }),
          );
          return rows.flat();
        },
        async finish() {
          await settle(pages.map(async (page) => page.retainedDiscovery!.finish()));
        },
        close,
      },
    };
  } catch (error) {
    await close();
    throw error;
  }
}
