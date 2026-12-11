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
  const entries = async (viewer: typeof other | null) => {
    const result = await world.call('GET', path, viewer ? { bearer: viewer.bearer } : {});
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
    verify(await entries(null), ordered);
    expect(scans()).toHaveLength(0);
    for (const person of [other, author]) {
      const start = scans().length;
      verify(await entries(person), ordered, person === other ? watched : ordered[0]!);
      const reads = scans().slice(start);
      expect(reads).toHaveLength(2);
      for (const { parameters } of reads) {
        expect(parameters).toHaveLength(3);
        expect(parameters[watches.params.indexOf('route')]).toBe(routeOf(person.accountId));
        expect(parameters[watches.params.indexOf('watcher_account_id')]).toBe(person.accountId);
        expect(parameters[watches.params.indexOf('thread_ids')]).toEqual(ordered);
      }
    }
    const duringWatch = async (write: () => Promise<unknown>) => {
      const hold = trace.hold({ statement: watches.sql }, 'after');
      const pending = entries(other);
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
    unavailable(await duringWatch(() => change('DELETE')));
    verify(await entries(other), ordered, '');
    await change('PUT');
    for (const occurrence of [1, 2]) {
      trace.armFault({
        match: { statement: watches.sql, occurrence },
        boundary: 'before',
        error: new AccessUnavailableError('overloaded'),
      });
      unavailable(await entries(other));
      verify(await entries(other), ordered, watched);
    }

    const first = await promote();
    const promoted = [first, ...ordered.slice(0, -1)];
    verify(await entries(other), promoted, watched);
    expect(await following()).toEqual(ordered);

    const withdrawn = ordered[4]!;
    const pending = await duringWatch(() =>
      world.command(
        'POST',
        `/v1/threads/${withdrawn}:takeDown`,
        { reason: 'Conceal the selected discussion during watch hydration' },
        governance,
        200,
      ),
    );
    verify(
      pending,
      promoted.filter((id) => id !== withdrawn),
      watched,
    );
    expect(await following()).toEqual(ordered.filter((id) => id !== withdrawn));
    await world.command('DELETE', `/v1/follows/${realmId}`, undefined, other, 200);
    expect(await following()).toEqual([]);
    const remaining = await entries(other);
    expect(remaining.some(({ id }) => id === withdrawn)).toBe(false);
    expect(remaining.find(({ id }) => id === watched)?.card.watch).toEqual({ state: 'current', watching: true });
  } finally {
    await trace.close();
  }
}
