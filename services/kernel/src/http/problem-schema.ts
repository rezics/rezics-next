/** Problem response vocabulary and schemas, independent of request error handling. */
import { t } from 'elysia';
import type { TSchema, TLiteral, TUnion, TObject, TUnsafe, Static } from 'typebox';
import {
  FIELD_ERROR_CODES,
  PROBLEM_TYPE_BASE,
  PROBLEMS,
  problemEffects,
  type ProblemCode,
  type ProblemDocument,
} from '@rezics/operations/problem';

function literals<const Values extends readonly string[]>(
  values: Values,
): TUnion<{
  -readonly [K in keyof Values]: TLiteral<Values[K]>;
}>;
function literals(values: readonly string[]): TSchema {
  return t.Union(values.map((value) => t.Literal(value)));
}

function fieldErrorSchema() {
  return t.Object(
    {
      pointer: t.String({ pattern: '^(?:\\/(?:[^~/]|~[01])*)*$' }),
      code: literals(FIELD_ERROR_CODES),
    },
    { additionalProperties: false },
  );
}

const reservedMembers = {
  type: true,
  title: true,
  status: true,
  detail: true,
  instance: true,
  errors: true,
  code: true,
  retryable: true,
  effect_status: true,
  request_id: true,
} as const;

export function extensionMembers<T extends Readonly<Record<string, unknown>>>(
  extensions: T,
): Omit<T, keyof typeof reservedMembers> {
  return Object.fromEntries(
    Object.entries(extensions).filter(([name]) => !Object.hasOwn(reservedMembers, name)),
  ) as Omit<T, keyof typeof reservedMembers>;
}

// A code fixes its title, retry policy and possible effects. Keep those fields together
// even when one status has several outcomes with different extension members.
export function problemObject(code: ProblemCode, extensions: Record<string, TSchema> = {}) {
  const definition = PROBLEMS[code];
  const effects = problemEffects(code);
  return t.Object(
    {
      type: t.Literal(`${PROBLEM_TYPE_BASE}${code}` as const),
      title: t.Literal(definition.title),
      status: t.Literal(definition.status),
      code: t.Literal(code),
      retryable: t.Literal(definition.retryable),
      effect_status: effects.length === 1 ? t.Literal(effects[0]!) : literals(effects),
      request_id: t.String({ minLength: 1 }),
      ...(code === 'realm_last_owner'
        ? {}
        : {
            detail: t.Optional(t.String({ maxLength: 512 })),
            errors: t.Optional(t.Array(fieldErrorSchema(), { maxItems: 16 })),
            ...extensionMembers(extensions),
          }),
    },
    { additionalProperties: false },
  );
}

type Codes = readonly [ProblemCode, ...ProblemCode[]];
// Keep the full validators at runtime without expanding a separate TypeBox tree in
// each emitted route declaration. Only operation-owned extensions need inference.
type ExtendedProblem<C extends ProblemCode, E extends Record<string, TSchema>> = C extends 'realm_last_owner'
  ? ProblemDocument<C>
  : ProblemDocument<C> & Static<TObject<Omit<E, keyof typeof reservedMembers>>>;

export function problemSchema<const Keys extends Codes>(...codes: Keys): TUnsafe<ProblemDocument<Keys[number]>>;
export function problemSchema<const Keys extends Codes, const Extensions extends Record<string, TSchema>>(
  ...codesAndExtensions: [...Keys, Extensions]
): TUnsafe<ExtendedProblem<Keys[number], Extensions>>;
export function problemSchema(...args: (ProblemCode | Record<string, TSchema>)[]): TSchema {
  const last = args.at(-1);
  const extensions = typeof last === 'object' ? last : {};
  const codes = (typeof last === 'object' ? args.slice(0, -1) : args) as ProblemCode[];
  if (!codes.length) throw new TypeError('Problem response requires a code');
  if (new Set(codes.map((code) => PROBLEMS[code].status)).size !== 1)
    throw new TypeError('Problem response alternatives must share one status');
  const schemas = codes.map((code) => problemObject(code, extensions));
  return t.Unsafe(schemas.length === 1 ? schemas[0]! : t.Union(schemas));
}
