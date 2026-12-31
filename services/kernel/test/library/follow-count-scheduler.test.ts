import { expect, test } from 'bun:test';
import { createPool } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';
import { followCountAccountSeeker } from '../../src/library/adapters/follow-count-work.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { createFollowCountPager } from '../../src/library/adapters/follow-count-scheduler.ts';

test('failed homes preserve the four-lane sweep, committed wakes and the next page', async () => {
  let at = 0;
  let idleChecks = 0;
  let active = 0;
  let peak = 0;
  const visited: number[] = [];
  const frontiers: number[] = [];
  const probes: number[] = [];
  const advance = createFollowCountPager(
    {
      async idle() {
        return ++idleChecks > 1;
      },
      async homes(after, size) {
        frontiers.push(after);
        return Array.from({ length: Math.min(size, 33 - after) }, (_, i) => after + i + 1);
      },
      async sample(homes) {
        if (homes[0] === 0) throw new Error('sample failed');
        return homes.filter((home) => home === 33);
      },
      async accountHome(after) {
        probes.push(after);
        return probes.length === 1 ? 77 : null;
      },
      async maintain(home) {
        visited.push(home);
        peak = Math.max(peak, ++active);
        await Promise.resolve();
        active--;
        if (home === 0 && at === 0) throw Object.assign(new Error('busy'), { reason: 'contention' });
        return home === 4 && visited.filter((value) => value === 4).length === 1;
      },
    },
    () => at,
  );
  await expect(advance()).rejects.toThrow('sample failed');
  expect(peak).toBe(4);
  expect(visited.toSorted((a, b) => a - b)).toEqual(Array.from({ length: 32 }, (_, i) => i));
  expect(await advance()).toBe(true);
  expect(visited.slice(32)).toEqual([77, 4]);
  await advance();
  expect(frontiers).toEqual([-1, 31]);
  expect(visited.slice(34)).toEqual([33]);
  expect(await advance()).toBe(false);
  expect(probes).toEqual([-1, 77]);
  at = 1_000;
  await advance();
  expect(visited.slice(35)).toEqual([0]);
  expect(idleChecks).toBe(1);
  at = 10_000;
  expect(await advance()).toBe(false);
  expect(idleChecks).toBe(2);
  expect(frontiers).toEqual([-1, 31]);
});

test('a failed installed-home read resumes its frontier while hot homes keep making progress', async () => {
  const frontiers: number[] = [];
  const visited: number[] = [];
  const advance = createFollowCountPager(
    {
      async idle() {
        throw new Error('idle observation unavailable');
      },
      async homes(after, size) {
        frontiers.push(after);
        if (frontiers.length === 2) throw new Error('page unavailable');
        return after === -1 ? Array.from({ length: size }, (_, i) => i) : [32];
      },
      async sample(homes) {
        return homes.slice(0, 1);
      },
      async accountHome() {
        return null;
      },
      async maintain(home) {
        visited.push(home);
        return home === 0;
      },
    },
    () => 0,
  );
  await expect(advance()).rejects.toThrow('idle observation unavailable');
  await advance();
  await expect(advance()).rejects.toThrow('page unavailable');
  await advance();
  await advance();
  expect(frontiers).toEqual([-1, 31, 31]);
  expect(visited).toEqual([0, 0, 0, 32]);
});

test('same-home account work rotates over tied timestamps and wraps without refreshing the oldest change', async () => {
  const db = await openIsolatedDatabase();
  const pool = createPool(db.url);
  try {
    const route = 0xfff1;
    const home = route >> 4;
    const [blocked, next] = [newId(route), newId(route)].sort();
    const tail = newId(route + 2);
    await pool.query(
      `INSERT INTO library.follow_count_account_work(route,account_id,oldest_pending_at)
       VALUES ($1,$2,'2026-01-01 00:00:00.000001+00'), ($1,$3,'2026-01-01 00:00:00.000001+00'),
              ($4,$5,'2026-01-01 00:00:00.000002+00')`,
      [route, blocked, next, route + 2, tail],
    );
    const seek = followCountAccountSeeker(pool);
    expect(await seek(home)).toBe(blocked);
    expect(await seek(home - 1)).toBeNull();
    expect(await seek(home)).toBe(next);
    expect(await seek(home)).toBe(tail);
    expect(await seek(home)).toBe(blocked);
    expect(await followCountAccountSeeker(pool)(home)).toBe(blocked);
  } finally {
    await pool.end();
    await db.close();
  }
});
