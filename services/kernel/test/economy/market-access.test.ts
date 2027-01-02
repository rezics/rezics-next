import { afterAll, beforeAll, expect, test } from 'bun:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { createAccess } from '../../src/access/index.ts';
import { createNativeEconomyMarket, readEconomyMarketConfig } from '../../src/composition/economy-market.ts';
import { createNativeEconomyInventory, createNativeEconomyLedger } from '../../src/composition/economy.ts';
import { reconcileBook } from '../../src/economy/storage/book-reconciliation.ts';
import { createNativeMarket } from '../../src/economy/storage/market-runner.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { openApiDocument } from '../../src/http/openapi.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { bookFixtureDatabase } from './fixtures/book-reconciliation-native.ts';
import { insertRetainedTrades, retainedTrade } from './fixtures/market-trades.ts';

const issuer = 'https://auth.market.test';
const audience = 'https://api.rezics.test';
const seller = newId(0x6531);
const buyer = newId(0x6532);
const viewer = newId(0x6533);
const ordinary = newId(0x6534);
const firstParticipant = newId(0x6535);
const secondParticipant = newId(0x6536);
const feeAccountId = crypto.randomUUID();
const bookId = `http-market:${crypto.randomUUID()}`;
const itemHomeId = `http-items:${crypto.randomUUID()}`;
const marketScope = ['market:read', 'market:list', 'market:buy', 'market:cancel'];
const base = '/v1/economy/market';
const inventoryPath = '/v1/economy/inventory/items';
const inventoryScope = ['inventory:read'];
const tradePath = `${base}/trades`;
const itemPath = (itemId: string) => `${base}/items/${itemId}`;
const assetId = 'test-market-credit';
const price = '9007199254740993';
let signer: (account: string, scopes: readonly string[]) => Promise<string>;
let db: GrowthDatabase;
let app: ReturnType<typeof createKernel>;
let closedApp: ReturnType<typeof createKernel>;
let native: ReturnType<typeof createNativeEconomyMarket>;
let ledger: ReturnType<typeof createNativeEconomyLedger>;
let mount: (market?: typeof native.port) => ReturnType<typeof createKernel>;

function marketFor(binding = { bookId, itemHomeId }) {
  return createNativeEconomyMarket(db.pool, {
    ...binding,
    node: 'b',
    feeAccountId,
    feeBps: 2500n,
    policyVersion: 12n,
  });
}

async function grant(account: string, action = 'gate:economy') {
  await db.admin.query(
    `INSERT INTO access.resource_grant (route, resource_id, subject_id, subject_kind, action, valid, transaction_id)
     VALUES (0, $1, $2, 'identity', $3, '(,)', $2)`,
    [GLOBAL_CONTEXT.id, account, action],
  );
}

async function revoke(account: string) {
  await db.admin.query(
    "DELETE FROM access.resource_grant WHERE route=0 AND resource_id=$1 AND subject_id=$2 AND action='gate:economy'",
    [GLOBAL_CONTEXT.id, account],
  );
}

beforeAll(async () => {
  db = await openGrowthDatabase();
  const { publicKey, privateKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), alg: 'ES256', kid: 'economy-market-access' };
  signer = (sub, scopes) =>
    new SignJWT({
      client_id: 'web',
      authn_epoch: 1,
      scope: scopes.join(' '),
      auth_time: Math.floor(Date.now() / 1000),
      amr: ['pwd'],
    })
      .setProtectedHeader({ alg: 'ES256', kid: jwk.kid, typ: 'at+jwt' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(sub)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);

  for (const id of [seller, buyer, viewer, ordinary, firstParticipant, secondParticipant]) {
    await db.admin.query(
      "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
      [routeOf(id), id],
    );
  }
  for (const account of [seller, buyer, viewer, firstParticipant, secondParticipant]) await grant(account);
  await grant(ordinary, 'gate:any');
  native = marketFor();
  ledger = createNativeEconomyLedger(db.pool, bookId);
  mount = (market) =>
    createKernel({
      pool: db.pool,
      routeKey: new Uint8Array(32),
      requestDeadlineMs: 30_000,
      tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(37)]]) },
      ...(market === undefined
        ? {}
        : {
            economyMarket: market,
            economyInventory: createNativeEconomyInventory(db.pool, {
              bookId: market.bookId,
              itemHomeId: market.itemHomeId,
              node: 'b',
            }),
          }),
      writeRate: {
        async spend() {
          return { allowed: true as const };
        },
      },
      access: (config) =>
        createAccess({
          ...config,
          auth: { issuer, audience, jwksUrl: `${issuer}/jwks`, fetch: async () => Response.json({ keys: [jwk] }) },
        }),
    });
  app = mount(native.port);
  closedApp = mount();
  expect(await ledger.provisionAsset({ id: assetId, scale: 0, transferable: true })).toMatchObject({ kind: 'ok' });
  expect(
    await ledger.issue({ accountId: buyer, assetId, amount: '9007199254741093', operationId: 'issue' }),
  ).toMatchObject({ kind: 'ok' });
}, 90_000);

