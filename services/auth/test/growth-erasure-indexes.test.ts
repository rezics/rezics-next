import { expect, test } from 'bun:test';
import { testDatabase } from '../scripts/database.ts';
import { installNativeRoleProducer } from '../src/erasure-coverage.ts';
import { ERASURE_PAGE_SIZE, nativeErasurePage, startNativeErasure } from '../src/erasure-native.ts';
import { NATIVE_PHASE_END } from '../src/erasure-role-upgrade.ts';
import { openAuthGrowthDatabase } from './support/auth-growth-database.ts';
import { consumableGrowth } from './support/consumable-growth.ts';
import {
  assertGrowthAccessPaths,
  checkGrowth,
  seed,
  type GrowthDatabase,
  type Row,
} from '../../kernel/test/support/growth.ts';

const base = 1024;
const fixedFanout = 2;
const repetitions = 3;
const instant = new Date('2026-01-01T00:00:00Z');
const expiry = new Date('2099-01-01T00:00:00Z');
const publicJwk = { kty: 'EC', crv: 'P-256', alg: 'ES256', x: 'fixture-x', y: 'fixture-y' };
const references = [
  ['user', 'id'],
  ['account', 'userId'],
  ['session', 'userId'],
  ['auth_consent', 'account_id'],
  ['auth_public_key', 'account_id'],
  ['auth_key_assertion', 'account_id'],
  ['auth_recovery', 'account_id'],
  ['auth_session_opening', 'subject_account_id'],
] as const;

// One native seed for unrelated owners, measured owners and the separate own-fanout experiment.
// Each owner has a credential, retained consent, and five kinds of references to drain before user deletion.
function nativeRows(owner: string, fanout: number): Record<string, readonly Row[]> {
  const each = (row: (index: number) => Row) => Array.from({ length: fanout }, (_, index) => row(index));
  return {
    'public.user': [
      {
        id: owner,
        name: '',
        email: `${owner}@example.test`,
        emailVerified: false,
        createdAt: instant,
        updatedAt: instant,
      },
    ],
    'public.auth_client': [{ client_id: owner, first_party: true, scopes: ['read'] }],
    'public.account': [
      {
        id: owner,
        accountId: owner,
        providerId: 'credential',
        userId: owner,
        password: 'native-erasure-fixture-hash',
        createdAt: instant,
        updatedAt: instant,
      },
    ],
    'public.session': each((i) => ({
      id: `${owner}-${i}`,
      token: `${owner}-${i}`,
      userId: owner,
      expiresAt: expiry,
      createdAt: instant,
      updatedAt: instant,
      clientId: owner,
      grantedScope: 'read',
      authnEpoch: 1,
      authTime: 1,
      authMethods: 'pwd',
    })),
    'public.auth_consent': [{ account_id: owner, client_id: owner, scopes: ['read'] }],
    'public.auth_public_key': each((i) => ({ account_id: owner, kid: `key-${i}`, public_jwk: publicJwk })),
    'public.auth_key_assertion': each((i) => ({ account_id: owner, jti: `assertion-${i}`, expires_at: expiry })),
    'public.auth_recovery': each((i) => ({
      proof_hash: `${owner}-${i}`,
      account_id: owner,
      authn_epoch: 1,
      expires_at: expiry,
    })),
    'public.auth_session_opening': each((i) => ({
      session_id: `${owner}-${i}`,
      subject_account_id: owner,
      acting_human_id: 'retained-operator',
      operator_account_id: 'retained-operator',
      receipt_id: `${owner}-${i}`,
      opened_at: instant,
    })),
  };
}

async function retainedRows(db: GrowthDatabase) {
  const tables = [...references, ['auth_client', 'client_id'], ['auth_provisioning_receipt', 'account_id']] as const;
  return Promise.all(
    tables.map(async ([table, column]) => ({
      table,
      // Complete row contents and multiplicity, ordered independently of heap placement.
      ...(
        await db.admin.query(
          `SELECT count(*)::integer AS count, md5(string_agg(to_jsonb(t)::text, E'\n' ORDER BY to_jsonb(t)::text)) AS digest FROM "${table}" t WHERE "${column}" LIKE 'other-%'`,
        )
      ).rows[0],
    })),
  );
}

// Access source transfer and live proof consumers have their own integration fixtures.
// Exercise only native inventory through the durable user-deletion checkpoint here.
async function prepare(db: GrowthDatabase, owner: string, fanout: number) {
  await seed(
    db,
    { name: 'erasure-target', hotPartition: 0, rows: () => nativeRows(owner, fanout) },
    { from: 0, to: 1 },
    { maintenance: false },
  );
  return startNativeErasure(db.admin, owner, 2);
}

