import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { createNativeReleaseItemAuthority } from '../../src/composition/economy-release-item.ts';
import { createPool } from '../../src/database/pool.ts';
import { createNativeMarket } from '../../src/economy/storage/market-runner.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { newId } from '../../src/route/route.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { createRealAccess } from '../semantic/real-access.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { bookFixtureDatabase } from './fixtures/book-reconciliation-native.ts';

test('Launcher publication and per-copy approval qualify items while withdrawal prevents new intake', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated Kernel test database');
  const pool = createPool(url);
  try {
    const sellerId = newId(0x6532);
    const actions = ['exposure:open', 'launcher:publish', 'launcher:withdraw'];
    const auth = await createRealAccess(pool, { curator: newId(0x6531), seller: sellerId }, actions);
    await bootstrapRelease(pool, bundledRelease);
    for (const action of actions) await auth.grant(PLATFORM_RESOURCE, 'curator', action);
    const kernel = createKernel({
      access: auth.access,
      pool,
      routeKey: new Uint8Array(32).fill(31),
      receiptKeys: testReceiptKeys(),
      requestDeadlineMs: 30_000,
      writeRate: auth.writeRate,
      ratePeer: () => '127.0.0.1',
    });
    const send = (path: string, method: 'GET' | 'POST', body?: object) =>
      kernel.handle(
        new Request(`http://kernel.test${path}`, {
          method,
          headers: {
            ...(method === 'POST'
              ? {
                  authorization: `Bearer ${auth.bearer('curator')}`,
                  'idempotency-key': JSON.stringify(crypto.randomUUID()),
                }
              : {}),
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );

    const packageId = `economy-fixtures.puzzle-${crypto.randomUUID().slice(0, 8)}`;
    const releaseId = 'v1.0.0';
    const provenance = {
      repository: 'https://github.com/example/fixture-puzzle',
      commit: 'a'.repeat(40),
      license: 'MIT',
    };
    const release = { packageId, releaseId };
    const listingPath = `/v1/launcher/packages/${packageId}/releases`;
    const exactPath = `${listingPath}/${releaseId}`;
    const bookId = `release-credit:${crypto.randomUUID()}`;
    const itemHomeId = `release-items:${crypto.randomUUID()}`;
    const decisions = new Map<string, string>();
    const market = createNativeMarket(bookFixtureDatabase(pool), {
      bookId,
      itemHomeId,
      releaseItems: createNativeReleaseItemAuthority(pool, async (input) => {
        expect(input).toMatchObject({ homeId: itemHomeId, release, provenance });
        const decisionId = input.holderId === sellerId ? decisions.get(input.itemId) : undefined;
        return decisionId ? { decisionId, policyVersion: 'open-copy-v1' } : null;
      }),
    });
    const register = (itemId: string) => market.item.registerReleaseItem({ itemId, holderId: sellerId, release });
    decisions.set('approved-copy', 'approval-1');
    expect(await register('approved-copy')).toEqual({ kind: 'not_eligible' });

    // The Launcher curator releases the source without granting Economy permission to any item copy.
    expect((await send('/v1/platform/exposure/launcher_distribution:open', 'POST')).status).toBe(200);
    const published = await send(listingPath, 'POST', {
      package: { id: packageId, kind: 'native-game', title: 'Fixture Puzzle', publisher: 'REZICS', summary: '' },
      release: {
        packageId,
        id: releaseId,
        version: '1.0.0',
        compatibility: { kind: 'native-game' },
        requires: [],
        provenance,
        artifacts: [
          { platform: 'linux', arch: 'x64', url: 'https://example.test/puzzle', size: 128, sha256: 'b'.repeat(64) },
        ],
      },
    });
    expect(published.status, await published.text()).toBe(201);
    expect(await (await send(exactPath, 'GET')).json()).toMatchObject({ packageId, id: releaseId, provenance });

    // Only the independently approved copy gains native item eligibility and a retained source snapshot.
    expect(await register('published-only')).toEqual({ kind: 'not_eligible' });
    expect(await register('approved-copy')).toEqual({ kind: 'ok', value: { itemId: 'approved-copy' } });
    const accepted = await market.item.readItem('approved-copy');
    expect(accepted).toMatchObject({
      holderId: sellerId,
      marketable: true,
      generation: 1n,
      releaseSource: { ...release, ...provenance, decisionId: 'approval-1', policyVersion: 'open-copy-v1' },
    });

    // The same release can supply a copy whose issuer forbids resale.
    decisions.set('bound-copy', 'approval-bound');
    expect(
      await market.item.registerReleaseItem({
        itemId: 'bound-copy',
        holderId: sellerId,
        release,
        marketable: false,
      }),
    ).toMatchObject({ kind: 'ok' });
    expect(await market.item.readItem('bound-copy')).toMatchObject({
      marketable: false,
      definitionId: accepted!.definitionId,
    });
    expect(await register('bound-copy')).toEqual({ kind: 'conflict' });

    // Withdrawal closes the source for new intake and leaves the accepted copy's evidence stable.
    decisions.set('later-copy', 'approval-2');
    expect((await send(`${exactPath}:withdraw`, 'POST')).status).toBe(200);
    expect((await send(exactPath, 'GET')).status).toBe(404);
    expect(await register('later-copy')).toEqual({ kind: 'not_eligible' });
    expect(await market.item.readItem('later-copy')).toBeNull();
    expect(await market.item.readItem('approved-copy')).toEqual(accepted);
  } finally {
    await pool.end();
  }
}, 120_000);
