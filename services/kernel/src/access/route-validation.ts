import type { Static, TSchema } from 'typebox';
import { Compile } from 'typebox/compile';

/** Standard-schema validation preserves closed unions instead of sanitizing unknown fields. */
export function strict<S extends TSchema>(schema: S, valid: (value: Static<S>) => boolean = () => true) {
  const validator = Compile(schema);
  return {
    '~standard': {
      version: 1 as const,
      vendor: 'typebox',
      types: undefined as { input: Static<S>; output: Static<S> } | undefined,
      validate(value: unknown) {
        return validator.Check(value) && valid(value as Static<S>)
          ? { value: value as Static<S> }
          : { issues: [{ message: 'Value does not match the request schema' }] };
      },
      jsonSchema: { input: (): TSchema => schema, output: (): TSchema => schema },
    },
  };
}
