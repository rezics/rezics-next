import type { CommunityDriver, Fixture } from '../../../../../specs/community-driver.ts';
import { advanceRealmMemberCountSegment } from '../../../src/community/worker-pages.ts';
import { partitionOf, routeOf } from '../../../src/route/route.ts';
import type { GrowthDatabase } from '../../support/growth.ts';
import { closeCommunityDrivers, createCommunityDriver, worker } from '../community-driver.ts';

export type RealmMemberCountInitializationFixture = {
  readonly driver: CommunityDriver;
  readonly accounts: Fixture;
  readonly database: GrowthDatabase;
  readonly realmId: string;
  readonly route: number;
  readonly partition: number;
  readonly runSegment: (start?: number) => Promise<number>;
  readonly close: () => Promise<void>;
};

/** Observe one production segment on the shared Realm's pool while the child worker is stopped. */
export async function createRealmMemberCountInitializationFixture(): Promise<RealmMemberCountInitializationFixture> {
  let driver: CommunityDriver | undefined;
  let closing: Promise<void> | undefined;

  const close = () =>
    (closing ??= (async () => {
      const errors: unknown[] = [];
      for (const release of [async () => driver?.close(), closeCommunityDrivers]) {
        try {
          await release();
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length) throw new AggregateError(errors, 'Realm member-count fixture cleanup failed');
    })());

  try {
    driver = await createCommunityDriver();
    const accounts = await driver.provision();
    const { database, realmId } = await driver.growthFixture();
    await worker.stop();
    const route = routeOf(realmId);
    if (route === null) throw new TypeError('Growth Realm has no route');
    const partition = partitionOf(route);

    return {
      driver,
      accounts,
      database,
      realmId,
      route,
      partition,
      runSegment: (start = partition) => advanceRealmMemberCountSegment(database.pool, start),
      close,
    };
  } catch (error) {
    await close().catch((cleanup) => {
      throw new AggregateError([error, cleanup], 'Realm member-count fixture setup and cleanup failed');
    });
    throw error;
  }
}
