import { expect, test } from 'bun:test';
import { pairedCanonicalKeyset } from '../../src/search/canonical-keyset.ts';
import { createIdentityMappingFixture } from '../semantic/support/identity-epoch-mapping.ts';
import { release } from '../semantic/support/identity-epoch.ts';

test('Search brackets hydration with released identity observations of the same ordered originals', async () => {
  const fixture = await createIdentityMappingFixture({ poolMax: 1, url: process.env.DATABASE_URL! });
  try {
    const original = (await fixture.create('Window original', 0x9d10)).subject;
    const survivor = (await fixture.create('Window survivor', 0x9d20)).subject;
    const subjects = [original, survivor];
    await fixture.bootstrapHomes(subjects.map(({ id }) => id));

    const stable = pairedCanonicalKeyset();
    expect((await stable.open(fixture.pool, subjects)).status).toBe('ready');
    // A real commit in the same home changes its outbox position alone.
    await fixture.create('Another original', 0x9d10);
    expect((await stable.confirm(fixture.pool, subjects)).status).toBe('ready');

    const reordered = pairedCanonicalKeyset();
    expect((await reordered.open(fixture.pool, subjects)).status).toBe('ready');
    expect((await reordered.confirm(fixture.pool, [survivor, original])).status).toBe('preparing');

    const changed = pairedCanonicalKeyset();
    expect((await changed.open(fixture.pool, subjects)).status).toBe('ready');
    await fixture.admit({ kind: 'merge', redirected: original.id, survivor: survivor.id, release: release.digest });
    expect((await changed.confirm(fixture.pool, subjects)).status).toBe('preparing');
  } finally {
    await fixture.close();
  }
}, 60_000);
