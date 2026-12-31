import { expect, test } from 'bun:test';
import { composeLibraryDomain } from '../../src/composition/library.ts';
import { EventEmitter } from 'node:events';
import type { Pool, PoolClient } from 'pg';
import { withConnection } from '../../src/database/pool.ts';
import * as installed from '../../src/library/identity-original-work.ts';
import { NativeCollectionWork, instrumentNativeCollectionWork } from '../../src/library/collection-native-work.ts';
import {
  assembleLibraryIdentityOriginalComponents,
  assembleLibraryIdentitySelectedBodies,
  declareLibraryIdentityStatement,
  LIBRARY_IDENTITY_CUSTODY_CAPTURE_STEP,
} from '../../src/library/identity-original-work.ts';
import {
  declareNativeIdentitySourceBasisStatements,
  libraryIdentitySelectedFootprint,
  nativeIdentitySourceBasisFootprint,
} from '../../src/library/identity-native-planner-selected-pricing.ts';
import { LIBRARY_IDENTITY_SELECTED_STATEMENTS } from '../../src/library/identity-native-planner-projection.ts';
import { nativeSourceCustodyFootprint } from '../../src/library/native-source-custody.ts';
import { libraryIdentityFootprint } from '../../src/library/identity-native-planner-work.ts';
import { LIBRARY_IDENTITY_NATIVE_OPERATION_DECLARATIONS } from '../../src/library/identity-native-bounds.ts';

composeLibraryDomain();

function expectedSelectedTotal(body: ReturnType<typeof assembleLibraryIdentitySelectedBodies>) {
  const page = LIBRARY_IDENTITY_SELECTED_STATEMENTS().page;
  const pageStatement = declareLibraryIdentityStatement('planner', page.sql, page.values)!;
  const basePage = assembleLibraryIdentityOriginalComponents([
    { component: body.currentVerification, multiplicity: 1 },
    { component: pageStatement, multiplicity: 1 },
  ]);
  const baseTotal = assembleLibraryIdentityOriginalComponents([
    { component: basePage, multiplicity: 1 },
    { component: body.currentVerification, multiplicity: 1 },
    { component: body.exhaustedPageRecheck, multiplicity: 1 },
  ]);
  expect(baseTotal.work).toMatchObject({
    candidateKeys: 1,
    nativeRows: 785,
    identityMetadataRows: 66,
    nativePoints: 127,
    witnessKeys: 0,
    statements: 34,
    emptySeeks: 70,
  });
  return assembleLibraryIdentityOriginalComponents([
    { component: baseTotal, multiplicity: 1 },
    { component: LIBRARY_IDENTITY_CUSTODY_CAPTURE_STEP(), multiplicity: 1 },
  ]);
}

test('installed selected Library declaration is own frozen data, covers the enforced schedule and excludes Source controls', () => {
  const field = Object.getOwnPropertyDescriptor(installed, 'IDENTITY_HISTORY_ORIGINAL_LIBRARY_DECLARATION');
  expect(field && 'value' in field).toBe(true);
  const declaration = installed.IDENTITY_HISTORY_ORIGINAL_LIBRARY_DECLARATION();
  expect(Reflect.ownKeys(declaration).sort()).toEqual(['engineRequests', 'work']);
  expect(Reflect.ownKeys(declaration.work).sort()).toEqual([
    'bytes',
    'candidateKeys',
    'emptySeeks',
    'identityMetadataRows',
    'nativePoints',
    'nativeRows',
    'statements',
    'witnessKeys',
  ]);
  expect(Object.isFrozen(declaration)).toBe(true);
  expect(Object.isFrozen(declaration.work)).toBe(true);
  expect(Object.values(declaration.work).every((n) => Number.isSafeInteger(n) && n >= 0)).toBe(true);
  const body = assembleLibraryIdentitySelectedBodies();
  expect(declaration).toEqual({ work: body.total.work, engineRequests: 0 });
  expect(body.missing).toEqual([]);
  expect(declaration.work).toEqual(expectedSelectedTotal(body).work);
});

