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

/** Focus is a positive preference. Use a second, independently paged catalogue selection
 * for exploration. Both reads share the exact native population and disclosure obligations. */
export async function discoveryWindow(port: FeedDiscoveryPort, input: Input): Promise<FeedLaneLoad> {
  if (!input.focus) return port.page(input);
  const { focus, cursor, limit, ...query } = input;
  const [preferred, general] = positions(cursor);
  const pages: FeedLaneLoad[] = [];
  const close = async () => {
    await settle(pages.map(async (page) => page.retainedDiscovery?.close()));
  };
  try {
    // Even an empty page may have consumed its entire native scan allowance.
    // Divide the budget before submitting either query. Only an exhausted cursor
    // gives the other selection its entire share on a subsequent request.
    const preferredSize = preferred === false ? 0 : general === false ? limit : Math.ceil(limit / 2);
    async function read(after: Position, size: number, phrase?: string) {
      if (!size || after === false) return;
      return port.page({
        ...query,
        limit: size,
        ...(phrase && { focus: phrase }),
        ...(after && { cursor: after }),
      });
    }
    const results = await Promise.allSettled([
      read(preferred, preferredSize, focus),
      read(general, limit - preferredSize),
    ]);
    for (const result of results) if (result.status === 'fulfilled' && result.value) pages.push(result.value);
    const [focused, broad] = results.map((result) => {
      if (result.status === 'rejected') throw result.reason;
      return result.value;
    });
    const after = [focused ? focused.next : preferred, broad ? broad.next : general];
    const next = after.every((value) => value === false) ? false : JSON.stringify(after);
    const owners = new Map<string, FeedLaneLoad>();
    const candidates: FeedLaneCandidate[] = [];
    for (let i = 0; i < limit; i++) {
      for (const page of pages) {
        const candidate = page.candidates[i];
        if (!candidate?.item || owners.has(candidate.item.id)) continue;
        owners.set(candidate.item.id, page);
        candidates.push(candidate);
      }
    }
    const asOf = pages[0]?.asOf;
    const replay =
      !cursor && (focused?.replay || broad?.replay)
        ? JSON.stringify([
            focused?.replay ?? (focused?.next === false ? false : null),
            broad?.replay ?? (broad?.next === false ? false : null),
          ])
        : undefined;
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