afterAll(async () => {
  await db?.close();
});

async function request(path: string, token?: string, command?: { key: string; body: object }, kernel = app) {
  return kernel.handle(
    new Request(`http://kernel.test${path}`, {
      method: command ? 'POST' : 'GET',
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(command ? { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(command.key) } : {}),
      },
      ...(command ? { body: JSON.stringify(command.body) } : {}),
    }),
  );
}

const listingCommand = (itemId: string, key: string, amount = price) => ({
  key,
  body: { itemId, generation: '1', assetId, amount },
});
const operation = (key: string, revision = '0') => ({ key, body: { revision } });

async function marketOperations(token: string, accountId: string) {
  const response = await app.handle(
    new Request('http://kernel.test/v1/viewerActions', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ resources: [{ type: 'access.account', id: accountId }] }),
    }),
  );
  expect(response.status).toBe(200);
  const { resources } = await response.json();
  const account = resources.find((resource: { id: string }) => resource.id === accountId);
  return account?.viewerActions?.flatMap((action: { operations: string[] }) => action.operations) ?? [];
}

test('asset choices are bounded by the market book and transferability, independent of any wallet balance', async () => {
  const alternate = `choices:${crypto.randomUUID()}`;
  const terms = createNativeEconomyLedger(db.pool, alternate);
  const kernel = mount(marketFor({ bookId: alternate, itemHomeId }).port);
  for (const asset of [
    { id: 'a-credit', scale: 2, transferable: true },
    { id: 'b-locked', scale: 1, transferable: false },
    { id: 'c-points', scale: 0, transferable: true },
  ])
    await terms.provisionAsset(asset);
  const path = `${base}/payment-assets?limit=1`;
  const reader = await signer(viewer, ['market:read']);
  expect((await request(path, await signer(viewer, ['market:list']), undefined, kernel)).status).toBe(403);
  const first = await request(path, reader, undefined, kernel);
  expect(first.headers.get('cache-control')).toBe('private, no-store');
  expect(await first.json()).toEqual({ assets: [{ assetId: 'a-credit', scale: 2 }], next: 'a-credit' });
  expect(await (await request(path + '&after=a-credit', reader, undefined, kernel)).json()).toEqual({
    assets: [{ assetId: 'c-points', scale: 0 }],
    next: null,
  });
});

