import { expect, test } from 'bun:test';
import type { Principal } from '../../../../specs/follow-counts-driver.ts';
import { bootstrapFollowCountOwner } from '../../src/library/follow-count-source.ts';
import { routeOf } from '../../src/route/route.ts';
import { assertGrowthAccessPaths, checkGrowth } from '../support/growth.ts';
import { COLD_BACKEND_DISCARD_LIMIT } from '../support/growth-config.ts';
import { createFollowCountsDriver } from './support/follow-counts-driver.ts';

test('native bootstrap first pages retain bounded work and durable continuation at 128 times 1/4/16 keys', async () => {
  const driver = await createFollowCountsDriver();
  try {
    const fixture = await driver.fixture('collection');
    const { world } = driver;
    const targets: string[] = [];
    const owners: Principal[] = [];
    const warmups = 1;
    const repetitions = 5;
    const scales = [1, 4, 16] as const;
    const slots = warmups + repetitions + COLD_BACKEND_DISCARD_LIMIT;
    // Vary the edge history alone. Provision the same roster of homes for
    // each scale up front, including cold-backend spares. Creating accounts
    // inside grow also grows both small account and owner relations.
    const roster = new Map<number, Principal[]>();
    for (const scale of scales) {
      const principals: Principal[] = [];
      for (let slot = 0; slot < slots; slot++) principals.push(await world.native.principal(3840 + slot));
      roster.set(scale, principals);
    }
    let prepared: Principal | undefined;
    // Only setup may replay a temporarily unavailable response. Each
    // closure owns one signed operation with a single receipt key.
    async function seed(send: () => Promise<Response>) {
      let response = await send();
      for (let replay = 0; replay < 2 && response.status === 503; replay++) {
        await response.arrayBuffer();
        response = await send();
      }
      return response;
    }
    async function seedOwner(owner: Principal, scale: number) {
      const as = await driver.reauthenticate(owner);
      for (const id of targets.slice(0, 128 * scale)) {
        const headers = { 'Idempotency-Key': JSON.stringify(crypto.randomUUID()) };
        const response = await seed(() =>
          driver.request(as.credential, `/v1/follows/${id}`, {
            method: 'PUT',
            headers,
          }),
        );
        expect(response.status).toBe(200);
      }
      owners.push(as);
    }
    async function preparePage() {
      const as = owners.shift();
      if (!as) throw new Error('Missing seeded bootstrap owner');
      await driver.requireOwnerBootstrap(as);
      return as;
    }
    async function page(as: Principal) {
      const result = await bootstrapFollowCountOwner(
        { pool: world.native.pool, client: world.native.workClient },
        as.accountId,
      );
      expect(result).toEqual({ examined: 100, complete: false });
      const checkpoint = (
        await world.native.pool.query(
          `SELECT bootstrap_upper,bootstrap_after,bootstrap_complete FROM library.follow_count_owner
         WHERE route=$1 AND account_id=$2`,
          [routeOf(as.accountId), as.accountId],
        )
      ).rows[0];
      expect(checkpoint.bootstrap_complete).toBe(false);
      expect(checkpoint.bootstrap_after).not.toBeNull();
      expect(checkpoint.bootstrap_upper).not.toBeNull();
      return result;
    }
    const report = await checkGrowth(world.native.growth, {
      name: 'Follow native bounded bootstrap first page and same-client continuation',
      scales,
      warmups,
      repetitions,
      bounds: { statements: 'constant', rows: 'constant', blocks: 'logarithmic' },
      includeBackends: true,
      // runOperationalTransaction commits the read-only authority clock first,
      // then one serializable owner page with its continuation on the same client.
      // Include the transaction-local scan settings before both ordered reads.
      attempts: { commands: 2, serialStatements: [1, 10] },
      async grow(_db, scale) {
        // A complete signed scale can outlive the previous access token.
        // Obtain ordinary credentials for the same identities before use.
        const manager = await driver.reauthenticate(fixture.manager);
        while (targets.length < 128 * scale) {
          const headers = {
            'Idempotency-Key': JSON.stringify(crypto.randomUUID()),
            'content-type': 'application/json',
          };
          const response = await seed(() =>
            driver.request(manager.credential, '/v1/collections', {
              method: 'POST',
              headers,
              body: JSON.stringify({ title: 'Native bootstrap target', visibility: 'public' }),
            }),
          );
          expect(response.status).toBe(201);
          targets.push((await response.json()).collection.id);
        }
        expect(new Set(targets).size).toBe(128 * scale);
        // Thousands of signed PUTs are seeding, outside every capture. Keep a
        // fresh owner for each possible run, including discarded cold backends.
        owners.length = 0;
        for (const as of roster.get(scale)!) await seedOwner(as, scale);
      },
      async warmup() {
        return page(await preparePage());
      },
      async prepare() {
        prepared = await preparePage();
      },
      async operation() {
        if (!prepared) throw new Error('Native bootstrap page was not prepared');
        return page(prepared);
      },
    });
    expect(report.samples.map(({ scale }) => scale)).toEqual([1, 4, 16]);
    assertGrowthAccessPaths(report.name, report.samples, [
      'library.follow',
      'library.follow_count_source',
      'library.follow_count_owner',
    ]);
    for (const sample of report.samples) {
      expect(sample.cost.plans).toBeGreaterThan(0);
      expect(sample.attempts?.commands).toBe(2);
      // A large cost at the smallest scale can mask a suffix sort under a
      // growth-only check. Each run reads one upper key and one full page.
      for (const run of sample.repetitions) expect(run.relations['library.follow']?.rows).toBe(101);
    }
  } finally {
    await driver.close();
  }
}, 2_400_000);
