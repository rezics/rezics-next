/**
 * Composition of owner-authored PostgreSQL statements only. Expressions here are SQL from
 * the enclosing statement. Request values always travel separately in the bind array.
 * Reylo's public Standard Query exposes compiled text and values but no placeholder spans.
 */
type Statement = { readonly sql: string; readonly params: readonly string[] };
type ParameterName<Q> = Q extends { readonly '~reylo': { readonly input: infer Input } }
  ? keyof Input & string
  : string;

/** Refer to an enclosing static query's bind by name, including after a parameter reorder. */
export function sqlParameter<Q extends Statement>(query: Q, name: ParameterName<Q>) {
  const index = query.params.indexOf(name);
  if (index < 0) throw new TypeError('Missing SQL parameter ' + name);
  return '$' + (index + 1);
}

// A dollar or E can belong to an unquoted identifier. Only digits and dollars
// can extend a name without also starting one. Never cross a consumed token.
function inIdentifier(text: string, index: number, floor: number) {
  while (index > floor) {
    const char = text[--index]!;
    if (char === '$' || (char >= '0' && char <= '9')) continue;
    return /[a-zA-Z_\u0080-\uffff]/.test(char);
  }
  return false;
}

// PostgreSQL with standard_conforming_strings on. Skip entire identifiers (a$b is legal),
// quoted regions and nested comments. Visit original slots only, never their replacements.
export function visitPgParameters(text: string, visit: (slot: number, start: number, end: number) => void) {
  // Match possible delimiters and slots without allocating a match for every SQL word.
  const token = /--[^\r\n]*|\/\*|[Ee]?'|"|\$(\d+)|\$(?:[a-zA-Z_\u0080-\uffff][\w\u0080-\uffff]*)?\$/g;
  for (let match, floor = 0; (match = token.exec(text)); floor = token.lastIndex) {
    const part = match[0];
    if (part.startsWith('--')) continue;
    if (part[0] === '$' && inIdentifier(text, match.index, floor)) {
      const tail = /[\w$\u0080-\uffff]*/y;
      tail.lastIndex = token.lastIndex;
      tail.test(text);
      token.lastIndex = tail.lastIndex;
      continue;
    }
    if (match[1]) {
      const slot = Number(match[1]);
      if (slot < 1 || slot > 65535 || /[a-zA-Z_\u0080-\uffff]/.test(text[token.lastIndex] ?? ''))
        throw new RangeError('Invalid PostgreSQL parameter');
      visit(slot, match.index, token.lastIndex);
    } else if (part === '/*') {
      const nesting = /\/\*|\*\//g;
      nesting.lastIndex = token.lastIndex;
      for (let level = 1; level;) {
        const delimiter = nesting.exec(text);
        if (!delimiter) throw new TypeError('Unterminated SQL comment');
        level += delimiter[0] === '/*' ? 1 : -1;
      }
      token.lastIndex = nesting.lastIndex;
    } else if (part.startsWith('$')) {
      const end = text.indexOf(part, token.lastIndex);
      if (end < 0) throw new TypeError('Unterminated SQL dollar quote');
      token.lastIndex = end + part.length;
    } else if (part.endsWith("'") || part === '"') {
      const quote = part.at(-1)!;
      const escapes = part.length === 2 && !inIdentifier(text, match.index, floor);
      let i = token.lastIndex;
      for (;;) {
        if (i >= text.length) throw new TypeError('Unterminated SQL quote');
        const char = text[i++];
        if (char === '\\' && escapes) i++;
        if (char !== quote) continue;
        if (text[i] !== quote) break;
        i++;
      }
      token.lastIndex = i;
    }
  }
}

function substitute(text: string, resolve: (slot: number) => string) {
  let written = '';
  let from = 0;
  visitPgParameters(text, (slot, start, end) => {
    written += text.slice(from, start) + resolve(slot);
    from = end;
  });
  return written + text.slice(from);
}

/** Map the local slots of a fixed statement to expressions in the enclosing SQL. */
export function bindSqlOperands(text: string, expressions: readonly string[]) {
  return substitute(text, (slot) => {
    const expression = expressions[slot - 1];
    if (!expression) throw new TypeError('Missing SQL operand $' + slot);
    return expression;
  });
}

/** Embed a static Reylo statement using the names of its parameters, independent of their order. */
export function correlateSql<Q extends Statement>(
  query: Q,
  expressions: Readonly<Record<ParameterName<Q>, string> & Record<string, string>>,
) {
  return bindSqlOperands(
    query.sql.trim().replace(/;$/, ''),
    query.params.map((name) => {
      if (!Object.hasOwn(expressions, name)) throw new TypeError('Missing SQL operand ' + name);
      return expressions[name]!;
    }),
  );
}

export function shiftSqlParameters(text: string, offset: number, count: number) {
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    offset + count > 65535
  )
    throw new RangeError('Invalid PostgreSQL parameter range');
  let highest = 0;
  const shifted = substitute(text, (slot) => {
    highest = Math.max(highest, slot);
    return '$' + (slot + offset);
  });
  if (highest !== count) throw new RangeError('SQL operand count does not match bindings');
  return shifted;
}

/** Only append values once the statement's local range has been validated. */
export function appendSql(values: unknown[], text: string, bindings: readonly unknown[]) {
  const shifted = shiftSqlParameters(text, values.length, bindings.length);
  for (let i = 0, count = bindings.length; i < count; i++) values.push(bindings[i]);
  return shifted;
}
