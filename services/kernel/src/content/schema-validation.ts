import type { Static, TSchema } from 'typebox';
import { CheckContext, CheckSchema, Stack } from 'typebox/schema';

function declaredSchemaCheck(schema: TSchema) {
  // Our pinned TypeBox resolver caches reference targets by declaring schema, base URI and ref.
  // Dynamic scope, evaluated properties and the value itself belong to each individual check.
  const referenceMatches = new WeakMap();
  return (value: unknown) => {
    const stack = Object.assign(Stack({}, schema), { referenceMatches });
    return CheckSchema(stack, new CheckContext(), schema, value);
  };
}

/** Validate the published TypeBox shape without Elysia removing unknown input or response fields. */
export function strictContentSchema<S extends TSchema>(
  schema: S,
  check?: (value: unknown) => readonly { pointer: string; code: string }[],
) {
  const accepts = check ? (value: unknown) => check(value).length === 0 : declaredSchemaCheck(schema);
  return {
    '~standard': {
      version: 1 as const,
      vendor: 'typebox',
      types: undefined as { input: Static<S>; output: Static<S> } | undefined,
      validate(value: unknown) {
        return accepts(value)
          ? { value: value as Static<S> }
          : { issues: [{ message: 'Value does not match the content schema' }] };
      },
      jsonSchema: { input: () => schema, output: () => schema },
    },
  };
}
