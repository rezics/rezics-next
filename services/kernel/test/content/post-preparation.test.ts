import { expect, test } from 'bun:test';
import { Pool } from 'pg';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import { prepareSiblingPosts, withPostListing } from '../../src/content/post-preparation.ts';
import { markQueryAccountedPool } from '../../src/database/pool.ts';

function visit<T>(pool: Pool, deadline: number, ids: string[], prepare: (id: string) => Promise<T>) {
  return withPostListing(pool, () => prepareSiblingPosts(pool, deadline, ids, prepare));
}

test('overlap blocks additional groups even between checkouts and after the peer leaves', async () => {
  const pool = new Pool({ max: 8 });
  const deadline = Date.now() + 10_000;
  const release = Promise.withResolvers<void>();
  const started: string[] = [];
  const first = visit(pool, deadline, ['a', 'b', 'c', 'd', 'h', 'i'], async (id) => {
    started.push(id);
    if (id === 'a') await release.promise;
    if (id === 'd') {
      await Promise.resolve();
      expect(started).toEqual(['a', 'b', 'c', 'd']);
    }
    return id;
  });
  try {
    expect(started).toEqual(['a', 'b', 'c']);
    let active = 0;
    const second = await visit(pool, deadline, ['e', 'f', 'g'], async (id) => {
      expect(++active).toBe(1);
      await Promise.resolve();
      active--;
      return id;
    });
    expect(second).toEqual(['e', 'f', 'g']);
    expect(started).toEqual(['a', 'b', 'c']);
  } finally {
    release.resolve();
    expect(await first).toEqual(['a', 'b', 'c', 'd', 'h', 'i']);
    await pool.end();
  }
});

test('a failed preparation drains the started group and never dispatches the next one', async () => {
  const pool = new Pool({ max: 4 });
  const deadline = Date.now() + 10_000;
  const release = Promise.withResolvers<void>();
  const started: string[] = [];
  const error = new AccessUnavailableError('overloaded');
  let finished = false;
  let settled = false;
  const read = visit(pool, deadline, ['a', 'b', 'c'], async (id) => {
    started.push(id);
    if (id === 'b') throw error;
    await release.promise;
    finished = true;
  }).finally(() => {
    settled = true;
  });
  try {
    await Promise.resolve();
    expect(started).toEqual(['a', 'b']);
    expect(settled).toBeFalse();
    release.resolve();
    await expect(read).rejects.toBe(error);
    expect(finished).toBeTrue();
    expect(started).toEqual(['a', 'b']);
    const next: string[] = [];
    const retry = visit(pool, deadline, ['d', 'e'], async (id) => next.push(id));
    expect(next).toEqual(['d', 'e']);
    await retry;
  } finally {
    release.resolve();
    await pool.end();
  }
});

test('metered preparation remains sequential and an expired pass never starts', async () => {
  const pool = new Pool({ max: 10 });
  markQueryAccountedPool(pool);
  const started: string[] = [];
  const run = (deadline: number) =>
    visit(pool, deadline, ['a', 'b'], async (id) => started.push(id));
  try {
    await expect(run(0)).rejects.toBeInstanceOf(AccessUnavailableError);
    expect(started).toHaveLength(0);
    const page = run(Date.now() + 10_000);
    expect(started).toEqual(['a']);
    await page;
    expect(started).toEqual(['a', 'b']);
  } finally {
    await pool.end();
  }
});
