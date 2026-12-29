import { openAuthGrowthDatabase } from './support/auth-growth-database.ts';
import { publicRegistrationStage } from './support/public-registration-stage.ts';
import { trustedAccessPorts } from './support/trusted-access.ts';
import { consumableGrowth } from './support/consumable-growth.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { exportJWK, generateKeyPair } from 'jose';
import { testDatabase } from '../scripts/database.ts';
import {
  createAuthService,
  createProvisioningEvidenceVerifier,
  type AccessAccount,
  type AuthService,
  type ProvisioningAuthorization,
  type ProvisioningEvidenceReference,
} from '../src/index.ts';
import {
  assertGrowthAccessPaths,
  capture,
  checkGrowth,
  seed,
  type GrowthDatabase,
} from '../../kernel/test/support/growth.ts';

let fixture: ReturnType<typeof testDatabase>;
let db: GrowthDatabase;
let service: AuthService;
let verifier: ReturnType<typeof createProvisioningEvidenceVerifier>;
let reference: ProvisioningEvidenceReference;
const accounts = new Map<string, AccessAccount>();
const approvals = new Map<string, ProvisioningAuthorization>();
const password = 'native provisioning growth password';
function pending(id: string, automated = false) {
  accounts.set(id, { accountId: id, kind: 'actor', state: 'pending', automated, authnEpoch: 23 });
  approvals.set(id, {
    accountId: id,
    receipt: {
      registrationId: 'hot-registration',
      reservationId: 'hot-reservation',
      authnEpoch: 23,
      expiresAt: '2099-01-01T00:00:00.000Z',
    },
  });
}
function input(id: string) {
  return { authorization: id, email: `${id}@example.test`, password, idempotencyKey: `receipt-${id}` };
}
beforeAll(async () => {
  fixture = testDatabase();
  db = await openAuthGrowthDatabase(fixture.url);
  const pair = await generateKeyPair('ES256', { extractable: true });
  const key = { ...(await exportJWK(pair.privateKey)), kid: 'provisioning-growth', alg: 'ES256' };
  service = await createAuthService({
    database: db.pool,
    issuer: 'https://growth.provisioning.test',
    audience: 'https://growth.api.test',
    secret: 'native-provisioning-growth-secret-at-least-32-bytes',
    signing: { activeKid: key.kid, privateKeys: [key] },
    trustedAccess: trustedAccessPorts({
      async readFencedAccount(id) {
        return this.readAccount(id);
      },
      readAccount: async (id) => accounts.get(id) ?? null,
      async authorizeProvisioning(id) {
        const result = approvals.get(id);
        if (!result) throw new Error('No trusted pending authorization');
        return structuredClone(result);
      },
    }),
  });
  verifier = createProvisioningEvidenceVerifier({ database: db.pool });
  pending('hot');
  reference = (await service.internal.provisionPassword(input('hot'))).provisioningEvidence!;
}, 60000);
afterAll(async () => {
  await db?.close();
  fixture?.close();
}, 60000);