test('private market trades a separately eligible published release and recovers its native item delivery', async () => {
  const sellerToken = await signer(seller, marketScope);
  const buyerToken = await signer(buyer, marketScope);
  const viewerToken = await signer(viewer, marketScope);
  const readOnly = await signer(seller, ['market:read']);
  const sellerInventory = await signer(seller, inventoryScope);
  const buyerInventory = await signer(buyer, inventoryScope);
  const writeOnly = await signer(seller, ['market:list', 'market:cancel']);
  const ordinaryToken = await signer(ordinary, marketScope);
  const listingRequest = listingCommand('first-item', 'listing');
  const release = { packageId: 'fixtures.open-game', releaseId: '1.0.0' };
  const provenance = { repository: 'https://source.example/open-game', commit: 'a'.repeat(40), license: 'MIT' };
  const decisionId = 'open-game-copy-1';
  let policyVersion = '1';
  let eligibleItem = '';
  const registration = { itemId: 'first-item', holderId: seller, release };
  const database = bookFixtureDatabase(db.pool);
  const intake = createNativeMarket(database, {
    bookId,
    itemHomeId,
    releaseItems: {
      async findPublishedRelease(reference) {
        return reference.packageId === release.packageId && reference.releaseId === release.releaseId
          ? { ...release, ...provenance }
          : null;
      },
      async findEligibility(input) {
        expect(input).toMatchObject({ homeId: itemHomeId, release, provenance });
        return input.itemId === eligibleItem && input.holderId === seller ? { decisionId, policyVersion } : null;
      },
    },
  });

  // The admitted seller needs a separate eligibility decision for this published release and item.
  expect(await native.custody.registerReleaseItem(registration)).toEqual({ kind: 'not_eligible' });
  expect(await intake.item.registerReleaseItem(registration)).toEqual({ kind: 'not_eligible' });
  expect((await request(itemPath(registration.itemId), sellerToken)).status).toBe(404);
  expect((await request(`${base}/listings`, sellerToken, listingRequest)).status).toBe(404);
  eligibleItem = registration.itemId;
  expect(
    await intake.item.registerReleaseItem({ ...registration, release: { ...release, releaseId: 'missing' } }),
  ).toEqual({ kind: 'not_eligible' });
  expect(await intake.item.registerReleaseItem({ ...registration, holderId: viewer })).toEqual({
    kind: 'not_eligible',
  });
  const register = () => intake.item.registerReleaseItem(registration);
  const accepted = { kind: 'ok' as const, value: { itemId: registration.itemId } };
  expect(await Promise.all([register(), register()])).toEqual([accepted, accepted]);
  policyVersion = '2';
  expect(await register()).toEqual({ kind: 'conflict' });
  policyVersion = '1';
  eligibleItem = 'second-copy';
  expect(await intake.item.registerReleaseItem({ ...registration, itemId: eligibleItem })).toEqual({
    kind: 'conflict',
  });
  expect(await intake.item.readItem(eligibleItem)).toBeNull();
  eligibleItem = registration.itemId;

  const paths = Object.entries(openApiDocument(app).paths).filter(([path]) => path.startsWith(`${base}/`));
  expect(openApiDocument(app).paths[`${base}/payment-assets`]?.get).toMatchObject({
    operationId: 'market.read_payment_assets',
    'x-action': 'market:read',
  });
  expect(openApiDocument(app).paths[`${base}/items/{itemId}`]?.get).toMatchObject({
    operationId: 'market.read_owned_item',
    'x-action': 'market:read',
  });
  for (const [, path] of paths)
    for (const entry of Object.values(path)) {
      expect(entry).toMatchObject({ 'x-exposure': 'gate:economy', security: [{ bearerAuth: [] }] });
    }
  const ownedPath = itemPath(registration.itemId);
  const itemName = `${release.packageId} · ${release.releaseId}`;
  const unreserved = {
    itemId: registration.itemId,
    itemName,
    generation: '1',
    marketable: true,
    reserved: false,
    listing: null,
  };
  const owned = await request(ownedPath, readOnly);
  expect(owned.status).toBe(200);
  expect(owned.headers.get('cache-control')).toBe('private, no-store');
  expect(await owned.json()).toEqual(unreserved);
  expect((await request(ownedPath)).status).toBe(403);
  expect((await request(ownedPath, ordinaryToken)).status).toBe(403);
  expect((await request(ownedPath, writeOnly)).status).toBe(403);
  expect((await request(ownedPath, sellerToken, undefined, closedApp)).status).toBe(503);
  expect((await request(`${ownedPath}?holderId=${seller}`, viewerToken)).status).toBe(404);
  expect(await marketOperations(sellerToken, seller)).toEqual(
    expect.arrayContaining(['market.read_owned_item', 'market.list', 'market.cancel']),
  );
  expect(await marketOperations(ordinaryToken, ordinary)).not.toContain('market.read_owned_item');
  expect((await request(`${base}/listings`, undefined, listingRequest)).status).toBe(403);
  expect((await request(`${base}/listings`, ordinaryToken, listingRequest)).status).toBe(403);
  expect((await request(`${base}/listings`, readOnly, listingRequest)).status).toBe(403);
  expect((await request(`${base}/listings`, sellerToken, listingRequest, closedApp)).status).toBe(503);
  expect((await request(`${base}/listings`, viewerToken, listingRequest)).status).toBe(404);
  expect(
    (
      await request(`${base}/listings`, sellerToken, {
        ...listingRequest,
        body: { ...listingRequest.body, feeAccountId: viewer },
      })
    ).status,
  ).toBe(400);
  const posted = await request(`${base}/listings`, sellerToken, listingRequest);
  expect(posted.status).toBe(200);
  const { listingId } = (await posted.json()) as { listingId: string };
  expect(await (await request(`${base}/listings`, sellerToken, listingRequest)).json()).toEqual({ listingId });
  expect((await request(`${base}/listings`, sellerToken, listingCommand('first-item', 'listing', '42'))).status).toBe(
    422,
  );
  const listingPath = `${base}/listings/${listingId}`;
  const listed = await request(listingPath, buyerToken);
  expect(listed.status).toBe(200);
  const discovered = await request(`${base}/listings`, viewerToken);
  expect(discovered.status).toBe(200);
  expect(await discovered.json()).toMatchObject({
    listings: [{ listingId, amount: price, status: 'open' }],
    next: null,
  });
  expect(listed.headers.get('cache-control')).toBe('private, no-store');
  expect(await listed.json()).toMatchObject({
    listingId,
    amount: price,
    generation: '1',
    revision: '0',
    status: 'open',
  });
  expect(await (await request(ownedPath, sellerToken)).json()).toMatchObject({
    ...unreserved,
    reserved: true,
    listing: { listingId, amount: price, revision: '0', status: 'open' },
  });
  expect((await request(ownedPath, buyerToken)).status).toBe(404);

  // Inventory reveals the exact release without the approval evidence or the owner's identity.
  const copy = {
    itemId: registration.itemId,
    definitionId: `release:${release.packageId}:${release.releaseId}`,
    generation: '1',
    marketable: true,
    reserved: true,
    listingId,
    release,
  };
  expect(await (await request(inventoryPath, sellerInventory)).json()).toEqual({ items: [copy], next: null });
  expect((await request(ownedPath, sellerInventory)).status).toBe(403);
  expect((await request(inventoryPath, sellerToken)).status).toBe(403);
  await revoke(seller);
  expect((await request(`${listingPath}/purchases`, buyerToken, operation('buy'))).status).toBe(404);
  expect((await request(listingPath, sellerToken)).status).toBe(403);
  expect((await request(ownedPath, sellerToken)).status).toBe(403);
  expect(await marketOperations(sellerToken, seller)).not.toContain('market.read_owned_item');
  const unbought = await db.admin.query('SELECT count(*)::int AS n FROM economy.market_trade WHERE book_id=$1', [
    bookId,
  ]);
  expect(unbought.rows[0]).toEqual({ n: 0 });
  await grant(seller);
  const buy = () => request(`${listingPath}/purchases`, buyerToken, operation('buy'));
  const [bought, replayed] = await Promise.all([buy(), buy()]);
  expect([bought.status, replayed.status]).toEqual([200, 200]);
  const { tradeId } = (await bought.json()) as { tradeId: string };
  const replay = await replayed.json();
  expect(replay).toEqual({ tradeId });
  expect((await request(`${listingPath}/purchases`, buyerToken, operation('buy', '1'))).status).toBe(422);
  expect((await request(listingPath, viewerToken)).status).toBe(404);
  expect((await request(`${listingPath}/purchases`, viewerToken, operation('hidden'))).status).toBe(404);
  expect((await request(`${base}/trades/${tradeId}`, viewerToken)).status).toBe(404);
  expect((await request(`${base}/trades/${tradeId}`, ordinaryToken)).status).toBe(403);
  expect((await request(`${base}/trades/${tradeId}`, sellerToken)).status).toBe(200);
  expect(await (await request(ownedPath, sellerToken)).json()).toMatchObject({
    ...unreserved,
    reserved: true,
    listing: { listingId, revision: '1', status: 'purchased' },
  });

  expect(await (await request(inventoryPath, sellerInventory)).json()).toEqual({
    items: [{ ...copy, listingId: null }],
    next: null,
  });

  // The item home delivers after escrow, then loses its acknowledgement to the market worker.
  expect(await native.sweep(8)).toMatchObject({
    acknowledged: [`market:prepare_item:${tradeId}`, `market:prepare_funds:${tradeId}`],
    retry: [],
  });
  expect(await ledger.readBalance({ accountId: buyer, assetId })).toMatchObject({
    kind: 'ok',
    value: { posted: '9007199254741093', held: price, available: '100' },
  });
  expect(await native.sweep(8)).toMatchObject({
    decisions: [{ tradeId, kind: 'commit' }],
    acknowledged: [`market:escrow_funds:${tradeId}`],
    retry: [],
  });
  const deliveryId = `market:deliver_item:${tradeId}`;
  const itemOwner = { kind: 'item', id: itemHomeId } as const;
  const claimId = crypto.randomUUID();
  expect(await intake.market.claim(itemOwner, deliveryId, claimId)).toMatchObject({ kind: 'ok' });
  const deliver = () => intake.item.execute({ bookId, instructionId: deliveryId, claimId });
  const delivered = await deliver();
  expect(delivered).toMatchObject({ kind: 'ok', value: { observedGeneration: 2n } });
  expect(await deliver()).toEqual(delivered);
  const exactCopy = inventoryPath + '?itemId=' + encodeURIComponent(registration.itemId);
  expect(await (await request(exactCopy, sellerInventory)).json()).toEqual({ items: [], next: null });
  expect(await (await request(exactCopy, buyerInventory)).json()).toEqual({
    items: [
      {
        ...copy,
        generation: '2',
        listingId: null,
        reserved: false,
        transfers: [{ generation: '2', received: true, decidedAt: expect.any(String) }],
      },
    ],
    next: null,
  });
  expect(await (await request(inventoryPath, sellerInventory)).json()).toEqual({ items: [], next: null });
  expect(await (await request(inventoryPath, buyerInventory)).json()).toEqual({
    items: [{ ...copy, generation: '2', listingId: null, reserved: false }],
    next: null,
  });
  expect(await (await request(`${tradePath}/${tradeId}`, buyerToken)).json()).toMatchObject({ status: 'committing' });

  const expiry = await db.admin.query(
    `UPDATE economy.market_work SET available_at = statement_timestamp()
     WHERE book_id = $1 AND instruction_id = $2 AND claim_id = $3 AND status = 'pending'`,
    [bookId, deliveryId, claimId],
  );
  expect(expiry.rowCount).toBe(1);
  const restarted = createNativeMarket(database, { bookId, itemHomeId });
  expect(await restarted.resumeTrade(tradeId)).toMatchObject({
    kind: 'ok',
    value: { acknowledged: [deliveryId], retry: [] },
  });
  expect(await restarted.resumeTrade(tradeId)).toMatchObject({
    kind: 'ok',
    value: { acknowledged: [`market:release_proceeds:${tradeId}`], retry: [] },
  });
  expect(await restarted.resumeTrade(tradeId)).toEqual({
    kind: 'ok',
    value: { decisions: [], acknowledged: [], retry: [] },
  });
  expect(await deliver()).toEqual({ kind: 'unproved_work' });
  const receipt = {
    tradeId,
    listingId,
    itemId: registration.itemId,
    itemName,
    scale: 0,
    status: 'completed',
    assetId,
    amount: price,
    fee: '2251799813685248',
    sellerNet: '6755399441055745',
  };
  // Both participants read the settled test-credit receipt. Only the buyer now owns the actual copy.
  expect((await request(ownedPath, sellerToken)).status).toBe(404);
  expect(await (await request(ownedPath, buyerToken)).json()).toEqual({ ...unreserved, generation: '2' });
  expect((await request(`${tradePath}/${tradeId}`, viewerToken)).status).toBe(404);
  for (const token of [buyerToken, sellerToken]) {
    const exact = await request(`${tradePath}/${tradeId}`, token);
    expect(exact.status).toBe(200);
    expect(await exact.json()).toEqual(receipt);
    const audit = await request(tradePath, token);
    expect(audit.status).toBe(200);
    expect(audit.headers.get('cache-control')).toBe('private, no-store');
    expect(await audit.json()).toMatchObject({ trades: [{ tradeId, status: 'completed', amount: price }], next: null });
  }
  expect(await register()).toEqual(accepted);
  expect(await native.custody.readItem('first-item')).toMatchObject({
    holderId: buyer,
    generation: 2n,
    releaseSource: { ...release, ...provenance, decisionId, policyVersion },
  });
  expect(await ledger.readBalance({ accountId: buyer, assetId })).toMatchObject({
    kind: 'ok',
    value: { posted: '100', held: '0', available: '100' },
  });
  expect(await ledger.readBalance({ accountId: seller, assetId })).toMatchObject({
    kind: 'ok',
    value: { posted: '6755399441055745' },
  });
  expect(await ledger.readBalance({ accountId: feeAccountId, assetId })).toMatchObject({
    kind: 'ok',
    value: { posted: '2251799813685248' },
  });
  const settled = await db.admin.query(
    'SELECT count(*)::int AS n FROM economy.market_funds_receipt WHERE book_id=$1 AND trade_id=$2',
    [bookId, tradeId],
  );
  expect(settled.rows[0]).toEqual({ n: 3 });
  expect(await reconcileBook(database, { bookId, deadline: Date.now() + 5000 })).toMatchObject({
    kind: 'consistent',
    findingCount: 0,
    assets: [{ assetId, journalNet: '0' }],
  });
  await revoke(buyer);
  expect((await request(`${base}/trades/${tradeId}`, buyerToken)).status).toBe(403);
  expect((await request(`${listingPath}/purchases`, buyerToken, operation('buy'))).status).toBe(403);
}, 90_000);

