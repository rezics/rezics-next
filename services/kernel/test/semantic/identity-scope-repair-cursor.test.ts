import { expect, test } from 'bun:test';
import { createPool } from '../../src/database/pool.ts';
import { createSemanticMaintenancePoll } from '../../src/semantic/maintenance-work.ts';
import {
  nextIdentityScopeRepairHome,
  nextIdentityScopeRepairTarget,
} from '../../src/semantic/identity-scoped-observations.ts';

test('fair repair rotates bounded scheduling cursors without an eventless domain command', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  try {
    const before = (await pool.query('SELECT position FROM core.partition WHERE partition_no=0')).rows;
    const first = await nextIdentityScopeRepairHome(pool);
    // An interrupted turn leaves every unstarted home for the next worker.
    const second = await nextIdentityScopeRepairHome(pool);
    expect(second).toBe((first + 1) % 4096);
    expect(await nextIdentityScopeRepairTarget(pool, 4095)).toBeNull();
    expect((await pool.query('SELECT position FROM core.partition WHERE partition_no=0')).rows).toEqual(before);
  } finally {
    await pool.end();
  }
});

test('a minute of scope repair retries the same home and admits at most sixteen pages', async () => {
  const pool = createPool(process.env.DATABASE_URL!, { max: 1 });
  try {
    let time = 59_999;
    const homes: number[] = [];
    const poll = createSemanticMaintenancePoll(
      pool,
      'identity_scopes',
      () => {
        let attempts = 0;
        let home: number | undefined;
        return async () => {
          if (home === undefined) {
            home = await nextIdentityScopeRepairHome(pool);
            homes.push(home);
          }
          if (homes.length === 1 && ++attempts < 3) throw new Error('interrupted after selection');
          return true;
        };
      },
      () => time,
    );
    expect(await poll()).toBe(false);
    time = 60_000;
    await expect(poll()).rejects.toThrow('interrupted after selection');
    time += 1_000;
    await expect(poll()).rejects.toThrow('interrupted after selection');
    time += 1_999;
    expect(await poll()).toBe(false);
    time++;
    for (let i = 0; i < 16; i++) expect(await poll()).toBe(i < 15);
    expect(await poll()).toBe(false);
    expect(homes).toEqual(Array.from({ length: 16 }, (_, index) => (homes[0]! + index) % 4096));
  } finally {
    await pool.end();
  }
});