async function seedDecoys(database: GrowthDatabase, from: number, to: number) {
  // The native unique account indexes permit only one receipt/stage per account.
  // Grow stale same-registration/reservation decoys and unrelated owners instead
  // of weakening those constraints to manufacture impossible owner histories.
  await database.admin.query(
    `INSERT INTO "user" (id,name,email,"emailVerified")
    SELECT 'decoy-'||i,'','decoy-'||i||'@example.test',false FROM generate_series($1::int,$2::int) i`,
    [from, to],
  );
  await database.admin.query(
    `INSERT INTO account (id,"accountId","providerId","userId",password,"updatedAt")
    SELECT 'decoy-'||i,'decoy-'||i,'credential','decoy-'||i,'native-hash',now() FROM generate_series($1::int,$2::int) i`,
    [from, to],
  );
  await database.admin.query(
    `INSERT INTO auth_provisioning_receipt
    (idempotency_key,account_id,digest,registration_id,reservation_id,authn_epoch,expires_at,owner_id,credential_id,provisioning_kind)
    SELECT 'decoy-'||i,'decoy-'||i,'digest'::bytea,'hot-registration','hot-reservation',22,
      timestamptz '2000-01-01','decoy-'||i,CASE WHEN i%2=0 THEN $3 ELSE 'decoy-'||i END,'password' FROM generate_series($1::int,$2::int) i`,
    [from, to, reference.credentialId],
  );
  // Keep the generic receipts above unstaged. Independent public subjects can
  // share their stale reservation label without supplying a receipt source.
  await seed(
    database,
    {
      name: 'stale public registration stages',
      hotPartition: 0,
      rows: ({ ordinal }) => ({
        'public.auth_registration_stage': [
          {
            ...publicRegistrationStage(`decoy-${ordinal}`, { handle: 'hot', accountId: `stage-decoy-${ordinal}` }),
            reservation_id: 'hot-reservation',
            ciphertext: Buffer.from('ciphertext'),
            expires_at: new Date('2000-01-01T00:00:00.000Z'),
          },
        ],
      }),
    },
    { from, to: to + 1 },
    { maintenance: false },
  );
}

// Each guard takes transaction-scoped locks. Keep setup bounded and remove the
// decoy children before their users, just as the native zero-children guard requires.
async function grow(database: GrowthDatabase, scale: number) {
  const count = Number(
    (await database.admin.query(`SELECT count(*) FROM "user" WHERE id LIKE 'decoy-%'`)).rows[0].count,
  );
  const expected = scale * 1024;
  for (let from = count + 1; from <= expected; from += 1024) {
    await seedDecoys(database, from, Math.min(from + 1023, expected));
  }
  for (let from = expected + 1; from <= count; from += 1024) {
    const ids = Array.from({ length: Math.min(count - from + 1, 1024) }, (_, i) => `decoy-${from + i}`);
    for (const statement of [
      'DELETE FROM auth_provisioning_receipt WHERE idempotency_key=ANY($1::text[])',
      'DELETE FROM auth_registration_stage WHERE registration_id=ANY($1::text[])',
      'DELETE FROM account WHERE id=ANY($1::text[])',
      'DELETE FROM "user" WHERE id=ANY($1::text[])',
    ])
      await database.admin.query(statement, [ids]);
  }
}