test('participants page private receipts by exact start time and trade ID within their book and home', async () => {
  const at = 9007199254740993n;
  const scopes = ['market:read'];
  const firstToken = await signer(firstParticipant, scopes);
  const secondToken = await signer(secondParticipant, scopes);
  const foreignToken = await signer(viewer, scopes);
  const ordinaryToken = await signer(ordinary, scopes);
  const wrongScope = await signer(firstParticipant, ['market:list']);
  const fixtures = [
    ['2', at, 'committing'],
    ['1', at, 'preparing'],
    ['3', at - 1n, 'aborting'],
    ['4', at - 2n, 'completed'],
    ['5', at - 3n, 'aborted'],
  ] as const;
  const otherHome = `other-items:${crypto.randomUUID()}`;
  const otherBook = `other-market:${crypto.randomUUID()}`;
  await createNativeEconomyLedger(db.pool, otherBook).provisionAsset({ id: assetId, scale: 3, transferable: true });
  const seed = (tradeId: string, startedAt: bigint, overrides: Partial<Parameters<typeof retainedTrade>[0]> = {}) =>
    retainedTrade({
      bookId,
      itemHomeId,
      buyerId: firstParticipant,
      sellerId: secondParticipant,
      tradeId,
      startedAt,
      ...overrides,
    });
  await insertRetainedTrades(db.admin, [
    ...fixtures.map(([digit, startedAt, status], index) =>
      seed(digit.repeat(64), startedAt, {
        status,
        ...(index % 2 === 0 ? { buyerId: secondParticipant, sellerId: firstParticipant } : {}),
      }),
    ),
    seed('a'.repeat(64), at + 1n, { itemHomeId: otherHome }),
    seed('b'.repeat(64), at + 2n, { bookId: otherBook }),
  ]);
  const expected = fixtures.map(([digit, startedAt, status]) => ({
    tradeId: digit.repeat(64),
    listingId: digit.repeat(64),
    itemId: `item-${digit.repeat(16)}`,
    itemName: `item-${digit.repeat(16)}`,
    scale: 0,
    startedAt: startedAt.toString(),
    status,
    amount: price,
    assetId,
    fee: '2251799813685248',
    sellerNet: '6755399441055745',
  }));
  expect(openApiDocument(app).paths[tradePath]?.get).toMatchObject({
    operationId: 'market.read_trades',
    'x-action': 'market:read',
  });
  for (const token of [undefined, ordinaryToken, wrongScope])
    expect((await request(tradePath, token)).status).toBe(403);
  expect((await request(tradePath, firstToken, undefined, closedApp)).status).toBe(503);
  expect(await (await request(tradePath, foreignToken)).json()).toEqual({ trades: [], next: null });
  expect(await (await request(tradePath, secondToken)).json()).toEqual({ trades: expected, next: null });
  const { startedAt: _startedAt, ...individual } = expected[0]!;
  expect(await (await request(`${tradePath}/${individual.tradeId}`, firstToken)).json()).toEqual(individual);
  for (const limit of [0, 101, 1.5])
    expect((await request(`${tradePath}?limit=${limit}`, firstToken)).status).toBe(400);

  let cursor: string | null = null;
  let originalCursor = '';
  const address = (position: string | null, limit = 1) =>
    `${tradePath}?limit=${limit}${position ? `&cursor=${encodeURIComponent(position)}` : ''}`;
  for (const expectedTrade of expected) {
    const page = await request(address(cursor), firstToken);
    expect(page.status).toBe(200);
    expect(page.headers.get('cache-control')).toBe('private, no-store');
    const { trades, next } = (await page.json()) as { trades: unknown[]; next: string | null };
    expect(trades).toEqual([expectedTrade]);
    cursor = next;
    if (!originalCursor && cursor) originalCursor = cursor;
  }
  expect(cursor).toBeNull();
  expect(originalCursor).not.toBe('');

  const mismatches = [
    await request(address(originalCursor, 2), firstToken),
    await request(address(originalCursor), secondToken),
  ];
  for (const [binding, digit] of [
    [{ bookId, itemHomeId: otherHome }, 'a'],
    [{ bookId: otherBook, itemHomeId }, 'b'],
  ] as const) {
    const alternate = mount(marketFor(binding).port);
    const response = await request(tradePath, firstToken, undefined, alternate);
    expect(await response.json()).toMatchObject({ trades: [{ tradeId: digit.repeat(64) }], next: null });
    mismatches.push(await request(address(originalCursor), firstToken, undefined, alternate));
  }
  for (const invalid of mismatches) {
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ code: 'invalid_cursor' });
  }
  await revoke(firstParticipant);
  expect((await request(address(originalCursor), firstToken)).status).toBe(403);
  expect(await (await request(tradePath, secondToken)).json()).toEqual({ trades: expected, next: null });
}, 90_000);

