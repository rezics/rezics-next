import { afterAll, beforeAll, expect, test } from 'bun:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createHash } from 'node:crypto';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { createAccess } from '../../src/access/index.ts';
import { createNativeEconomyTestFunding } from '../../src/composition/economy-test-funding.ts';
import type { EconomyWalletPort, WalletBalancePage } from '../../src/economy/contract.ts';
import {
  createNativeEconomyInventory,
  createNativeEconomyLedger,
  createNativeEconomyWallet,
} from '../../src/composition/economy.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { openApiDocument } from '../../src/http/openapi.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { openBroadEconomyAdmission } from './fixtures/broad-admission.ts';

const sender = newId(0x6201);
const receiver = newId(0x6202);
const ordinary = newId(0x6203);
const missing = newId(0x6204);
const nativeSender = newId(0x6205);
const nativeReceiver = newId(0x6206);
const receiptOwner = newId(0x6207);
const receiptReader = newId(0x6208);
const nativeSenderHandle = 'wallet-native-sender';
const nativeReceiverHandle = 'wallet-native-receiver';
const formerReceiverHandle = 'wallet-former-receiver';
const ordinaryHandle = 'wallet-ordinary-account';
const assetId = 'test-credit';
const walletsPath = '/v1/economy/wallets';
const walletPath = `${walletsPath}/${assetId}`;
const recipientPath = '/v1/economy/transfer-recipient';
const mockTransactionId = crypto.randomUUID();
const bookId = `http:${crypto.randomUUID()}`;
const issuer = 'https://auth.economy.test';
const audience = 'https://api.rezics.test';
const grant = 'gate:economy';
const scopes = ['wallet:read', 'wallet:transfer'];
const calls: Array<{ method: string; input: unknown }> = [];
const economy: EconomyWalletPort = {
  async listBalances(input) {
    calls.push({ method: 'listBalances', input });
    return { kind: 'ok', value: { balances: [], next: null } };
  },
  async readBalance(input) {
    calls.push({ method: 'readBalance', input });
    return {
      kind: 'ok',
      value: {
        asset: { id: input.assetId, scale: 0, transferable: true },
        posted: '9007199254740993',
        held: '0',
        restricted: '0',
        pending: '0',
        available: '9007199254740993',
      },
    };
  },
  async readStatement(input) {
    calls.push({ method: 'readStatement', input });
    return { kind: 'ok', value: { entries: [], next: null } };
  },
  async readStatementEntry(input) {
    calls.push({ method: 'readStatementEntry', input });
    return { kind: 'ok', value: null };
  },
  async transfer(input) {
    calls.push({ method: 'transfer', input });
    return { kind: 'ok', value: { operationId: input.operationId, transactionId: mockTransactionId } };
  },
};

let db: GrowthDatabase;
let app: ReturnType<typeof createKernel>;
let nativeApp: ReturnType<typeof createKernel>;
let mount: (port?: EconomyWalletPort) => ReturnType<typeof createKernel>;
let nativeWallet: EconomyWalletPort;
let ledger: ReturnType<typeof createNativeEconomyLedger>;
let senderToken: string;
let readOnlyToken: string;
let ordinaryToken: string;
let nativeSenderToken: string;
let inventoryToken: string;
let nativeReceiverToken: string;
let nativeTransferOnlyToken: string;
let receiptOwnerToken: string;
let receiptReaderToken: string;
let receiptTransferOnlyToken: string;
let closeBroadAdmission: (() => Promise<void>) | undefined;

function request(path: string, token?: string, recipientId?: string, kernel = app, amount = '9007199254740993') {
  return kernel.handle(
    new Request(`http://kernel.test${path}`, {
      method: recipientId === undefined ? 'GET' : 'POST',
      headers: {
        ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
        ...(recipientId === undefined
          ? {}
          : {
              'content-type': 'application/json',
              'idempotency-key': JSON.stringify('economy-transfer'),
            }),
      },
      ...(recipientId === undefined ? {} : { body: JSON.stringify({ recipientId, amount }) }),
    }),
  );
}

async function addGrant(accountId: string, action: string) {
  await db.admin.query(
    `INSERT INTO access.resource_grant
     (route, resource_id, subject_id, subject_kind, action, valid, transaction_id)
     VALUES (0, $1, $2, 'identity', $3, '(,)', $4)`,
    [GLOBAL_CONTEXT.id, accountId, action, Bun.randomUUIDv7()],
  );
}

