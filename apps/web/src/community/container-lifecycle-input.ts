import * as v from 'valibot';

const id = v.pipe(v.string(), v.uuid());
const version = v.pipe(
  v.string(),
  v.regex(/^(0|[1-9][0-9]{0,18})$/),
  v.check((value) => /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= 9223372036854775807n),
);
export const containerLifecycleTargetSchema = v.strictObject({ kind: v.literal('realm'), id });
export const lifecycleRestoredRevisionSchema = v.strictObject({ head: id, version });
const target = containerLifecycleTargetSchema;
export const lifecycleReadSchema = v.strictObject({ target, contextId: v.optional(v.nullable(id)) });
export const lifecycleCommandSchema = v.strictObject({
  target,
  action: v.picklist(['remove', 'restore']),
  expectedHead: id,
  expectedVersion: version,
  idempotencyKey: id,
  reason: v.pipe(
    v.string(),
    v.check((value) => [...value].length <= 1024 && !value.includes('\0')),
  ),
  contextId: v.nullable(id),
});
export const lifecycleDestinationSchema = v.strictObject({ target, contextId: v.nullable(id) });