test('installed pricing and actual dispatch share every selected literal and bounded current native projection', () => {
  for (const { sql, values } of Object.values(LIBRARY_IDENTITY_SELECTED_STATEMENTS())) {
    expect(libraryIdentitySelectedFootprint(sql, values)).toEqual(libraryIdentityFootprint(sql, values));
    expect(libraryIdentitySelectedFootprint(sql + '; SELECT 1', values)).toBeUndefined();
    expect(libraryIdentitySelectedFootprint(sql, [...values, 'extra'])).toBeUndefined();
  }
  const statements = declareNativeIdentitySourceBasisStatements();
  for (const item of statements) {
    // The declaring producer uses the actual maximum original binds; no caller
    // observation or configured balance participates in this comparison.
    expect(item.engineRequests).toBe(0);
    expect(nativeIdentitySourceBasisFootprint(item.sql + '; SELECT 1', [])).toBeUndefined();
    expect(nativeSourceCustodyFootprint(item.sql + '; SELECT 1', [])).toBeUndefined();
  }
  const basis = LIBRARY_IDENTITY_NATIVE_OPERATION_DECLARATIONS().sourceBasis;
  expect(basis).toHaveLength(statements.length);
  const axes = [
    'candidateKeys',
    'nativeRows',
    'identityMetadataRows',
    'emptySeeks',
    'nativePoints',
    'witnessKeys',
    'statements',
    'bytes',
    'engineRequests',
  ];
  for (const declaration of [
    ...Object.values(LIBRARY_IDENTITY_NATIVE_OPERATION_DECLARATIONS().sql),
    ...Object.values(LIBRARY_IDENTITY_NATIVE_OPERATION_DECLARATIONS().selected),
    ...basis,
  ]) {
    expect(Reflect.ownKeys(declaration.work).sort()).toEqual(axes.slice().sort());
    expect(declaration.work.engineRequests).toBe(0);
  }
  for (const [index, declaration] of basis.entries()) {
    expect(nativeIdentitySourceBasisFootprint(declaration.sql, declaration.values)).toEqual({
      candidateKeys: declaration.work.candidateKeys,
      nativeRows: declaration.work.nativeRows,
      identityMetadataRows: declaration.work.identityMetadataRows,
      emptySeeks: declaration.work.emptySeeks,
      nativePoints: declaration.work.nativePoints,
      witnessKeys: declaration.work.witnessKeys,
      statements: declaration.work.statements,
      bytes: declaration.work.bytes,
    });
    expect(statements[index]).toMatchObject({
      sql: declaration.sql,
      values: declaration.values,
      work: {
        candidateKeys: declaration.work.candidateKeys,
        nativeRows: declaration.work.nativeRows,
        identityMetadataRows: declaration.work.identityMetadataRows,
        emptySeeks: declaration.work.emptySeeks,
        nativePoints: declaration.work.nativePoints,
        witnessKeys: declaration.work.witnessKeys,
        statements: declaration.work.statements,
        bytes: declaration.work.bytes,
      },
      engineRequests: 0,
    });
  }
});

test('a delegated body observer ends before executor controls without becoming physical checkout custody', async () => {
  // Accounting-only fixture: neither this forwarding surface nor its result is a
  // genuine CommandTransaction, original grant or native seal.
  const pool = Object.assign(new EventEmitter(), {
    connect: async () => {
      throw new Error('Unexpected checkout');
    },
  }) as unknown as Pool;
  const { sql, values } = LIBRARY_IDENTITY_SELECTED_STATEMENTS().plan;
  const price = libraryIdentitySelectedFootprint(sql, values)!;
  const work = new NativeCollectionWork({ reservationId: 'body-only', remaining: price }, Date.now() + 5000);
  const calls: string[] = [];
  const client = {
    query: async (text: string) => {
      calls.push(text);
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pick<PoolClient, 'query'>;
  await instrumentNativeCollectionWork(
    pool,
    work,
    libraryIdentitySelectedFootprint,
    async () => {
      await client.query(sql, [...values]);
    },
    client,
  );
  expect(work.receipt().used.statements).toBe(1);
  await client.query('COMMIT'); // Core's separately paid terminal work is outside this body.
  expect(calls).toEqual([sql, 'COMMIT']);
  expect(work.receipt().used.statements).toBe(1);
  await expect(
    instrumentNativeCollectionWork(
      pool,
      work,
      libraryIdentitySelectedFootprint,
      async () => {
        await client.query('SELECT unknown');
      },
      client,
    ),
  ).rejects.toThrow();
  expect(calls).toEqual([sql, 'COMMIT']);
});

test('a reserved native Source statement crosses a delegated verifier once and still requires its parent policy', async () => {
  const [partition] = declareNativeIdentitySourceBasisStatements();
  if (!partition) throw new Error('Missing native Source partition declaration');
  const { sql, values, work: price } = partition;
  const withCheckout = { ...price, nativePoints: price.nativePoints + 1 };
  for (const accept of [true, false]) {
    const physicalCalls: string[] = [];
    const physical = {
      query: async (text: string) => {
        physicalCalls.push(text);
        return { rows: [], rowCount: 0 };
      },
      release: () => undefined,
    } as unknown as PoolClient;
    const pool = Object.assign(new EventEmitter(), { connect: async () => physical }) as unknown as Pool;
    const work = new NativeCollectionWork(
      { reservationId: 'delegated-source-basis', remaining: withCheckout },
      Date.now() + 5000,
    );
    const dispatched = instrumentNativeCollectionWork(
      pool,
      work,
      accept ? nativeIdentitySourceBasisFootprint : () => undefined,
      () =>
        withConnection(pool, async (client) => {
          const tx = { query: client.query.bind(client) };
          return instrumentNativeCollectionWork(
            pool,
            work,
            nativeIdentitySourceBasisFootprint,
            async () => {
              const held = work.reserve(price);
              held.dispatch();
              try {
                await held.query(() => tx.query(sql, [...values]));
              } finally {
                held.settle();
              }
            },
            tx,
          );
        }),
    );
    if (accept) {
      await dispatched;
      expect(physicalCalls).toEqual([sql]);
      expect(work.receipt().used).toEqual(withCheckout);
    } else {
      await expect(dispatched).rejects.toMatchObject({ code: 'dependency_unavailable' });
      expect(physicalCalls).toEqual([]);
    }
  }
});
