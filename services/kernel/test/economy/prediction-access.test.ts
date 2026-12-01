import { afterAll, expect, test } from 'bun:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Pool } from 'pg';
import { createAccess } from '../../src/access/index.ts';
import {
  createNativeEconomyPrediction,
  readEconomyPredictionConfig,
} from '../../src/composition/economy-prediction.ts';
import type { PredictionParticipantPort } from '../../src/economy/prediction/contract.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { assetId, marketId, observation, ok, predictionFixture, sourceId } from './fixtures/prediction-native.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated Kernel test database');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());

test('mounted prediction orders require own authority and keep consent and positions private', async () => {
  const fixture = await predictionFixture(pool);
  await fixture.grant(fixture.no);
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

  function mount(economyPrediction?: PredictionParticipantPort) {
    return createKernel({
      pool,
      routeKey: new Uint8Array(32),
      tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(31)]]) },
      receiptKeys: testReceiptKeys(),
      requestDeadlineMs: 30_000,
      writeRate: {
        async spend() {
          return { allowed: true as const };
        },
      },
      ...(economyPrediction === undefined ? {} : { economyPrediction }),
      access: (config) =>
        createAccess({
          ...config,
          auth: { issuer, audience, jwksUrl: `${issuer}/jwks`, fetch: async () => Response.json({ keys: [jwk] }) },
        }),
    });
  }

  const path = `http://kernel.test/v1/economy/prediction/${marketId}`;
  function request(kernel: ReturnType<typeof mount>, token?: string, order?: object) {
    return kernel.handle(
      new Request(order === undefined ? path : `${path}/orders`, {
        method: order === undefined ? 'GET' : 'POST',
        headers: {
          ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
          ...(order === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(order === undefined ? {} : { body: JSON.stringify(order) }),
      }),
    );
  }

  async function operations(kernel: ReturnType<typeof mount>, token: string) {
    const response = await kernel.handle(
      new Request('http://kernel.test/v1/viewerActions', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ resources: [{ type: 'access.account', id: fixture.yes }] }),
      }),
    );
    expect(response.status).toBe(200);
    const { resources } = await response.json();
    const own = resources.find((resource: { id: string }) => resource.id === fixture.yes);
    return own?.viewerActions?.flatMap((action: { operations: string[] }) => action.operations) ?? [];
  }

  const [ownerToken, yesToken, noToken, viewerToken, ordinaryToken, missingScope] = await Promise.all([
    sign(fixture.yes),
    sign(fixture.yes, 'spot:read spot:place'),
    sign(fixture.no, 'spot:read spot:place'),
    sign(fixture.viewer),
    sign(fixture.ordinary, 'spot:read spot:place'),
    sign(fixture.yes, 'wallet:read'),
  ]);
  const yes = { side: 'yes', stake: '17', expectedOpposingStake: '23' } as const;
  const no = { side: 'no', stake: '23', expectedOpposingStake: '17' } as const;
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
  expect((await request(inactive, yesToken, yes)).status).toBe(404);
  expect(await operations(inactive, yesToken)).not.toContain('prediction.place_order');
  const active = mount(
    createNativeEconomyPrediction(pool, { mode: 'test', bookId: fixture.bookId, node: 'b', assetId, sourceId }),
  );
  expect((await request(active)).status).toBe(403);
  expect((await request(active, missingScope)).status).toBe(403);
  expect(await operations(active, ownerToken)).toContain('prediction.read_market');
  expect(await operations(active, ownerToken)).not.toContain('prediction.place_order');
  expect(await operations(active, yesToken)).toContain('prediction.place_order');
  const ungranted = await request(active, ordinaryToken);
  expect(ungranted.status).toBe(403);
  expect(await ungranted.json()).toMatchObject({ code: 'platform_closed' });
  expect((await request(active, undefined, yes)).status).toBe(403);
  expect((await request(active, ownerToken, yes)).status).toBe(403);
  const ungrantedOrder = await request(active, ordinaryToken, yes);
  expect(ungrantedOrder.status).toBe(403);
  expect(await ungrantedOrder.json()).toMatchObject({ code: 'platform_closed' });
  expect((await request(active, yesToken, { ...yes, accountId: fixture.no })).status).toBe(400);

  const waiting = await request(active, yesToken, yes);
  expect(waiting.status).toBe(200);
  expect(waiting.headers.get('cache-control')).toBe('private, no-store');
  expect(await waiting.json()).toEqual({ ...yes, status: 'waiting' });
  const visibleOffer = await request(active, viewerToken);
  expect(visibleOffer.status).toBe(200);
  const visibleMarket = await visibleOffer.json();
  expect(visibleMarket).toMatchObject({ acceptingOrders: true, order: null, position: null });
  expect(visibleMarket.offer).toEqual(yes);
  expect((await request(active, noToken, { ...no, expectedOpposingStake: '18' })).status).toBe(409);
  const matched = await request(active, noToken, no);
  expect(matched.status).toBe(200);
  expect(await matched.json()).toEqual({ ...no, status: 'matched' });
  const replay = await request(active, noToken, no);
  expect(replay.status).toBe(200);
  expect(await replay.json()).toEqual({ ...no, status: 'matched' });
  const [owner, viewer] = await Promise.all([request(active, ownerToken), request(active, viewerToken)]);
  expect(owner.status).toBe(200);
  expect(owner.headers.get('cache-control')).toBe('private, no-store');
  expect(await owner.json()).toMatchObject({
    marketId,
    sourceUrl: fixture.terms.sourceUrl,
    acceptingOrders: false,
    order: { ...yes, status: 'matched' },
    offer: null,
    position: { side: 'yes', stake: '17', result: null },
  });
  expect(viewer.status).toBe(200);
  expect(await viewer.json()).toMatchObject({ marketId, order: null, offer: null, position: null });

  fixture.close();
  const evidence = observation('1', 'yes');
  ok(await fixture.prediction.recordObservation(evidence));
  fixture.endChallenge();
  const resolution = ok(await fixture.prediction.finalize(marketId));
  ok(await fixture.prediction.settle(marketId));
  const nativeReceipt = (await fixture.read(fixture.yes)).position!.result!;
  const [settled, unrelated] = await Promise.all([request(active, ownerToken), request(active, viewerToken)]);
  expect(settled.status).toBe(200);
  expect(await settled.json()).toMatchObject({
    state: 'resolved',
    resolution: { ...resolution, outcome: 'yes', reason: 'source_confirmed' },
    observations: [
      {
        observationId: evidence.observationId,
        sourceReference: evidence.sourceReference,
        sourceSha256: evidence.sourceSha256,
      },
    ],
    position: {
      result: {
        receiptId: `${resolution.id}/yes`,
        returnedUnits: '17',
        paidUnits: '23',
        terminalTransactionId: nativeReceipt.terminalTransactionId,
        payoutTransactionId: nativeReceipt.payoutTransactionId,
      },
    },
  });
  expect(unrelated.status).toBe(200);
  expect(await unrelated.json()).toMatchObject({ state: 'resolved', resolution, order: null, position: null });

  await fixture.revoke(fixture.yes);
  const revoked = await request(active, ownerToken);
  expect(revoked.status).toBe(403);
  expect(await revoked.json()).toMatchObject({ code: 'platform_closed' });
  const revokedReplay = await request(active, yesToken, yes);
  expect(revokedReplay.status).toBe(403);
  expect(await revokedReplay.json()).toMatchObject({ code: 'platform_closed' });
  expect(await operations(active, yesToken)).not.toContain('prediction.place_order');
}, 45_000);
