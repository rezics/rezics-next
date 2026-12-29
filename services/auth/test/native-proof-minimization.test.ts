import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createNativeWorkflowProofPorts, createProvisioningEvidenceVerifier } from '../src/index.ts';
import { nativeFixture, password } from './support/erasure-native.ts';
import { insertPublicRegistrationStage, publicRegistrationStage } from './support/public-registration-stage.ts';

let f: Awaited<ReturnType<typeof nativeFixture>>;
beforeAll(async () => {
  f = await nativeFixture();
}, 120_000);
afterAll(async () => {
  await f?.close();
}, 120_000);

test('Minimize actual terminal Auth source proof payload', async () => {
  const key = randomUUID();
  const handle = `minimal_${key.replaceAll('-', '')}`;
  const email = `${key}@consumer.test`;
  const activate = f.bindings.workflowPorts.activate;
  let observed: Awaited<ReturnType<typeof activate>> | undefined;
  let original: Parameters<typeof activate>[0] | undefined;
  f.bindings.workflowPorts.activate = async (input) => {
    const result = await activate(input);
    original = input;
    observed = result;
    return result;
  };
  let registered;
  try {
    registered = await f.host.workflows.register({ key, handle, email, password });
  } finally {
    f.bindings.workflowPorts.activate = activate;
  }
  expect(observed).toBeDefined();
  expect(registered.accountId).toBe(observed!.value.accountId);
  // Keep PostgreSQL's bytea and timestamp representations for the exact replay.
  const source = (
    await f.pool.query('SELECT to_jsonb(s)::text AS body FROM auth_registration_stage s WHERE account_id=$1', [
      registered.accountId,
    ])
  ).rows[0]!.body;
  const stage = JSON.parse(source);
  const pair = { accountId: registered.accountId, reservationId: stage.reservation_id };
  const receiptKey = `registration:${stage.registration_id}`;
  const credential = (
    await f.pool.query('SELECT id FROM account WHERE "userId"=$1 AND "providerId"=$2', [
      registered.accountId,
      'credential',
    ])
  ).rows[0]!.id;
  const proofs = createNativeWorkflowProofPorts({ database: f.pool });
  const verifier = createProvisioningEvidenceVerifier({ database: f.pool });
  const reference = await proofs.provisioningEvidence(pair);
  expect(reference).toMatchObject({ ...pair, receiptKey, credentialId: credential });
  expect(await verifier.resolve(reference)).toMatchObject({ accountId: registered.accountId });
  const expectRevoked = async () => {
    expect(await verifier.resolve(reference)).toBeNull();
    expect(await proofs.provisioningEvidence(pair)).toBeNull();
    expect((await f.pool.query('SELECT 1 FROM account WHERE id=$1', [credential])).rowCount).toBe(0);
    expect(
      (await f.pool.query('SELECT 1 FROM auth_provisioning_receipt WHERE idempotency_key=$1', [receiptKey])).rows,
    ).toEqual([]);
  };
  const read = async () =>
    (
      await f.pool.query(
        "SELECT binding,result FROM auth_native_consumer_proof WHERE store='registration' AND key=$1",
        [stage.registration_id],
      )
    ).rows[0]!;
  // Before retirement the real stage still consumes the exact reservation and
  // handle binding. A direct attempt to minimize under that reader is refused.
  const full = await read();
  expect(full.binding).toEqual([
    stage.registration_id,
    stage.consumer_workflow_id,
    stage.activation_key,
    stage.account_id,
    stage.handle,
    stage.reservation_id,
    stage.erasure_operator_id,
    stage.operator_reservation_id,
  ]);
  expect(full.result).toEqual({ outcome: 'activated', sourceResult: observed!.value });
  await expect(
    f.pool.query(
      "UPDATE auth_native_consumer_proof SET binding='null',result=jsonb_build_object('outcome','activated') WHERE store='registration' AND key=$1",
      [stage.registration_id],
    ),
  ).rejects.toThrow('Native consumer terminal proof is immutable');
  const subject = await f.login({ accountId: registered.accountId, email });
  expect((await f.delete(subject)).status).toBe(200);
  await expectRevoked();
  expect(
    (await f.pool.query('SELECT 1 FROM auth_registration_stage WHERE registration_id=$1', [stage.registration_id]))
      .rowCount,
  ).toBe(0);
  const minimal = await read();
  // Keep the last actual activation result and its original command identity:
  // no expired-evidence committed-result reader is exported by Access yet.
  expect(minimal).toEqual({
    binding: [stage.registration_id, stage.consumer_workflow_id, original!.key, registered.accountId],
    result: { outcome: 'activated', sourceResult: observed!.value },
  });
  expect(JSON.stringify(minimal)).not.toContain(handle);
  await expect(
    f.pool.query(
      'INSERT INTO auth_registration_stage SELECT (jsonb_populate_record(NULL::auth_registration_stage,$1::jsonb)).*',
      [source],
    ),
  ).rejects.toThrow('Auth erasure fence');
  // A different, unfenced subject reaches the retired registration key guard.
  const fresh = randomUUID();
  await expect(
    insertPublicRegistrationStage(
      f.pool,
      publicRegistrationStage(stage.registration_id, { requestKey: fresh, accountId: fresh, handle: fresh }),
    ),
  ).rejects.toThrow('Native registration consumer is terminal');
  await expect(activate(original!)).rejects.toThrow();
  await f.host.workflows.redriveNativeErasure();
  await expectRevoked();
  expect(await read()).toEqual(minimal);
}, 240_000);