function nodes(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object') return [];
  const object = value as Record<string, unknown>;
  return [...('Node Type' in object ? [object] : []), ...Object.values(object).flatMap(nodes)];
}
// Producer lease setup and reset are included in the growth measurements.
// Check the operation's own statements separately from that connection work.
function applicationStatements<T extends { statement: string }>(statements: readonly T[]) {
  return statements.filter(
    ({ statement }) => !/^(?:BEGIN|COMMIT|SELECT set_config\(|RESET auth\.native_role_producer)/i.test(statement),
  );
}

const bounds = { rows: 'constant', statements: 'constant', blocks: 'logarithmic' } as const;

test('checkGrowth exact valid, absent and mismatched evidence ignores growing receipt/stage decoys', async () => {
  const report = await checkGrowth(db, {
    name: 'exact native provisioning evidence',
    grow,
    bounds,
    async operation() {
      expect(await verifier.resolve(reference)).toEqual({
        accountId: 'hot',
        registrationId: 'hot-registration',
        authIdentityId: 'hot',
        authnEpoch: 23,
      });
      expect(await verifier.resolve({ ...reference, receiptKey: 'absent' })).toBeNull();
      expect(await verifier.resolve({ ...reference, reservationId: 'wrong' })).toBeNull();
      expect(
        await verifier.resolve({
          ...reference,
          receiptKey: 'decoy-1',
          accountId: 'decoy-1',
          credentialId: 'decoy-1',
          authnEpoch: 22,
          expiresAt: '2000-01-01T00:00:00.000Z',
        }),
      ).toBeNull();
    },
  });
  expect(report.samples.map(({ scale }) => scale)).toEqual([1, 8, 64]);
  for (const sample of report.samples) {
    for (const cost of sample.repetitions) {
      expect(cost.relations['public.auth_registration_stage']).toBeUndefined();
    }
    for (const run of sample.occurrenceRepetitions) {
      const lookups = applicationStatements(run.statements);
      expect(lookups).toHaveLength(4);
      expect(lookups.reduce((total, lookup) => total + lookup.rows, 0)).toBeLessThanOrEqual(8);
    }
  }
  const actual = await capture(db, () => verifier.resolve(reference));
  const plan = nodes(actual.capture.plans);
  expect(plan.some((node) => node['Node Type'] === 'Seq Scan' || node['Node Type'] === 'Sort')).toBe(false);
  for (const indexes of [
    [
      'auth_provisioning_receipt_pkey',
      'auth_provisioning_receipt_account_id_key',
      'auth_provisioning_receipt_owner_idx',
    ],
    ['user_pkey'],
    ['account_pkey', 'credential_owner_unique'],
  ])
    expect(plan.some((node) => indexes.includes(String(node['Index Name'])))).toBe(true);
  console.info('Native provisioning evidence:', JSON.stringify(report.samples));
}, 120000);

test('checkGrowth native idempotent password and credentialless commits have constant rows/statements', async () => {
  for (const automated of [false, true]) {
    const targets = consumableGrowth({
      name: automated ? 'robot' : 'person',
      async setup(_database, _scale, id) {
        pending(id, automated);
      },
      async run(_database, _scale, id) {
        const commit = () =>
          automated
            ? service.internal.provisionCredentialless({ authorization: id })
            : service.internal.provisionPassword(input(id));
        const first = await commit();
        expect(first.provisioningEvidence).toBeDefined();
        expect(await commit()).toEqual(first);
        expect((await db.admin.query('SELECT id FROM account WHERE "userId"=$1', [id])).rows).toHaveLength(1);
      },
    });
    const report = await checkGrowth(db, {
      name: `native ${automated ? 'credentialless' : 'password'} commit and exact replay`,
      bounds,
      grow,
      ...targets.hooks,
    });
    expect(targets.invocations.every(({ outcome }) => outcome === 'succeeded')).toBe(true);
    for (const sample of report.samples) {
      expect(targets.invocations.filter(({ scale, kind }) => scale === sample.scale && kind === 'warmup')).toHaveLength(
        1,
      );
      expect(
        targets.invocations.filter(({ scale, kind }) => scale === sample.scale && kind === 'measured'),
      ).toHaveLength(sample.repetitions.length + (sample.coldBackendDiscards ?? 0));
    }
    assertGrowthAccessPaths(report.name, report.samples, [
      'public.user',
      'public.account',
      'public.auth_registration_stage',
      'public.auth_provisioning_receipt',
    ]);
    for (const sample of report.samples) {
      for (const cost of sample.repetitions) {
        expect(cost.controlStatements).toBe(4);
        expect(cost.relations['public.auth_registration_stage']?.blocks).toBeGreaterThan(0);
      }
      for (const run of sample.occurrenceRepetitions) {
        const queries = applicationStatements(run.statements);
        // Each transaction locks the selected account's stage, absent in this direct fixture.
        expect(queries).toHaveLength(13);
        const stages = queries.filter(({ statement }) => /FROM auth_registration_stage .*FOR UPDATE/i.test(statement));
        expect(stages.map(({ rows }) => rows)).toEqual([0, 0]);
        const reads = queries.filter(({ statement }) => statement.startsWith('SELECT'));
        expect(reads.reduce((total, read) => total + read.rows, 0)).toBeLessThanOrEqual(14);
      }
    }
    console.info('Native provisioning/replay:', JSON.stringify(report.samples));
  }
}, 120000);
