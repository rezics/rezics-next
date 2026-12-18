import { visitPgParameters } from './pg-parameters.ts';

type Value = string | number | bigint | boolean | Buffer | null;
type Bind = { readonly value: Value };
type Part = string | Bind;
const partsOf = Symbol('SQL parts');

// Only the tag can introduce SQL text. Reusing a fragment reuses its bind slots, so
// multiple ranges can share an owner predicate and a limit without duplicating values.
class Fragment {
  readonly [partsOf]: readonly Part[];

  constructor(parts: Part[]) {
    this[partsOf] = Object.freeze(parts);
    Object.freeze(this);
  }

  toString(): never {
    throw new TypeError('Nest fragments in pg or compile the complete statement');
  }

  compile() {
    let text = '';
    const values: Value[] = [];
    const slots = new Map<Bind, number>();
    const positions: [number, number][] = [];
    for (const part of this[partsOf]) {
      if (typeof part === 'string') text += part;
      else {
        const slot = slots.get(part) ?? values.push(part.value);
        slots.set(part, slot);
        positions.push([text.length, slot]);
        text += '$' + slot;
      }
    }
    let index = 0;
    visitPgParameters(text, (slot, start) => {
      const expected = positions[index++];
      if (!expected || expected[0] !== start || expected[1] !== slot)
        throw new TypeError('Use a value interpolation instead of a numbered bind');
    });
    if (index !== positions.length) throw new TypeError('Interpolation outside SQL code');
    return { text, values };
  }
}

/** Only for native pg statements that need dynamic syntax inside a plan-sensitive query. */
export function pg(strings: TemplateStringsArray, ...inputs: (Value | Fragment)[]): Fragment {
  if (
    !Array.isArray(strings.raw) ||
    !Object.isFrozen(strings) ||
    strings.length !== inputs.length + 1 ||
    strings.some((literal) => typeof literal !== 'string' || literal.includes('\0'))
  )
    throw new TypeError('Use pg as a template tag');
  const parts: Part[] = [strings[0]!];
  for (const [index, input] of inputs.entries()) {
    if (input instanceof Fragment) parts.push(...input[partsOf]);
    else if (
      input === null ||
      typeof input === 'string' ||
      typeof input === 'boolean' ||
      typeof input === 'bigint' ||
      Number.isFinite(input) ||
      Buffer.isBuffer(input)
    )
      parts.push(Object.freeze({ value: input }));
    else throw new TypeError('Unsupported PostgreSQL bind value');
    parts.push(strings[index + 1]!);
  }
  return new Fragment(parts);
}

export function join(fragments: readonly Fragment[], separator = pg`, `) {
  if (!fragments.length) throw new TypeError('Empty SQL fragment list');
  const parts: Part[] = [];
  for (const fragment of fragments) {
    if (!(fragment instanceof Fragment) || !(separator instanceof Fragment))
      throw new TypeError('Expected SQL fragments');
    if (parts.length) parts.push(...separator[partsOf]);
    parts.push(...fragment[partsOf]);
  }
  return new Fragment(parts);
}

function group(terms: readonly Fragment[], separator: Fragment) {
  return pg`(${join(
    terms.map((term) => pg`(${term})`),
    separator,
  )})`;
}

export const and = (terms: readonly Fragment[]) => group(terms, pg` AND `);
export const or = (terms: readonly Fragment[]) => group(terms, pg` OR `);
