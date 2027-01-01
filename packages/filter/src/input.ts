export type FieldErrorCode =
  | 'required'
  | 'unknown_field'
  | 'invalid_type'
  | 'invalid_format'
  | 'out_of_range'
  | 'unsupported';
export type FilterProblem = 'invalid_request' | 'unsupported_query';
export type ConceptSelection = Readonly<{ scheme: string; includeChildren?: boolean }>;

export type FilterValidationError = { problem: FilterProblem; pointer: string; code: FieldErrorCode };

export class FilterError extends Error {
  readonly problem: FilterProblem;
  readonly errors: { pointer: string; code: FieldErrorCode }[];

  constructor(problem: FilterProblem, pointer: string, code: FieldErrorCode) {
    super(`${problem}: ${code} at ${pointer || '(root)'}`);
    this.name = 'FilterError';
    this.problem = problem;
    this.errors = [{ pointer, code }];
  }
}

export function fail(pointer: string, code: FieldErrorCode, problem: FilterProblem = 'invalid_request'): never {
  throw new FilterError(problem, pointer, code);
}

export function appendPointer(pointer: string, key: string | number): string {
  return `${pointer}/${String(key).replace(/~/g, '~0').replace(/\//g, '~1')}`;
}

export function record(input: unknown, pointer: string): Record<string, unknown> {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) fail(pointer, 'invalid_type');
  return input as Record<string, unknown>;
}

type OwnData = { found: boolean; value: unknown };

export function ownData(input: object, key: string | number): OwnData {
  const descriptor = Object.getOwnPropertyDescriptor(input, key);
  if (!descriptor || !Object.hasOwn(descriptor, 'value')) return { found: false, value: undefined };
  return { found: true, value: descriptor.value };
}

// Missing array elements and accessor-backed elements must not resolve through prototypes or execute code.
export function ownValue(input: object, key: string | number, pointer: string): unknown {
  const field = ownData(input, key);
  if (!field.found) fail(pointer, 'invalid_type');
  return field.value;
}

export function array(input: unknown, pointer: string, limit?: number): unknown[] {
  if (!Array.isArray(input)) fail(pointer, 'invalid_type');
  if (input.length === 0) fail(pointer, 'out_of_range');
  if (limit !== undefined && input.length > limit) fail(pointer, 'out_of_range', 'unsupported_query');
  return input;
}

const curiePattern = /^[a-z][a-z0-9]*:[A-Za-z][A-Za-z0-9_]*$/;
const controlCharacters = /[\u0000-\u001f\u007f-\u009f]/;
const encoder = new TextEncoder();

export function stringValue(input: unknown, pointer: string, curie: boolean): string {
  if (typeof input !== 'string') fail(pointer, 'invalid_type');
  const maxBytes = curie ? 128 : 256;
  const match = curie ? curiePattern.exec(input)?.[0] : input;
  if (
    input.length === 0 ||
    input.length > maxBytes ||
    controlCharacters.test(input) ||
    (curie && match !== input) ||
    encoder.encode(input).byteLength > maxBytes
  )
    fail(pointer, 'invalid_format');
  return input;
}

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function requiredValue(fields: object, key: string, pointer: string): unknown {
  if (!Object.hasOwn(fields, key)) fail(pointer, 'required');
  return ownValue(fields, key, pointer);
}

export function parseConceptSelection(input: unknown, pointer: string): ConceptSelection {
  const fields = record(input, pointer);
  let scheme: string | undefined;
  let includeChildren: boolean | undefined;
  for (const key of Object.getOwnPropertyNames(fields)) {
    const fieldPointer = appendPointer(pointer, key);
    if (key === 'scheme') {
      scheme = stringValue(ownValue(fields, key, fieldPointer), fieldPointer, false);
      if (uuidPattern.exec(scheme)?.[0] !== scheme) fail(fieldPointer, 'invalid_format');
    } else if (key === 'includeChildren') {
      const value = ownValue(fields, key, fieldPointer);
      if (typeof value !== 'boolean') fail(fieldPointer, 'invalid_type');
      includeChildren = value;
    } else fail(fieldPointer, 'unknown_field');
  }
  if (scheme === undefined) fail(appendPointer(pointer, 'scheme'), 'required');
  return { scheme, ...(includeChildren === undefined ? {} : { includeChildren }) };
}
