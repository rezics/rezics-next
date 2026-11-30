import { afterAll, expect, test } from 'bun:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Pool } from 'pg';
import { createAccess } from '../../src/access/index.ts';
import {
  createNativeEconomyPrediction,
  readEconomyPredictionConfig,
} from '../../src/composition/economy-prediction.ts';
import type { PredictionReadPort } from '../../src/economy/prediction/contract.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { assetId, marketId, ok, predictionFixture, sourceId } from './fixtures/prediction-native.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated Kernel test database');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());

test('the mounted prediction read requires a current direct grant and shows only the caller’s position', async () => {
  const fixture = await predictionFixture(pool);
  await fixture.grant(fixture.no);
  ok(await fixture.prediction.back(fixture.backing));
  const issuer = 'https://auth.prediction.economy.test';
  const audience = 'https://api.rezics.test';
  const { publicKey, privateKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), alg: 'ES256', kid: 'economy-prediction-access' };

  function sign(accountId: string, scope = 'spot:read') {
    return new SignJWT({
      client_id: 'web',
      authn_epoch: 1,
      scope,
      auth_time: Math.floor(Date.now() / 1000),
      amr: ['pwd'],
    })
      .setProtectedHeader({ alg: 'ES256', typ: 'at+jwt', kid: jwk.kid })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(accountId)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);
  }

  function mount(economyPrediction?: PredictionReadPort) {
    return createKernel({
      pool,
      routeKey: new Uint8Array(32),
      tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(31)]]) },
      receiptKeys: testReceiptKeys(),
      requestDeadlineMs: 30_000,
      ...(economyPrediction === undefined ? {} : { economyPrediction }),
      access: (config) =>
        createAccess({
          ...config,
          auth: { issuer, audience, jwksUrl: `${issuer}/jwks`, fetch: async () => Response.json({ keys: [jwk] }) },
        }),
    });
  }

  const path = `http://kernel.test/v1/economy/prediction/${marketId}`;
  function request(kernel: ReturnType<typeof mount>, token?: string) {
    return kernel.handle(
      new Request(path, {
        headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
      }),
    );
  }

  const [ownerToken, viewerToken, ordinaryToken, missingScope] = await Promise.all([
    sign(fixture.yes),
    sign(fixture.viewer),
    sign(fixture.ordinary),
    sign(fixture.yes, 'wallet:read'),
  ]);
  const settings = {
    KERNEL_ECONOMY_PREDICTION_MODE: 'test',
    KERNEL_ECONOMY_PREDICTION_ASSET_ID: assetId,
    KERNEL_ECONOMY_PREDICTION_SOURCE_ID: sourceId,
  };
  expect(readEconomyPredictionConfig({ ...settings, NODE_ENV: 'production' })).toBeUndefined();
  expect(readEconomyPredictionConfig({ ...settings, NODE_ENV: 'development' })).toEqual({
    mode: 'test',
    assetId,
    sourceId,
  });
  const inactive = mount();
  expect((await request(inactive, ownerToken)).status).toBe(404);
  const active = mount(
    createNativeEconomyPrediction(pool, { mode: 'test', bookId: fixture.bookId, node: 'b', assetId, sourceId }),
  );
  expect((await request(active)).status).toBe(403);
  expect((await request(active, missingScope)).status).toBe(403);
  const ungranted = await request(active, ordinaryToken);
  expect(ungranted.status).toBe(403);
  expect(await ungranted.json()).toMatchObject({ code: 'platform_closed' });

  const [owner, viewer] = await Promise.all([request(active, ownerToken), request(active, viewerToken)]);
  expect(owner.status).toBe(200);
  expect(owner.headers.get('cache-control')).toBe('private, no-store');
  expect(await owner.json()).toMatchObject({
    marketId,
    sourceUrl: fixture.terms.sourceUrl,
    position: { side: 'yes', stake: '17', result: null },
  });
  expect(viewer.status).toBe(200);
  expect(await viewer.json()).toMatchObject({ marketId, position: null });

  await fixture.revoke(fixture.yes);
  const revoked = await request(active, ownerToken);
  expect(revoked.status).toBe(403);
  expect(await revoked.json()).toMatchObject({ code: 'platform_closed' });
}, 45_000);
