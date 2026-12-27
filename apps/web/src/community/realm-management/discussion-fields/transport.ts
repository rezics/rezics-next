import type { DiscussionClassificationsPage, DiscussionFieldsInput, KernelClient } from '@rezics/client';
import * as v from 'valibot';

const id = v.pipe(v.string(), v.uuid());
const name = v.pipe(v.string(), v.minLength(1), v.maxLength(80));
const revision = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2147483647));
const option = v.strictObject({
  id,
  label: v.exactOptional(name),
  subjectId: v.exactOptional(id),
  parentId: v.exactOptional(id),
  managerOnly: v.boolean(),
  restrictedWith: v.exactOptional(v.pipe(v.array(id), v.minLength(1), v.maxLength(4))),
});
const fields = v.pipe(
  v.array(
    v.strictObject({
      id,
      name,
      source: v.picklist(['assignment', 'approval']),
      required: v.boolean(),
      maximum: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)),
      options: v.pipe(v.array(option), v.minLength(1), v.maxLength(64)),
    }),
  ),
  v.maxLength(8),
  v.check((items) => items.reduce((total, item) => total + item.options.length, 0) <= 64),
);
const subjects = v.pipe(
  v.array(
    v.strictObject({
      id,
      type: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
      name: v.pipe(v.string(), v.minLength(1), v.maxLength(512)),
    }),
  ),
  v.maxLength(65),
);

export const target = v.strictObject({ realmId: id, subject: id });
export const command = v.strictObject({
  ...target.entries,
  key: id,
  policyRevision: revision,
  fields: v.pipe(
    fields,
    v.check((items) => items.every((field) => field.options.every((value) => !!value.subjectId !== !!value.label))),
  ),
});
export type Command = v.InferOutput<typeof command>;
export type Policy = Pick<DiscussionClassificationsPage, 'fields' | 'subjects' | 'policyRevision'>;
export type ReadResult = { kind: 'ready'; policy: Policy } | { kind: 'denied' | 'unavailable' };
export type WriteResult = { kind: 'saved'; revision: number } | { kind: 'denied' | 'conflict' | 'invalid' | 'unknown' };

function denied(status: number) {
  return status === 401 || status === 403 || status === 404;
}

export async function loadPolicy(client: KernelClient, realmId: string, signal: AbortSignal): Promise<ReadResult> {
  try {
    const { status, error, data } = await client.realms({ realmId }).discussionClassifications.get({
      query: { fieldsOnly: 'yes' },
      fetch: { cache: 'no-store', signal },
    });
    if (denied(status)) return { kind: 'denied' };
    if (status !== 200 || error || !data || data.realmId !== realmId) return { kind: 'unavailable' };
    if (data.canManage !== true) return { kind: 'denied' };
    if (
      data.coverage !== 'current' ||
      !v.is(revision, data.policyRevision) ||
      !v.is(fields, data.fields) ||
      !v.is(subjects, data.subjects)
    )
      return { kind: 'unavailable' };
    // Only an explicit empty option represents an undisclosable Subject. A failed
    // name resolution must never prompt someone to delete a still-readable target.
    const visible = new Set(data.subjects.map((item) => item.id));
    if (
      visible.size !== data.subjects.length ||
      data.fields.some((field) =>
        field.options.some(
          (value) =>
            (value.subjectId && !visible.has(value.subjectId)) ||
            (value.label && (value.subjectId || field.source === 'approval')),
        ),
      )
    )
      return { kind: 'unavailable' };
    return {
      kind: 'ready',
      policy: { policyRevision: data.policyRevision, fields: data.fields, subjects: data.subjects },
    };
  } catch {
    return { kind: 'unavailable' };
  }
}

export async function savePolicy(client: KernelClient, input: Command): Promise<WriteResult> {
  const { realmId, key, policyRevision, fields } = input;
  const body: DiscussionFieldsInput = { policyRevision, fields };
  try {
    const { status, error, data } = await client.realms({ realmId }).discussionFields.put(body, {
      headers: { 'idempotency-key': JSON.stringify(key) },
    });
    if (denied(status)) return { kind: 'denied' };
    if (status === 409) return { kind: 'conflict' };
    if (status === 400 || status === 422) return { kind: 'invalid' };
    if (status !== 200 || error || !data || !v.is(revision, data.revision) || data.revision < policyRevision)
      return { kind: 'unknown' };
    return { kind: 'saved', revision: data.revision };
  } catch {
    return { kind: 'unknown' };
  }
}
