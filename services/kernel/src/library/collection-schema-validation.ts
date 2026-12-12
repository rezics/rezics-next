/** Preserve original JSON fields at the Library HTTP boundary. */
import { Compile } from 'typebox/compile';
import type { Static, TSchema } from 'typebox';
export function strict<S extends TSchema>(schema: S) {
  let validator: ReturnType<typeof Compile<S>> | undefined;
  return {
    '~standard': {
      version: 1 as const,
      vendor: 'typebox',
      types: undefined as { input: Static<S>; output: Static<S> } | undefined,
      validate(value: unknown) {
        return (validator ??= Compile(schema)).Check(value)
          ? { value: value as Static<S> }
          : {
              issues: [{ message: 'Value does not match the Library schema' }],
            };
      },
      jsonSchema: { input: () => schema, output: () => schema },
    },
  };
}