test('listing cancellation stays with the current seller and replays without another custody release', async () => {
  const sellerToken = await signer(seller, marketScope);
  const viewerToken = await signer(viewer, marketScope);
  const ownedPath = itemPath('second-item');
  expect(await native.custody.register({ itemId: 'second-item', holderId: seller, marketable: true })).toMatchObject({
    kind: 'ok',
  });
  const posted = await request(`${base}/listings`, sellerToken, listingCommand('second-item', 'listing-two', '30'));
  expect(posted.status).toBe(200);
  const { listingId } = (await posted.json()) as { listingId: string };
  const listingPath = `${base}/listings/${listingId}`;
  expect(await (await request(ownedPath, sellerToken)).json()).toMatchObject({
    reserved: true,
    listing: { listingId, revision: '0', status: 'open' },
  });
  expect((await request(`${listingPath}/cancel`, viewerToken, operation('cancel'))).status).toBe(404);
  expect(await (await request(`${listingPath}/cancel`, sellerToken, operation('cancel'))).json()).toEqual({
    listingId,
  });
  expect(await (await request(`${listingPath}/cancel`, sellerToken, operation('cancel'))).json()).toEqual({
    listingId,
  });
  expect((await request(`${listingPath}/cancel`, sellerToken, operation('different'))).status).toBe(422);
  expect((await request(listingPath, viewerToken)).status).toBe(404);
  expect(await (await request(ownedPath, sellerToken)).json()).toMatchObject({
    reserved: true,
    listing: { listingId, revision: '1', status: 'cancelled' },
  });
  expect((await native.sweep(8)).acknowledged).toEqual([`market:cancel:${listingId}`]);
  expect((await native.sweep(8)).acknowledged).toEqual([]);
  expect(await (await request(ownedPath, sellerToken)).json()).toMatchObject({ reserved: false, listing: null });
  expect(await (await request(listingPath, sellerToken)).json()).toMatchObject({ status: 'cancelled' });
});

