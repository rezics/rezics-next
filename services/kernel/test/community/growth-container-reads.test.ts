import { afterAll, beforeAll, expect, test } from 'bun:test';
import { newId, routeOf } from '../../src/route/route.ts';
import { axes, containerGrowthFixture, type ContainerGrowthFixture } from './growth-container-fixture.ts';

let f: ContainerGrowthFixture;
beforeAll(async () => {
  f = await containerGrowthFixture();
}, 120_000);
afterAll(async () => {
  await f?.close();
});

for (const axis of axes) {
  test(`missing and protected Realm reads stay bounded with independent ${axis} growth`, async () => {
    const selected = await f.community('protected');
    const unknown = newId(routeOf(selected.realm.realmId)!);
    await f.measure('community missing Realm read', selected, axis, async () => {
      const result = await f.call<Record<string, unknown>>('GET', `/v1/realms/${unknown}`, 404, f.owner);
      expect(result).toMatchObject({ code: 'not_found' });
      expect(result).not.toHaveProperty('realm');
    });
    for (const actor of [null, f.outsider]) {
      await f.measure(
        `community protected Realm read denied to ${actor ? 'outsider' : 'anonymous'}`,
        selected,
        axis,
        async () => {
          const result = await f.call<Record<string, unknown>>(
            'GET',
            `/v1/realms/${selected.realm.realmId}`,
            404,
            actor,
          );
          expect(result).toMatchObject({ code: 'not_found' });
          expect(result).not.toHaveProperty('realm');
        },
      );
    }
  }, 600_000);
}
