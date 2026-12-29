import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import { testDatabase } from '../scripts/database.ts';
import { installNativeRoleProducer } from '../src/erasure-coverage.ts';
import { createNativeWorkflowProofPorts } from '../src/index.ts';
import { insertPublicRegistrationStage, publicRegistrationStage } from './support/public-registration-stage.ts';

let db: ReturnType<typeof testDatabase>;
let pool: Pool;
function openPool() {
  const database = new Pool({ connectionString: db.url });
  installNativeRoleProducer(database);
  return database;
}

// Fixture inventory, container start, port lookup and migration each have a
// 120-second command budget under concurrent workspace gates.
const fixtureSetupTimeout = 4 * 120_000;
beforeAll(async () => {
  db = testDatabase();
  pool = openPool();
}, fixtureSetupTimeout);
afterAll(async () => {
  await pool?.end();
  db?.close();
});

test('pending transport is immutable, indexed by native staging owner and survives pool restart', async () => {
  await insertPublicRegistrationStage(
    pool,
    publicRegistrationStage('transport-registration', {
      requestKey: 'transport-key',
      handle: 'transport',
      accountId: 'transport-account',
    }),
  );
  const input = {
    accountId: 'transport-account',
    reservationId: 'transport-reservation',
    reference: 'exact-native-reference',
  };
  const proofs = createNativeWorkflowProofPorts({ database: pool });
  expect(await proofs.pendingReference(input)).toBeNull();
  await proofs.recordPending(input);
  await proofs.recordPending(input);
  await expect(proofs.recordPending({ ...input, reference: 'replacement-reference' })).rejects.toThrow();
  await expect(proofs.recordPending({ ...input, reservationId: 'replacement-reservation' })).rejects.toThrow();
  expect(await proofs.pendingReference({ ...input, accountId: 'another-account' })).toBeNull();
  await pool.end();
  pool = openPool();
  const restarted = createNativeWorkflowProofPorts({ database: pool });
  expect(await restarted.pendingReference(input)).toBe(input.reference);
  expect(await restarted.provisioningEvidence(input)).toBeNull();
  await pool.query('DELETE FROM auth_registration_stage WHERE registration_id=$1', ['transport-registration']);
  expect(await restarted.pendingReference(input)).toBeNull();
});

test('absent staging, another workflow registration and absent native witness never become proof', async () => {
  const proof = createNativeWorkflowProofPorts({ database: pool });
  await expect(
    proof.recordPending({ accountId: 'missing', reservationId: 'missing', reference: 'not-authority' }),
  ).rejects.toThrow();
  expect(await proof.provisioningEvidence({ accountId: 'missing', reservationId: 'missing' })).toBeNull();
  expect(await proof.creationBinding({ registrationId: 'missing', operationKey: 'missing' })).toBeNull();
});