test('an owner reads exact market eligibility and a hold without learning another book or item home', async () => {
  const token = await signer(seller, marketScope);
  const itemId = 'unmarketable-item';
  const otherItem = 'held-in-another-book';
  const otherBook = `book:${crypto.randomUUID()}`;
  const otherHome = `items:${crypto.randomUUID()}`;
  const remote = marketFor({ bookId, itemHomeId: otherHome });
  expect(await remote.custody.register({ itemId, holderId: seller, marketable: true })).toMatchObject({ kind: 'ok' });
  expect((await request(itemPath(itemId), token)).status).toBe(404);
  expect(await native.custody.register({ itemId, holderId: seller, marketable: false })).toMatchObject({ kind: 'ok' });
  expect(await (await request(itemPath(itemId), token)).json()).toEqual({
    itemId,
    itemName: itemId,
    generation: '1',
    marketable: false,
    reserved: false,
    listing: null,
  });
  expect(await native.custody.register({ itemId: otherItem, holderId: seller, marketable: true })).toMatchObject({
    kind: 'ok',
  });
  expect(
    await native.custody.reserveListing({
      itemId: otherItem,
      bookId: otherBook,
      listingId: 'existing-hold',
      holderId: seller,
      generation: 1n,
      reservationId: 'existing-hold',
      protectedUntil: BigInt(Date.now()) + 60_000n,
    }),
  ).toMatchObject({ kind: 'ok' });
  const owned = {
    itemId: otherItem,
    itemName: otherItem,
    generation: '1',
    marketable: true,
    reserved: true,
    listing: null,
  };
  expect(await (await request(itemPath(otherItem), token)).json()).toEqual(owned);

  // An expired, unprepared reservation no longer blocks a new listing.
  const aged = await db.admin.query(
    'UPDATE economy.market_item_listing SET protected_until = 1 WHERE home_id = $1 AND book_id = $2 AND listing_id = $3',
    [itemHomeId, otherBook, 'existing-hold'],
  );
  expect(aged.rowCount).toBe(1);
  expect(await (await request(itemPath(otherItem), token)).json()).toEqual({ ...owned, reserved: false });
});

