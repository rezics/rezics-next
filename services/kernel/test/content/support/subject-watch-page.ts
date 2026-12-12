import { expect } from 'bun:test';
import { AccessUnavailableError } from '../../../src/access/unavailable.ts';
import watches from '../../../src/content/watch-selected.sql';
import { routeOf } from '../../../src/route/route.ts';
import { type RankingWorld, requireStatus } from '../board-ranking-native-convergence-fixture.ts';
import { observeSql } from './sql-observer.ts';

type WatchEntry = { id: string; card: { watch: { state: string; watching?: boolean; retryable?: boolean } } };

export async function exerciseSubjectWatches(
  world: RankingWorld,
  subjectId: string,
  ordered: readonly string[],
  promote: () => Promise<string>,
  following: () => Promise<readonly string[]>,
) {
  const {
    author,
    other,
    governance,
    mainTarget: { realmId },
  } = world.base;
  const path = `/v1/subjects/${subjectId}/threads?place=${realmId}&kind=discussion&limit=20`;
  const entries = async (viewer: typeof other | null, phase: string) => {
    const start = performance.now();
    const result = await world.call('GET', path, viewer ? { bearer: viewer.bearer } : {});
    if (process.env.REZICS_DISCUSSION_TIMING === '1')
      console.info(
        'subject-watch',
        JSON.stringify({
          phase,
          status: result.response.status,
          ms: performance.now() - start,
          bytes: Buffer.byteLength(result.text),
        }),
      );
    if (phase === 'concurrent withdrawal') {
      // The prior public activity witness became stale while this request
      // was reading personal watches. No stale card or cursor may escape.
      requireStatus(result, 503);
      expect(result.value).toMatchObject({ code: 'dependency_unavailable', retryable: true });
      expect(result.value).not.toHaveProperty('threads');
      expect(result.value).not.toHaveProperty('next');
      return [];
    }
    requireStatus(result, 200);
    if (viewer) expect(result.response.headers.get('cache-control')).toBe('private, no-store');
    return result.value!.threads as WatchEntry[];
  };
  const verify = (items: readonly WatchEntry[], ids: readonly string[], own?: string) => {
    expect(items.map(({ id }) => id)).toEqual(ids);
    for (const { id, card } of items)
      expect(card.watch).toEqual(
        own === undefined ? { state: 'sign_in_required' } : { state: 'current', watching: id === own },
      );
  };
  const unavailable = (items: readonly WatchEntry[]) => {
    expect(items.map(({ id }) => id)).toEqual(ordered);
    for (const { card } of items) expect(card.watch).toEqual({ state: 'unavailable', retryable: true });
  };
  const watched = ordered[2]!;
  const change = (method: string) => world.command(method, `/v1/threads/${watched}/watch`, undefined, other, 204);
  await change('PUT');
  expect(await following()).toEqual(ordered);
  const trace = observeSql(world.pool);
  try {
    const scans = () => trace.records.filter(({ statement }) => statement === watches.sql);
    verify(await entries(null, 'guest'), ordered);
    expect(scans()).toHaveLength(0);
    for (const person of [other, author]) {
      const start = scans().length;
      verify(
        await entries(person, person === other ? 'other' : 'author'),
        ordered,
        person === other ? watched : ordered[0]!,
      );
      const reads = scans().slice(start);
      expect(reads).toHaveLength(2);
      for (const { parameters } of reads) {
        expect(parameters).toHaveLength(3);
        expect(parameters[watches.params.indexOf('route')]).toBe(routeOf(person.accountId));
        expect(parameters[watches.params.indexOf('watcher_account_id')]).toBe(person.accountId);
        expect(parameters[watches.params.indexOf('thread_ids')]).toEqual(ordered);
      }
    }
    const duringWatch = async (phase: string, write: () => Promise<unknown>) => {
      const hold = trace.hold({ statement: watches.sql }, 'after');
      const pending = entries(other, phase);
      try {
        await Promise.race([
          hold.entered,
          pending.then(() => {
            throw new Error('Expected a batched watch read');
          }),
        ]);
        await write();
      } finally {
        hold.release();
      }
      return pending;
    };
    unavailable(await duringWatch('concurrent unwatch', () => change('DELETE')));
    verify(await entries(other, 'unwatched'), ordered, '');
    await change('PUT');
    for (const occurrence of [1, 2]) {
      trace.armFault({
        match: { statement: watches.sql, occurrence },
        boundary: 'before',
        error: new AccessUnavailableError('overloaded'),
      });
      unavailable(await entries(other, 'fault ' + occurrence));
      verify(await entries(other, 'recovery ' + occurrence), ordered, watched);
    }

    const first = await promote();
    const promoted = [first, ...ordered.slice(0, -1)];
    verify(await entries(other, 'promoted'), promoted, watched);
    expect(await following()).toEqual(ordered);

    const withdrawn = ordered[4]!;
    await duringWatch('concurrent withdrawal', () =>
      world.command(
        'POST',
        `/v1/threads/${withdrawn}:takeDown`,
        { reason: 'Conceal the selected discussion during watch hydration' },
        governance,
        200,
      ),
    );
    const refreshed = [first, ...ordered.filter((id) => id !== withdrawn)];
    verify(await entries(other, 'withdrawal retry'), refreshed, watched);
    expect(await following()).toEqual(ordered.filter((id) => id !== withdrawn));
    await world.command('DELETE', `/v1/follows/${realmId}`, undefined, other, 200);
    expect(await following()).toEqual([]);
    const remaining = await entries(other, 'unfollowed');
    verify(remaining, refreshed, watched);
    expect(remaining.some(({ id }) => id === withdrawn)).toBe(false);
    expect(remaining.find(({ id }) => id === watched)?.card.watch).toEqual({ state: 'current', watching: true });
  } finally {
    await trace.close();
  }
}
