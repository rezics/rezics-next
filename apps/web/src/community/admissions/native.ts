import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import type { AdmissionIntent, AdmissionRead, AdmissionResult, MyAdmission, PendingPage } from './source';

const id = v.pipe(v.string(), v.uuid());
const reader = {
  realmId: id,
  expectedReader: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  expectedCredential: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
};
export const mine = v.strictObject(reader);
export const queue = v.strictObject({
  ...reader,
  cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
});
export const command = v.strictObject({
  ...reader,
  key: id,
  body: v.variant('action', [
    v.strictObject({
      action: v.literal('request'),
      message: v.exactOptional(
        v.pipe(
          v.string(),
          v.check((value) => [...value].length <= 500 && !value.includes('\0')),
        ),
      ),
    }),
    v.strictObject({ action: v.picklist(['withdraw', 'accept', 'decline']), id }),
    v.strictObject({ action: v.literal('invite'), accountId: id }),
    v.strictObject({ action: v.picklist(['approve', 'reject', 'revoke']), id, accountId: id }),
  ]),
});

function denied(status: number) {
  return status === 401 || status === 403 || status === 404;
}

export async function readMine(
  client: KernelClient,
  { realmId, expectedReader }: v.InferOutput<typeof mine>,
  authorization: string,
): Promise<AdmissionRead<MyAdmission>> {
  const result = await client
    .realms({ realmId })
    .admissions.me.get({ headers: { authorization }, fetch: { cache: 'no-store' } });
  const value = result.data;
  if (
    !result.error &&
    result.status === 200 &&
    value?.realmId === realmId &&
    (!value.entry || value.entry.accountId === expectedReader)
  )
    return { kind: 'ready', value };
  return { kind: denied(result.status) ? 'denied' : 'failed' };
}

export async function readQueue(
  client: KernelClient,
  { realmId, cursor }: v.InferOutput<typeof queue>,
  authorization: string,
): Promise<AdmissionRead<PendingPage>> {
  const result = await client.realms({ realmId }).admissions.get({
    query: cursor ? { cursor } : {},
    headers: { authorization },
    fetch: { cache: 'no-store' },
  });
  const value = result.data;
  if (
    !result.error &&
    result.status === 200 &&
    value?.realmId === realmId &&
    value.items.length <= 20 &&
    value.items.every((item) => item.state === 'pending') &&
    (!value.next || value.next !== cursor)
  )
    return { kind: 'ready', value };
  return { kind: denied(result.status) ? 'denied' : 'failed' };
}

const expectedState = {
  request: 'pending',
  invite: 'pending',
  withdraw: 'withdrawn',
  approve: 'approved',
  reject: 'rejected',
  accept: 'accepted',
  decline: 'declined',
  revoke: 'revoked',
} as const;

/** A receipt acknowledges the decision only. Only a later membership read can confirm entry. */
export async function submitAdmission(
  client: KernelClient,
  { realmId, body, key }: AdmissionIntent,
  authorization: string,
): Promise<AdmissionResult> {
  const headers = { authorization, 'idempotency-key': JSON.stringify(key) };
  const target = client.realms({ realmId }).admissions;
  const result = 'accountId' in body ? await target.post(body, { headers }) : await target.me.post(body, { headers });
  if (denied(result.status)) return { kind: 'denied' };
  if (result.status === 400 || result.status === 409 || result.status === 422) return { kind: 'conflict' };
  const receipt = result.data;
  if (
    result.status !== 200 ||
    result.error ||
    !receipt ||
    !v.is(id, receipt.id) ||
    ('id' in body && receipt.id !== body.id) ||
    receipt.state !== expectedState[body.action] ||
    (body.action === 'approve' || body.action === 'accept' ? !receipt.workflowId : receipt.workflowId !== null)
  )
    return { kind: 'uncertain' };
  return { kind: 'saved', receipt };
}