async function claimHandle(accountId: string, handle: string, displayName: string) {
  await db.admin.query('UPDATE access.account SET handle=$3, display_name=$4 WHERE route=$1 AND account_id=$2', [
    routeOf(accountId),
    accountId,
    handle,
    displayName,
  ]);
  await db.admin.query(
    "INSERT INTO access.handle_claim(route,normalized_handle,account_id,state,transaction_id) VALUES ($1,$2,$3,'active',$3)",
    [handleRoute(handle), handle, accountId],
  );
}

function handleRoute(handle: string) {
  return createHash('sha256').update(handle).digest().readUInt16BE(0);
}

beforeAll(async () => {
  db = await openGrowthDatabase();
  const { publicKey, privateKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), alg: 'ES256', kid: 'economy-access' };
  const sign = (accountId: string, scopes: readonly string[]) =>
    new SignJWT({
      client_id: 'web',
      authn_epoch: 1,
      scope: scopes.join(' '),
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
  for (const id of [sender, receiver, ordinary, nativeSender, nativeReceiver, receiptOwner, receiptReader]) {
    await db.admin.query(
      "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
      [routeOf(id), id],
    );
  }
  await claimHandle(nativeSender, nativeSenderHandle, 'Native Sender');
  await claimHandle(nativeReceiver, nativeReceiverHandle, 'Native Receiver');
  await claimHandle(ordinary, ordinaryHandle, 'Ordinary Account');
  await db.admin.query(
    `INSERT INTO access.handle_claim
      (route, normalized_handle, account_id, state, reserved_until, former_until, transaction_id)
     VALUES ($1,$2,$3,'reserved',now() + interval '1 day',now() + interval '1 day',$3)`,
    [handleRoute(formerReceiverHandle), formerReceiverHandle, nativeReceiver],
  );
  [senderToken, readOnlyToken, ordinaryToken, nativeSenderToken, nativeReceiverToken, nativeTransferOnlyToken] =
    await Promise.all([
      sign(sender, scopes),
      sign(sender, ['wallet:read']),
      sign(ordinary, scopes),
      sign(nativeSender, scopes),
      sign(nativeReceiver, ['wallet:read']),
      sign(nativeSender, ['wallet:transfer']),
    ]);
  [receiptOwnerToken, receiptReaderToken, receiptTransferOnlyToken] = await Promise.all([
    sign(receiptOwner, ['wallet:read']),
    sign(receiptReader, ['wallet:read']),
    sign(receiptOwner, ['wallet:transfer']),
  ]);
  inventoryToken = await sign(nativeSender, ['inventory:read']);
  mount = (port?: EconomyWalletPort) =>
    createKernel({
      pool: db.pool,
      routeKey: new Uint8Array(32),
      ...(port === undefined
        ? {}
        : {
            economy: port,
            economyInventory: createNativeEconomyInventory(db.pool, { bookId, node: 'b' }),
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
  app = mount(economy);
  ledger = createNativeEconomyLedger(db.pool, bookId);
  nativeWallet = createNativeEconomyWallet(db.pool, { bookId, node: 'b' });
  nativeApp = mount(nativeWallet);
}, 90_000);

afterAll(async () => {
  try {
    await closeBroadAdmission?.();
  } finally {
    await db?.close();
  }
});

test('Economy admission, discovery and replay require the exact current account grant', async () => {
  const economyPaths = Object.entries(openApiDocument(app).paths).filter(([path]) => path.startsWith('/v1/economy/'));
  expect(economyPaths.length).toBeGreaterThan(0);
  for (const [, path] of economyPaths) {
    for (const operation of Object.values(path)) {
      expect(operation).toMatchObject({ 'x-exposure': grant, security: [{ bearerAuth: [] }] });
    }
  }
  await addGrant(ordinary, 'gate:any');
  closeBroadAdmission = await openBroadEconomyAdmission(db.admin);
  for (const token of [undefined, ordinaryToken, senderToken]) {
    for (const [suffix, recipientId] of [
      ['', undefined],
      ['/statement', undefined],
      ['/transfers', receiver],
    ] as const) {
      const denied = await request(`${walletPath}${suffix}`, token, recipientId);
      expect(denied.status).toBe(403);
      expect(await denied.json()).toMatchObject({ code: 'platform_closed' });
    }
  }
  expect(calls).toEqual([]);
  const hidden = await request('/v1/platform/exposure', ordinaryToken);
  expect(hidden.status).toBe(200);
  expect((await hidden.json()).admitted).not.toContain('economy');
  const hiddenDocument = await request('/v1/openapi.json', ordinaryToken);
  expect(hiddenDocument.status).toBe(200);
  const hiddenPaths = (await hiddenDocument.json()).paths;
  expect(hiddenPaths['/v1/economy/wallets/{assetId}']).toBeUndefined();
  expect(hiddenPaths[walletsPath]).toBeUndefined();

  await addGrant(sender, grant);
  await addGrant(receiver, grant);
  const admitted = await request('/v1/platform/exposure', senderToken);
  expect(admitted.status).toBe(200);
  expect((await admitted.json()).admitted).toContain('economy');
  const visibleDocument = await request('/v1/openapi.json', senderToken);
  expect(visibleDocument.status).toBe(200);
  expect((await visibleDocument.json()).paths['/v1/economy/wallets/{assetId}'].get['x-exposure']).toBe(grant);
  const balance = await request(walletPath, senderToken);
  expect(balance.status).toBe(200);
  expect(balance.headers.get('cache-control')).toBe('private, no-store');
  expect(await balance.json()).toMatchObject({
    posted: '9007199254740993',
    pending: '0',
    available: '9007199254740993',
  });
  expect((await request(`${walletPath}/statement?before=8&limit=3`, senderToken)).status).toBe(200);

  const transferPath = `${walletPath}/transfers`;
  expect((await request(transferPath, readOnlyToken, receiver)).status).toBe(403);
  for (const recipientId of [ordinary, missing]) {
    const rejected = await request(transferPath, senderToken, recipientId);
    expect(rejected.status).toBe(404);
    expect(await rejected.json()).toMatchObject({ code: 'not_found' });
  }
  const transferred = await request(transferPath, senderToken, receiver);
  expect(transferred.status).toBe(200);
  expect(await transferred.json()).toEqual({ operationId: 'economy-transfer', transactionId: mockTransactionId });

  await db.admin.query(
    "DELETE FROM access.resource_grant WHERE route = 0 AND resource_id = $1 AND subject_id = $2 AND action = 'gate:economy'",
    [GLOBAL_CONTEXT.id, sender],
  );
  expect((await request(transferPath, senderToken, receiver)).status).toBe(403);
  expect(calls).toEqual([
    { method: 'readBalance', input: { accountId: sender, assetId } },
    { method: 'readStatement', input: { accountId: sender, assetId, before: '8', limit: 3 } },
    {
      method: 'transfer',
      input: {
        accountId: sender,
        assetId,
        recipientId: receiver,
        amount: '9007199254740993',
        operationId: 'economy-transfer',
      },
    },
  ]);
});

test('an admitted account finds a recipient, transfers exact units once and each participant reads their receipt', async () => {
  await addGrant(nativeSender, grant);
  await addGrant(nativeReceiver, grant);
  expect(await ledger.provisionAsset({ id: assetId, scale: 0, transferable: true })).toMatchObject({ kind: 'ok' });
  expect(
    await ledger.issue({
      accountId: nativeSender,
      assetId,
      amount: '9007199254741005',
      operationId: 'opening',
    }),
  ).toMatchObject({ kind: 'ok' });

  // Resolve the recipient by their current exact handle before using their account identity in the command.
  const lookUp = (handle: string, token = nativeSenderToken) =>
    request(`${recipientPath}?handle=${encodeURIComponent(handle)}`, token, undefined, nativeApp);
  const match = await lookUp(nativeReceiverHandle.toUpperCase());
  expect(match.status).toBe(200);
  expect(match.headers.get('cache-control')).toBe('private, no-store');
  const recipient = (await match.json()) as { id: string; handle: string; displayName: string };
  expect(recipient).toEqual({ id: nativeReceiver, handle: nativeReceiverHandle, displayName: 'Native Receiver' });
  expect((await lookUp(nativeReceiverHandle, ordinaryToken)).status).toBe(403);
  expect((await lookUp(nativeSenderHandle, nativeReceiverToken)).status).toBe(403);
  for (const handle of [ordinaryHandle, 'missing-wallet-recipient', nativeSenderHandle, formerReceiverHandle]) {
    const unavailable = await lookUp(handle);
    expect(unavailable.status).toBe(404);
    expect(await unavailable.json()).toMatchObject({ code: 'not_found' });
  }

  // Recover the same receipt after an exact replay. Changed operands under the key conflict.
  const transferPath = `${walletPath}/transfers`;
  const send = (amount?: string) => request(transferPath, nativeSenderToken, recipient.id, nativeApp, amount);
  const transfer = await send();
  expect(transfer.status).toBe(200);
  const receipt = (await transfer.json()) as { operationId: string; transactionId: string };
  expect(receipt).toEqual({ operationId: 'economy-transfer', transactionId: expect.any(String) });
  const replay = await send();
  expect(replay.status).toBe(200);
  expect(await replay.json()).toEqual(receipt);
  const conflict = await send('9007199254740992');
  expect(conflict.status).toBe(422);
  expect(await conflict.json()).toMatchObject({ code: 'idempotency_conflict' });
  const senderWallet = await request(walletPath, nativeSenderToken, undefined, nativeApp);
  expect(senderWallet.status).toBe(200);
  expect(await senderWallet.json()).toMatchObject({ posted: '12', available: '12' });
  const receiverWallet = await request(walletPath, nativeReceiverToken, undefined, nativeApp);
  expect(receiverWallet.status).toBe(200);
  expect(await receiverWallet.json()).toMatchObject({
    posted: '9007199254740993',
    pending: '0',
    available: '9007199254740993',
  });
  const { transactionId } = receipt;
  const statementPath = `${walletPath}/statement`;
  const receiptPath = `${statementPath}/${transactionId}`;
  const read = (path: string, token: string) => request(path, token, undefined, nativeApp);

  // Each participant can use their statement to open the matching side of the original journal entry.
  const debit = await read(receiptPath, nativeSenderToken);
  expect(debit.status).toBe(200);
  expect(await debit.json()).toMatchObject({
    transactionId,
    operationId: 'economy-transfer',
    kind: 'transfer',
    postedDelta: '-9007199254740993',
    heldDelta: '0',
  });
  const statement = await read(statementPath, nativeReceiverToken);
  expect(statement.status).toBe(200);
  const { entries, next } = await statement.json();
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    transactionId,
    kind: 'transfer',
    postedDelta: '9007199254740993',
    heldDelta: '0',
  });
  expect(entries[0].operationId).not.toBe('economy-transfer');
  expect(next).toBeNull();
  const credit = await read(receiptPath, nativeReceiverToken);
  expect(credit.status).toBe(200);
  expect(await credit.json()).toEqual(entries[0]);
  expect((await read(receiptPath, nativeTransferOnlyToken)).status).toBe(403);

  // Removing the recipient's direct grant closes their receipt and prevents another replay by the sender.
  await db.admin.query(
    "DELETE FROM access.resource_grant WHERE route = 0 AND resource_id = $1 AND subject_id = $2 AND action = 'gate:economy'",
    [GLOBAL_CONTEXT.id, nativeReceiver],
  );
  try {
    expect((await lookUp(nativeReceiverHandle)).status).toBe(404);
    expect((await send()).status).toBe(404);
    expect((await read(receiptPath, nativeReceiverToken)).status).toBe(403);
    expect((await read(receiptPath, nativeSenderToken)).status).toBe(200);
  } finally {
    await addGrant(nativeReceiver, grant);
  }
});

test('signed wallet discovery pages native positions and pending-only assets without exposing other owners or controls', async () => {
  const pendingAsset = 'a-pending';
  const overlapAsset = 'b-dual';
  const promoAsset = 'c-promo';
  const zeroAsset = 'd-drained';
  const zeroPendingAsset = 'e-zero-pending';
  const foreignAsset = 'f-foreign';
  const unknownBalanceAsset = 'g-provisioned';
  const controlAsset = 'h-control';
  const moreAssets = Array.from({ length: 17 }, (_, index) => `w-${index.toString().padStart(2, '0')}`);
  const heldAsset = moreAssets.at(-1)!;
  const materials = new Set([pendingAsset, overlapAsset, zeroAsset, heldAsset]);
  for (const id of [
    pendingAsset,
    overlapAsset,
    zeroAsset,
    zeroPendingAsset,
    foreignAsset,
    unknownBalanceAsset,
    controlAsset,
    ...moreAssets,
  ]) {
    expect(
      await ledger.provisionAsset({ id, scale: 0, transferable: true, inventory: materials.has(id) }),
    ).toMatchObject({ kind: 'ok' });
  }
  for (const [id, accountId, amount] of [
    [overlapAsset, nativeSender, '9007199254740993'],
    [zeroAsset, nativeSender, '5'],
    [foreignAsset, nativeReceiver, '7'],
    ...moreAssets.map((id) => [id, nativeSender, '1'] as const),
  ] as const) {
    expect(
      await ledger.issue({ accountId, assetId: id, amount, operationId: `wallet-list-opening/${id}` }),
    ).toMatchObject({
      kind: 'ok',
    });
  }
  expect(
    await ledger.transfer({
      accountId: nativeSender,
      recipientId: nativeReceiver,
      assetId: zeroAsset,
      amount: '5',
      operationId: 'wallet-list-drain',
    }),
  ).toMatchObject({ kind: 'ok' });
  expect(
    await ledger.reserve({
      accountId: nativeSender,
      assetId: overlapAsset,
      holdId: 'wallet-list-hold',
      operationId: 'wallet-list-reserve',
      amount: '2',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }),
  ).toMatchObject({ kind: 'ok' });

  await db.admin.query(
    'INSERT INTO economy.pending_deposit (book_id, asset_id, wallet_id, units) VALUES ($1, $2, $3, 0)',
    [bookId, zeroPendingAsset, nativeSender],
  );
  await db.admin.query(
    `INSERT INTO economy.position (book_id, asset_id, account_id, account_role, posted)
     VALUES ($1, $2, $3, 'provider_clearing', -500)`,
    [bookId, controlAsset, nativeSender],
  );

  const pending = (id: string) =>
    createNativeEconomyTestFunding(db.pool, {
      bookId,
      assetId: id,
      mode: 'test',
      namespace: `wallet-list:${crypto.randomUUID()}`,
      node: 'b',
    });
  const only = pending(pendingAsset);
  for (const operationId of ['wallet-list-pending-1', 'wallet-list-pending-2']) {
    await only.port.begin({
      accountId: nativeSender,
      amount: '9223372036854775807',
      operationId,
      direction: 'deposit',
      deadline: Date.now() + 5000,
    });
  }
  const both = pending(overlapAsset);
  const { intentId } = await both.port.begin({
    accountId: nativeSender,
    amount: '3',
    operationId: 'wallet-list-overlap',
    direction: 'deposit',
    deadline: Date.now() + 5000,
  });

  const expiry = await db.admin.query<{ at: Date }>("SELECT statement_timestamp() + interval '2 seconds' AS at");
  const endsAt = expiry.rows[0]!.at.toISOString();
  const issuanceSource = 'promotional-campaign';
  const promo = { accountId: nativeSender, assetId: promoAsset, issuanceSource };
  expect(
    await ledger.provisionAssetProgram({
      id: promoAsset,
      scale: 0,
      transferable: false,
      programId: 'wallet-list-promo',
      version: '1',
      issuanceSource,
      supplyCap: '100',
      redeemable: true,
      expiresAt: endsAt,
    }),
  ).toMatchObject({ kind: 'ok' });
  expect(await ledger.enrollAssetProgramRecipient(promo)).toMatchObject({ kind: 'ok' });
  expect(await ledger.issueProgramUnits({ ...promo, amount: '8', sourceReference: 'wallet-list-award' })).toMatchObject(
    { kind: 'ok' },
  );
  await db.admin.query(
    'SELECT pg_sleep(GREATEST(EXTRACT(EPOCH FROM ($1::timestamptz - clock_timestamp())), 0) + 0.02)',
    [endsAt],
  );

  expect(await ledger.provisionAsset({ id: assetId, scale: 0, transferable: true, inventory: true })).toEqual({
    kind: 'operation_conflict',
  });
  expect(
    await ledger.reserve({
      accountId: nativeSender,
      assetId: heldAsset,
      holdId: 'all-materials',
      operationId: 'reserve-all-materials',
      amount: '1',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }),
  ).toMatchObject({ kind: 'ok' });

  async function page(query = '', token = nativeSenderToken): Promise<WalletBalancePage> {
    const response = await request(`${walletsPath}${query}`, token, undefined, nativeApp);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    return response.json() as Promise<WalletBalancePage>;
  }
  const first = await page('?limit=2');
  expect(first).toEqual({
    balances: [
      {
        asset: { id: pendingAsset, scale: 0, transferable: true },
        posted: '0',
        held: '0',
        restricted: '0',
        pending: '18446744073709551614',
        available: '0',
      },
      {
        asset: { id: overlapAsset, scale: 0, transferable: true },
        posted: '9007199254740993',
        held: '2',
        restricted: '0',
        pending: '3',
        available: '9007199254740991',
      },
    ],
    next: overlapAsset,
  });
  const second = await page(`?limit=2&after=${first.next}`);
  expect(second).toEqual({
    balances: [
      {
        asset: { id: promoAsset, scale: 0, transferable: false },
        posted: '8',
        held: '0',
        restricted: '8',
        pending: '0',
        available: '0',
      },
      {
        asset: { id: zeroAsset, scale: 0, transferable: true },
        posted: '0',
        held: '0',
        restricted: '0',
        pending: '0',
        available: '0',
      },
    ],
    next: zeroAsset,
  });
  for (const view of [...first.balances, ...second.balances]) {
    const point = await request(`${walletsPath}/${view.asset.id}`, nativeSenderToken, undefined, nativeApp);
    expect(point.status).toBe(200);
    expect(await point.json()).toEqual(view);
  }
  // No item home is installed here. Inventory still returns confirmed materials through the same book.
  const inventoryPath = '/v1/economy/inventory/balances';
  const inventory = (suffix = '') => request(inventoryPath + suffix, inventoryToken, undefined, nativeApp);
  expect((await request(inventoryPath, nativeSenderToken, undefined, nativeApp)).status).toBe(403);
  expect((await request(walletsPath, inventoryToken, undefined, nativeApp)).status).toBe(403);
  expect((await request('/v1/economy/inventory/items', inventoryToken, undefined, nativeApp)).status).toBe(404);
  const materialsPage = await inventory('?limit=1');
  expect(materialsPage.headers.get('cache-control')).toBe('private, no-store');
  const { balances, next } = await materialsPage.json();
  expect(balances).toEqual([first.balances[1]]);
  expect(next).toBeString();
  const continuation = `?limit=1&cursor=${encodeURIComponent(next)}`;
  expect(await (await inventory(continuation)).json()).toEqual({
    balances: [
      {
        asset: { id: heldAsset, scale: 0, transferable: true },
        posted: '1',
        held: '1',
        pending: '0',
        restricted: '0',
        available: '0',
      },
    ],
    next: null,
  });
  const history = await request(`${walletsPath}/${zeroAsset}/statement`, nativeSenderToken, undefined, nativeApp);
  expect(history.status).toBe(200);
  expect((await history.json()).entries.map((entry: { kind: string }) => entry.kind)).toEqual(['transfer', 'issue']);

  const expectedIds = [pendingAsset, overlapAsset, promoAsset, zeroAsset, assetId, ...moreAssets];
  const main = await page();
  expect(main.balances.map((item) => item.asset.id)).toEqual(expectedIds.slice(0, 20));
  expect(main.next).toBe(expectedIds[19]!);
  const tail = await page(`?after=${main.next}`);
  expect(tail.balances.map((item) => item.asset.id)).toEqual(expectedIds.slice(20));
  expect(tail.next).toBeNull();
  expect((await page('?limit=100')).balances.map((item) => item.asset.id)).toEqual(expectedIds);
  expect(await page(`?after=${expectedIds.at(-1)}`)).toEqual({ balances: [], next: null });
  const receiverPage = await page('', nativeReceiverToken);
  expect(receiverPage.balances.map((item) => [item.asset.id, item.posted])).toEqual([
    [zeroAsset, '5'],
    [foreignAsset, '7'],
    [assetId, '9007199254740993'],
  ]);

  expect(await both.dispatch(intentId)).toEqual({ kind: 'ok', value: { kind: 'acknowledged' } });
  const settled = await page(`?after=${pendingAsset}&limit=1`);
  expect(settled.balances).toEqual([
    {
      asset: { id: overlapAsset, scale: 0, transferable: true },
      posted: '9007199254740996',
      held: '2',
      restricted: '0',
      pending: '0',
      available: '9007199254740994',
    },
  ]);
  expect((await request(`${walletsPath}?limit=101`, nativeSenderToken, undefined, nativeApp)).status).toBe(400);
  for (const token of [undefined, ordinaryToken, nativeTransferOnlyToken]) {
    expect((await request(walletsPath, token, undefined, nativeApp)).status).toBe(403);
  }
  const closedApp = mount();
  expect((await request(inventoryPath, inventoryToken, undefined, closedApp)).status).toBe(503);
  expect((await request(walletsPath, undefined, undefined, closedApp)).status).toBe(403);
  const unbound = await request(walletsPath, nativeSenderToken, undefined, closedApp);
  expect(unbound.status).toBe(503);
  expect(await unbound.json()).toMatchObject({ code: 'dependency_unavailable' });
  await db.admin.query(
    `DELETE FROM access.resource_grant WHERE route = 0 AND resource_id = $1 AND subject_id = $2 AND action = 'gate:economy'`,
    [GLOBAL_CONTEXT.id, nativeSender],
  );
  expect(
    (await request(`${walletsPath}?limit=1&after=${overlapAsset}`, nativeSenderToken, undefined, nativeApp)).status,
  ).toBe(403);
  expect((await inventory(continuation)).status).toBe(403);
  await expect(nativeWallet.listBalances({ accountId: nativeSender, limit: 20 })).rejects.toMatchObject({
    code: 'platform_closed',
  });
}, 90_000);

test('a private Wallet opens an old receipt by transaction with current wallet admission', async () => {
  const asset = 'receipt-credit';
  const otherAsset = 'other-receipt-credit';
  const operationId = crypto.randomUUID();
  await addGrant(receiptOwner, grant);
  await addGrant(receiptReader, grant);
  for (const id of [asset, otherAsset])
    expect(await ledger.provisionAsset({ id, scale: 0, transferable: true })).toMatchObject({ kind: 'ok' });
  expect(
    await ledger.issue({ accountId: receiptOwner, assetId: asset, amount: '10', operationId: 'receipt-opening' }),
  ).toMatchObject({ kind: 'ok' });
  expect(
    await ledger.transfer({
      accountId: receiptOwner,
      recipientId: nativeReceiver,
      assetId: asset,
      amount: '7',
      operationId,
    }),
  ).toMatchObject({ kind: 'ok' });
  for (const [accountId, assetId] of [
    [receiptReader, asset],
    [receiptOwner, otherAsset],
  ] as const) {
    expect(await ledger.issue({ accountId, assetId, amount: '3', operationId: `other-${assetId}` })).toMatchObject({
      kind: 'ok',
    });
  }

  const history = `${walletsPath}/${asset}/statement`;
  const get = (path: string, token: string = receiptOwnerToken) => request(path, token, undefined, nativeApp);
  const first = await get(history);
  expect(first.status).toBe(200);
  const {
    entries: [original],
  } = await first.json();
  expect(original).toMatchObject({ position: '2', operationId, kind: 'transfer', postedDelta: '-7' });
  for (let index = 0; index < 25; index++) {
    const bumped = await ledger.issue({
      accountId: receiptOwner,
      assetId: asset,
      amount: '1',
      operationId: `newer-${index}`,
    });
    expect(bumped.kind).toBe('ok');
  }
  const latest = await get(`${history}?limit=12`);
  const { entries, next } = await latest.json();
  expect(entries).toHaveLength(12);
  expect(entries.some((entry: { operationId: string }) => entry.operationId === operationId)).toBe(false);
  expect(next).toEqual('16');

  const {
    rows: [journal],
  } = await db.admin.query<{ transactionId: string }>(
    `SELECT transaction_id::text AS "transactionId" FROM economy.journal
     WHERE book_id = $1 AND asset_id = $2 AND origin_id = $3 AND operation_id = $4`,
    [bookId, asset, receiptOwner, operationId],
  );
  const transactionId = journal!.transactionId;
  const href = `${history}/${transactionId}`;
  const exact = await get(href);
  expect(exact.status).toBe(200);
  expect(exact.headers.get('cache-control')).toBe('private, no-store');
  expect(await exact.json()).toEqual(original);
  expect((await get(href, receiptReaderToken)).status).toBe(404);
  expect((await get(`${walletsPath}/${otherAsset}/statement/${transactionId}`)).status).toBe(404);
  expect((await get(`${history}/${operationId}`)).status).toBe(404);
  expect((await get(href, receiptTransferOnlyToken)).status).toBe(403);
  expect((await get(href, ordinaryToken)).status).toBe(403);
  expect((await request(href, undefined, undefined, nativeApp)).status).toBe(403);

  await db.admin.query(
    `DELETE FROM access.resource_grant WHERE route = 0 AND resource_id = $1 AND subject_id = $2 AND action = 'gate:economy'`,
    [GLOBAL_CONTEXT.id, receiptOwner],
  );
  expect((await get(href)).status).toBe(403);
}, 90_000);
