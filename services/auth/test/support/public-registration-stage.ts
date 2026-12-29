import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { NATIVE_CREATION_PARTY_PRODUCERS } from '../../src/creation-party-context.ts';

const digest = (values: unknown[]) => createHash('sha256').update(JSON.stringify(values)).digest();

// The public self-registration tuple in workflows.createStage has no business
// operation, approval or actors. Only populate pending transport and unrelated
// history here. Real activation and erasure targets go through the workflow.
export function publicRegistrationStage(
  id: string,
  { requestKey = id, accountId = id, handle = id }: { requestKey?: string; accountId?: string; handle?: string } = {},
) {
  const versions = NATIVE_CREATION_PARTY_PRODUCERS[0].versions;
  const scope = digest([
    versions.creation_context_version,
    requestKey,
    accountId,
    handle,
    null, // creation
    null, // native approval binding
    null, // creator
    null, // operator
    null, // initiator
    null, // delegate
    versions.erasure_actor_version,
  ]);
  return {
    registration_id: id,
    request_key: requestKey,
    account_id: accountId,
    handle,
    ...versions,
    creation_scope_digest: scope,
    request_digest: digest([handle, null, scope.toString('hex')]),
  };
}

export async function insertPublicRegistrationStage(
  database: Pool,
  row: ReturnType<typeof publicRegistrationStage> & { reservation_id?: string; ciphertext?: Buffer },
) {
  await database.query(
    `INSERT INTO auth_registration_stage
      (registration_id,request_key,account_id,handle,creation_context_version,erasure_actor_version,
       creation_scope_digest,request_digest,reservation_id,ciphertext)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      row.registration_id,
      row.request_key,
      row.account_id,
      row.handle,
      row.creation_context_version,
      row.erasure_actor_version,
      row.creation_scope_digest,
      row.request_digest,
      row.reservation_id ?? null,
      row.ciphertext ?? null,
    ],
  );
}
