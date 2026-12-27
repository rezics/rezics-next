import type { DiscussionClassificationsPage, DiscussionFieldsInput, KernelClient } from '@rezics/client';
import * as v from 'valibot';

import { id, revision, fields, subjects, target } from '../../realm-community/discussion-policy-schema';
export { target };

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
export type Policy = Pick<DiscussionClassificationsPage, 'fields' | 'subjects' | 'policyRevision'> & {
  typeLabels?: Record<string, string>;
};
export type ReadResult = { kind: 'ready'; policy: Policy } | { kind: 'denied' | 'unavailable' };
export type WriteResult =
  | { kind: 'saved'; revision: number }
  | { kind: 'denied' | 'concealed' | 'conflict' | 'invalid' | 'unknown' };

function denied(status: number) {
  return status === 401 || status === 403;
}

export async function loadPolicy(client: KernelClient, realmId: string, signal: AbortSignal): Promise<ReadResult> {
  try {
    const { status, error, data } = await client.realms({ realmId }).discussionClassifications.get({
      query: { fieldsOnly: 'yes' },
      fetch: { cache: 'no-store', signal },
    });
    if (denied(status) || status === 404) return { kind: 'denied' };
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
    // A field write also checks its Subjects. Only a fresh policy read can confirm management.
    if (status === 404) return { kind: 'concealed' };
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
