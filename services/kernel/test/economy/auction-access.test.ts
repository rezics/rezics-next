import { expect, test } from 'bun:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { createAccess } from '../../src/access/index.ts';
import { createNativeEconomyAuction, readEconomyAuctionConfig } from '../../src/composition/economy-auction.ts';
import { createEconomyLedger } from '../../src/economy/ledger.ts';
import { createNativeMarket } from '../../src/economy/storage/market-runner.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { openApiDocument } from '../../src/http/openapi.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { bookFixtureDatabase } from './fixtures/book-reconciliation-native.ts';

const path = '/v1/economy/market/auctions';

test('mounted auctions are opt-in and show only the viewer’s sealed bid', async () => {
  const db = await openGrowthDatabase();
  try {
    const seller = newId(0x6531);
    const buyer = newId(0x6532);
    const viewer = newId(0x6533);
    const ordinary = newId(0x6534);
    const issuer = 'https://auth.auction.test';
    const audience = 'https://api.rezics.test';
    const { publicKey, privateKey } = await generateKeyPair('ES256', { extractable: true });
    const jwk = { ...(await exportJWK(publicKey)), alg: 'ES256', kid: 'economy-auction-access' };
    function sign(accountId: string, scope = 'market:read market:list market:buy market:cancel') {
      return new SignJWT({
        client_id: 'web',
        authn_epoch: 1,
        scope,
        auth_time: Math.floor(Date.now() / 1000),
        amr: ['pwd'],
      })
        .setProtectedHeader({ alg: 'ES256', kid: jwk.kid, typ: 'at+jwt' })
        .setIssuer(issuer)
        .setAudience(audience)
        .setSubject(accountId)
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(privateKey);
    }
    for (const id of [seller, buyer, viewer, ordinary]) {
      await db.admin.query(
        "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
        [routeOf(id), id],
      );
      await db.admin.query(
        `INSERT INTO access.resource_grant (route, resource_id, subject_id, subject_kind, action, valid, transaction_id)
         VALUES (0, $1, $2, 'identity', $3, '(,)', $2)`,
        [GLOBAL_CONTEXT.id, id, id === ordinary ? 'gate:any' : 'gate:economy'],
      );
    }
    const market = { itemHomeId: `item:${crypto.randomUUID()}`, feeAccountId: crypto.randomUUID() };
    const bookId = `test:${crypto.randomUUID()}`;
    const env = { KERNEL_ECONOMY_AUCTION_MODE: 'test' };
    expect(readEconomyAuctionConfig({ ...env, NODE_ENV: 'production' }, market)).toBeUndefined();
    const config = readEconomyAuctionConfig({ ...env, NODE_ENV: 'development' }, market)!;
    const assetId = 'points';
    expect(config).toMatchObject({ assetIds: [assetId], feeBps: 0n, policyVersion: 1n });
    const { port } = createNativeEconomyAuction(db.pool, { ...config, bookId, node: 'b' });
    const database = bookFixtureDatabase(db.pool);
    const ledger = createEconomyLedger(database, bookId);
    expect(await ledger.provisionAsset({ id: assetId, scale: 0, transferable: true })).toMatchObject({ kind: 'ok' });
    expect(await ledger.issue({ accountId: buyer, assetId, amount: '50', operationId: 'fund' })).toMatchObject({
      kind: 'ok',
    });
    const itemId = 'authorized-item';
    const custody = createNativeMarket(database, { bookId, itemHomeId: market.itemHomeId }).item;
    expect(await custody.register({ itemId, holderId: seller, marketable: true })).toMatchObject({ kind: 'ok' });
    function mount(economyAuction?: typeof port) {
      return createKernel({
        pool: db.pool,
        routeKey: new Uint8Array(32),
        tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(41)]]) },
        receiptKeys: testReceiptKeys(),
        requestDeadlineMs: 30_000,
        ...(economyAuction === undefined ? {} : { economyAuction }),
        writeRate: {
          async spend() {
            return { allowed: true as const };
          },
        },
        access: (settings) =>
          createAccess({
            ...settings,
            auth: { issuer, audience, jwksUrl: `${issuer}/jwks`, fetch: async () => Response.json({ keys: [jwk] }) },
          }),
      });
    }

    const app = mount(port);
    function request(endpoint: string, token?: string, body?: object, kernel = app) {
      return kernel.handle(
        new Request(`http://kernel.test${endpoint}`, {
          method: body === undefined ? 'GET' : 'POST',
          headers: {
            ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    }
    const [sellerToken, buyerToken, viewerToken, ordinaryToken, buyerRead] = await Promise.all([
      sign(seller),
      sign(buyer),
      sign(viewer),
      sign(ordinary),
      sign(buyer, 'market:read'),
    ]);
    const closed = mount();
    expect((await request(path, buyerToken, undefined, closed)).status).toBe(404);
    expect(openApiDocument(closed).paths[path]).toBeUndefined();
    expect((await request(path)).status).toBe(403);
    expect((await request(path, ordinaryToken)).status).toBe(403);
    expect((await request(`${path}/options`, buyerToken)).status).toBe(200);

    const create = await request(path, sellerToken, {
      operationId: 'list',
      itemId,
      generation: '1',
      assetId,
      openingAmount: '30',
      closesAt: String(Date.now() + 60_000),
      feePolicyVersion: '1',
    });
    expect(create.status).toBe(200);
    expect(create.headers.get('cache-control')).toBe('private, no-store');
    const { auctionId } = await create.json();
    const detail = `${path}/${auctionId}`;
    const offer = { operationId: 'bid', assetId, amount: '50' };
    expect((await request(`${detail}/bids`, buyerRead, offer)).status).toBe(403);
    const bid = await request(`${detail}/bids`, buyerToken, offer);
    expect(bid.status).toBe(200);
    const receipt = await bid.json();
    expect(receipt).toMatchObject({ auctionId, amount: '50', feeAmount: '0', sellerAmount: '50' });

    for (const token of [sellerToken, viewerToken]) {
      const view = await request(detail, token);
      expect(view.status).toBe(200);
      const body = await view.json();
      expect(body).toMatchObject({ ownBid: null, settlement: null });
      expect(JSON.stringify(body)).not.toContain(receipt.bidId);
    }
    const mine = await request(`${path}/mine`, buyerRead);
    expect(mine.status).toBe(200);
    expect(await mine.json()).toMatchObject({ auctions: [{ auctionId, ownBid: { bidId: receipt.bidId } }] });
    await db.admin.query(
      "DELETE FROM access.resource_grant WHERE route=0 AND resource_id=$1 AND subject_id=$2 AND action='gate:economy'",
      [GLOBAL_CONTEXT.id, buyer],
    );
    expect((await request(`${detail}/bids`, buyerToken, offer)).status).toBe(403);
    expect((await request(detail, buyerToken)).status).toBe(403);
  } finally {
    await db.close();
  }
}, 90_000);