async function drain(db: GrowthDatabase, owner: string, id: string, fanout: number) {
  // An empty phase advances in one page. Allow even a single reference per nonempty
  // page, but fail on a stalled cursor or a pending obligation in this closed fixture.
  for (let pages = 1; pages <= NATIVE_PHASE_END + 1 + 5 * fanout; pages++) {
    const page = await nativeErasurePage(db.pool, id);
    if (page.state === 'more') continue;
    expect(page).toEqual({ id, state: 'consent', code: 'consent' });
    for (const [table, column] of references) {
      const result = await db.admin.query(`SELECT 1 FROM "${table}" WHERE "${column}"=$1`, [owner]);
      expect(result.rowCount).toBe(table === 'auth_consent' ? 1 : 0);
    }
    expect(
      (
        await db.admin.query(
          `SELECT 1 FROM auth_erasure e JOIN auth_consent_erasure s USING (account_id)
         WHERE e.id=$1 AND e.user_deleted_at IS NOT NULL AND s.due_at=e.consent_due_at`,
          [id],
        )
      ).rowCount,
    ).toBe(1);
    return pages;
  }
  throw new Error('Native erasure stopped advancing');
}

test('native erasure seeks owner references and provisioning keys as unrelated accounts grow', async () => {
  const fixture = testDatabase();
  let db: GrowthDatabase | undefined;
  try {
    db = await openAuthGrowthDatabase(fixture.url);
    installNativeRoleProducer(db.pool);
    const targets = consumableGrowth({
      name: 'measured',
      setup: (current, _scale, owner) => prepare(current, owner, fixedFanout),
      run: (current, _scale, owner, id) => drain(current, owner, id, fixedFanout),
    });
    let retained: Awaited<ReturnType<typeof retainedRows>>;
    const report = await checkGrowth(db, {
      name: 'native account erasure with unrelated owners growing',
      repetitions,
      warmups: 1,
      warmupSettlementOnly: true,
      captureMode: 'cost-folded',
      retainForegroundPlan: (sql) => sql.includes('auth_provisioning_receipt'),
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      async grow(current, scale, previous) {
        await seed(
          current,
          {
            name: 'native-erasure-references',
            hotPartition: 0,
            rows: ({ ordinal }) => {
              const owner = `other-${ordinal}`;
              return {
                ...nativeRows(owner, fixedFanout),
                'public.auth_provisioning_receipt': [
                  {
                    idempotency_key: owner,
                    account_id: owner,
                    digest: 'digest',
                    registration_id: owner,
                    reservation_id: owner,
                    authn_epoch: 1,
                    expires_at: expiry,
                    owner_id: owner,
                    credential_id: owner,
                    provisioning_kind: 'password',
                  },
                ],
              };
            },
          },
          { from: base * previous, to: base * scale },
        );
        retained = await retainedRows(current);
        expect(retained.map(({ count }) => count)).toEqual(
          [1, 1, fixedFanout, 1, fixedFanout, fixedFanout, fixedFanout, fixedFanout, 1, 1].map((n) => n * base * scale),
        );
      },
      ...targets.hooks,
      async verify(current) {
        expect(await retainedRows(current)).toEqual(retained);
      },
    });
    expect(report.samples.map(({ scale }) => scale)).toEqual([1, 8, 64]);
    expect(targets.invocations.every(({ outcome }) => outcome === 'succeeded')).toBe(true);
    const relations = ['public.auth_recovery', 'public.auth_session_opening', 'public.auth_provisioning_receipt'];
    assertGrowthAccessPaths(report.name, report.samples, relations);
    for (const sample of report.samples) {
      for (const cost of sample.repetitions) {
        for (const relation of relations) expect(cost.relations[relation]?.blocks).toBeGreaterThan(0);
      }
      // Include nested FK probes. The credential check alone cannot cover the
      // independent lookup by owner when the user is finally removed.
      for (const run of sample.occurrenceRepetitions) {
        const indexes = run.retainedForegroundPlans.flatMap(({ document }) => indexNames(document));
        expect(indexes).toContain('auth_provisioning_receipt_owner_idx');
        expect(indexes).toContain('auth_provisioning_receipt_credential_idx');
      }
    }

    // More of this owner's references cost more pages. Even the session table
    // alone cannot be drained in one page when it exceeds the page key budget.
    const pages = [];
    for (const fanout of [1, 8, 64]) {
      const owner = `fanout-${fanout}`;
      pages.push(await drain(db, owner, await prepare(db, owner, fanout), fanout));
    }
    expect(pages[1]!).toBeGreaterThan(pages[0]!);
    expect(pages[2]! - pages[0]!).toBeGreaterThanOrEqual(5 * (Math.ceil(64 / ERASURE_PAGE_SIZE) - 1));
    expect(await retainedRows(db)).toEqual(retained!);
  } finally {
    await db?.close();
    fixture.close();
  }
}, 240_000);

function indexNames(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(indexNames);
  if (!value || typeof value !== 'object') return [];
  const plan = value as Record<string, unknown>;
  return [
    ...(typeof plan['Index Name'] === 'string' ? [plan['Index Name']] : []),
    ...Object.values(plan).flatMap(indexNames),
  ];
}