test('Inventory seeks only the holder’s copies and rechecks grant, scope and cursor on every page', async () => {
  const token = await signer(viewer, inventoryScope);
  const registration = { holderId: viewer, itemId: 'copy-a', definitionId: 'figurine', marketable: false };
  const second = { ...registration, itemId: 'copy-b', marketable: true };
  expect(await native.custody.register(registration)).toMatchObject({ kind: 'ok' });
  expect(await native.custody.register({ ...registration, definitionId: 'other' })).toEqual({ kind: 'conflict' });
  expect(await native.custody.register(second)).toMatchObject({ kind: 'ok' });
  expect(
    await native.custody.reserveManagedListing({
      ...second,
      bookId: 'test:auction',
      listingId: 'auction-copy-b',
      reservationId: 'auction-hold',
      generation: 1n,
    }),
  ).toMatchObject({ kind: 'ok' });

  const first = await request(`${inventoryPath}?limit=1`, token);
  expect(first.headers.get('cache-control')).toBe('private, no-store');
  const { items, next } = await first.json();
  const copy = {
    itemId: registration.itemId,
    definitionId: registration.definitionId,
    generation: '1',
    marketable: false,
    reserved: false,
    listingId: null,
    release: null,
  };
  expect(items).toEqual([copy]);
  expect(next).toBeString();
  const query = `?limit=1&cursor=${encodeURIComponent(next)}`;
  const continuation = inventoryPath + query;
  expect((await request(continuation + '&itemId=copy-b', token)).status).toBe(400);
  expect(await (await request(inventoryPath + '?itemId=copy-b', token)).json()).toEqual({
    items: [{ ...copy, itemId: second.itemId, marketable: true, reserved: true, transfers: [] }],
    next: null,
  });
  expect(await (await request(continuation, token)).json()).toEqual({
    items: [{ ...copy, itemId: second.itemId, reserved: true, marketable: true }],
    next: null,
  });
  expect((await request(continuation, await signer(seller, inventoryScope))).status).toBe(400);
  expect((await request(continuation, await signer(ordinary, inventoryScope))).status).toBe(403);
  expect((await request('/v1/economy/inventory/balances' + query, token)).status).toBe(400);
  const other = mount(marketFor({ bookId, itemHomeId: 'other-home' }).port);
  expect((await request(continuation, token, undefined, other)).status).toBe(400);
  expect(await marketOperations(token, viewer)).toEqual(
    expect.arrayContaining(['inventory.items', 'inventory.balances']),
  );
  await revoke(viewer);
  try {
    expect((await request(continuation, token)).status).toBe(403);
    expect(await marketOperations(token, viewer)).not.toContain('inventory.items');
  } finally {
    await grant(viewer);
  }
});

test('market configuration has no default and requires complete owner and fee bindings', () => {
  expect(readEconomyMarketConfig({})).toBeUndefined();
  const complete = {
    KERNEL_ECONOMY_MARKET_ITEM_HOME_ID: itemHomeId,
    KERNEL_ECONOMY_MARKET_FEE_ACCOUNT_ID: feeAccountId,
    KERNEL_ECONOMY_MARKET_FEE_BPS: '2500',
    KERNEL_ECONOMY_MARKET_POLICY_VERSION: '12',
  };
  expect(() => readEconomyMarketConfig({ ...complete, KERNEL_ECONOMY_MARKET_FEE_BPS: '10001' })).toThrow();
  expect(readEconomyMarketConfig({ KERNEL_ECONOMY_MARKET_ITEM_HOME_ID: itemHomeId })).toBeUndefined();
  expect(() => readEconomyMarketConfig({ KERNEL_ECONOMY_MARKET_FEE_ACCOUNT_ID: feeAccountId })).toThrow();
  expect(readEconomyMarketConfig(complete)).toEqual({ itemHomeId, feeAccountId, feeBps: 2500n, policyVersion: 12n });
});
