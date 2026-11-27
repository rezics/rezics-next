export const TEXT_LIMITS = Object.freeze({ bytes: 512, depth: 4, leaves: 64, phraseTokens: 32 });

export type TextNode =
  | { kind: 'term' | 'phrase'; value: string }
  | { kind: 'not'; child: TextNode }
  | { kind: 'and' | 'or'; children: TextNode[] };

export const TEXT_DIAGNOSTIC_REASONS = [
  'expected_operand',
  'unexpected_close',
  'unclosed_group',
  'unclosed_phrase',
  'unsupported_escape',
  'empty_phrase',
  'negated_operand',
  'byte_limit',
  'depth_limit',
  'leaf_limit',
  'phrase_token_limit',
] as const;
export type TextDiagnosticReason = (typeof TEXT_DIAGNOSTIC_REASONS)[number];

/** Offsets are zero-based UTF-16 boundaries, suitable for textarea selection.
 * Code-point positions and the UTF-8 byte offset are reported separately, never conflated.
 * The parser stops at 512 UTF-8 bytes; the end can include one offending code point.
 */
export type TextDiagnostic = {
  reason: TextDiagnosticReason;
  unit: 'utf16';
  start: number;
  end: number;
  codePointStart: number;
  codePointEnd: number;
  byteOffset: number;
};

export class TextSyntaxError extends Error {
  constructor(
    public readonly code: 'unsupported' | 'out_of_range',
    public readonly offset: number,
    public readonly diagnostic: TextDiagnostic,
  ) {
    super(`${code} text query at offset ${offset}`);
    this.name = 'TextSyntaxError';
  }
}

const whitespace = /\p{White_Space}/u;
const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const letterOrDigit = /[\p{L}\p{N}]/u;
const escapes = new Set(['\\', '"', '|', '(', ')', '-']);

function combine(kind: 'and' | 'or', children: TextNode[]): TextNode {
  const flattened: TextNode[] = [];
  for (const child of children) {
    if (child.kind === kind) flattened.push(...child.children);
    else flattened.push(child);
  }
  return flattened.length === 1 ? flattened[0]! : { kind, children: flattened };
}

class Parser {
  private offset = 0;
  private bytes = 0;
  private leaves = 0;

  constructor(private readonly input: string) {}

  private fail(reason: TextDiagnosticReason, start = this.offset, end?: number): never {
    const point = this.input.codePointAt(start);
    const boundary = end ?? start + (point === undefined ? 0 : point > 0xffff ? 2 : 1);
    const before = this.input.slice(0, start);
    const codePointStart = [...before].length;
    const code = reason.endsWith('_limit') ? 'out_of_range' : 'unsupported';
    throw new TextSyntaxError(code, start, {
      reason,
      unit: 'utf16',
      start,
      end: boundary,
      codePointStart,
      codePointEnd: codePointStart + [...this.input.slice(start, boundary)].length,
      byteOffset: new TextEncoder().encode(before).length,
    });
  }

  private peek(): string {
    const point = this.input.codePointAt(this.offset);
    return point === undefined ? '' : String.fromCodePoint(point);
  }

  private take(): string {
    const character = this.peek();
    const point = character.codePointAt(0)!;
    const width = point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
    if (this.bytes + width > TEXT_LIMITS.bytes) this.fail('byte_limit');
    this.bytes += width;
    this.offset += character.length;
    return character;
  }

  private skipWhitespace(): void {
    while (whitespace.test(this.peek())) this.take();
  }

  private escaped(): string {
    const start = this.offset;
    this.take();
    if (!escapes.has(this.peek())) this.fail('unsupported_escape', start, this.offset + this.peek().length);
    return this.take();
  }

  literal(): TextNode {
    const children: TextNode[] = [];
    this.skipWhitespace();
    while (this.peek()) {
      const start = this.offset;
      if (children.length === TEXT_LIMITS.leaves) this.fail('leaf_limit', start);
      let value = '';
      while (this.peek() && !whitespace.test(this.peek())) value += this.take();
      children.push({ kind: 'term', value });
      this.skipWhitespace();
    }
    if (!children.length) this.fail('expected_operand');
    return combine('and', children);
  }

  parse(): TextNode {
    const node = this.disjunction(0);
    if (this.peek()) this.fail('unexpected_close');
    return node;
  }

  private disjunction(depth: number): TextNode {
    const children = [this.conjunction(depth)];
    while (this.peek() === '|') {
      this.take();
      children.push(this.conjunction(depth));
    }
    return combine('or', children);
  }

  private conjunction(depth: number): TextNode {
    const children: TextNode[] = [];
    this.skipWhitespace();
    while (this.peek() && this.peek() !== '|' && this.peek() !== ')') {
      children.push(this.operand(depth));
      this.skipWhitespace();
    }
    if (!children.length) this.fail('expected_operand');
    return combine('and', children);
  }

  private operand(depth: number): TextNode {
    if (this.peek() !== '-') return this.primary(depth);
    const start = this.offset;
    this.take();
    const next = this.peek();
    if (!next || whitespace.test(next) || next === '-' || next === '|' || next === ')')
      this.fail('negated_operand', start);
    return { kind: 'not', child: this.primary(depth) };
  }

  private primary(depth: number): TextNode {
    if (this.peek() !== '(') return this.leaf();
    const start = this.offset;
    if (depth === TEXT_LIMITS.depth) this.fail('depth_limit', start);
    this.take();
    this.skipWhitespace();
    if (!this.peek() || this.peek() === ')') this.fail('expected_operand', start);
    const node = this.disjunction(depth + 1);
    if (this.peek() !== ')') this.fail('unclosed_group', start);
    this.take();
    return node;
  }

  private leaf(): TextNode {
    const start = this.offset;
    const phrase = this.peek() === '"';
    if (phrase) this.take();
    let value = '';
    let tokens = 0;
    let inRun = false;
    while (this.peek()) {
      const next = this.peek();
      if (next === '"' || (!phrase && (whitespace.test(next) || next === '|' || next === '(' || next === ')'))) break;
      const position = this.offset;
      const character = next === '\\' ? this.escaped() : this.take();
      value += character;
      if (phrase) {
        const single = cjk.test(character);
        const run = !single && letterOrDigit.test(character);
        if (single || (run && !inRun)) tokens++;
        inRun = run;
        if (tokens > TEXT_LIMITS.phraseTokens) this.fail('phrase_token_limit', position);
      }
    }
    if (phrase) {
      if (this.peek() !== '"') this.fail('unclosed_phrase', start);
      this.take();
    }
    if (!value) this.fail('empty_phrase', start);
    if (++this.leaves > TEXT_LIMITS.leaves) this.fail('leaf_limit', start);
    return { kind: phrase ? 'phrase' : 'term', value };
  }
}

// The cursor consumes each code point once, charging UTF-8 bytes before advancing.
// Only groups recurse into the grammar, and their depth is checked before entry.
export function parseText(input: string): TextNode {
  return new Parser(input).parse();
}

/** Ordinary API strings are words. All punctuation is data. */
export function literalText(input: string): TextNode {
  return new Parser(input).literal();
}

export type SearchText = string | TextNode;

const precedence = { term: 4, phrase: 4, not: 3, and: 2, or: 1 } as const;

/** Reopen the same expression in the shorthand editor, including literal operator characters. */
export function formatText(node: TextNode, parent?: TextNode['kind']): string {
  let value: string;
  switch (node.kind) {
    case 'term':
      value = node.value.replace(/[\\"|()]/g, '\\$&').replace(/^-/, '\\-');
      break;
    case 'phrase':
      value = '"' + node.value.replace(/[\\"]/g, '\\$&') + '"';
      break;
    case 'not':
      value = '-' + formatText(node.child, 'not');
      break;
    case 'and':
    case 'or':
      value = node.children.map((child) => formatText(child, node.kind)).join(node.kind === 'and' ? ' ' : '|');
      break;
  }
  return parent && (precedence[node.kind] < precedence[parent] || (parent === 'not' && node.kind === 'not'))
    ? '(' + value + ')'
    : value;
}

/** Validate and own structured operands directly, within the same work bounds as interactive input. */
export function readTextExpression(input: unknown): TextNode | undefined {
  let leaves = 0;
  let nodes = 0;
  let bytes = 0;
  const encoder = new TextEncoder();
  function visit(value: unknown, parent?: TextNode['kind'], depth = 0): TextNode | undefined {
    if (
      !value ||
      typeof value !== 'object' ||
      ++nodes > 3 * TEXT_LIMITS.leaves ||
      Array.isArray(value) ||
      Object.keys(value).length !== 2 ||
      !('kind' in value)
    )
      return;
    const kind = value.kind;
    if (kind !== 'term' && kind !== 'phrase' && kind !== 'not' && kind !== 'and' && kind !== 'or') return;
    if (parent && (precedence[kind] < precedence[parent] || (kind === 'not' && parent === 'not'))) depth++;
    if (depth > TEXT_LIMITS.depth) return;
    if (kind === 'term' || kind === 'phrase') {
      if (
        !('value' in value) ||
        typeof value.value !== 'string' ||
        !value.value ||
        value.value.length > TEXT_LIMITS.bytes ||
        ++leaves > TEXT_LIMITS.leaves ||
        (bytes += encoder.encode(value.value).length) > TEXT_LIMITS.bytes
      )
        return;
      if (kind === 'term' && whitespace.test(value.value)) return;
      if (kind === 'phrase') {
        let tokens = 0;
        let previousRun = false;
        for (const character of value.value) {
          const single = cjk.test(character);
          const run = !single && letterOrDigit.test(character);
          if ((single || (run && !previousRun)) && ++tokens > TEXT_LIMITS.phraseTokens) return;
          previousRun = run;
        }
      }
      return { kind, value: value.value };
    }
    if (kind === 'not') {
      if (!('child' in value)) return;
      const child = visit(value.child, kind, depth);
      return child && { kind, child };
    }
    if (
      !('children' in value) ||
      !Array.isArray(value.children) ||
      value.children.length < 2 ||
      value.children.length > TEXT_LIMITS.leaves
    )
      return;
    const children: TextNode[] = [];
    for (const item of value.children) {
      const child = visit(item, kind, depth);
      if (!child) return;
      children.push(child);
    }
    return combine(kind, children);
  }
  return visit(input);
}

export function positiveText(node: TextNode): boolean {
  switch (node.kind) {
    case 'term':
    case 'phrase':
      return true;
    case 'not':
      return false;
    case 'and':
      return node.children.some(positiveText);
    case 'or':
      return node.children.every(positiveText);
  }
}

/** The same parser supplies local deliberate-submit feedback and native admission. */
export function diagnoseText(input: string, mode: 'advanced' | 'literal' = 'advanced'): TextDiagnostic | undefined {
  try {
    if (mode === 'advanced') parseText(input);
    else literalText(input);
  } catch (error) {
    if (error instanceof TextSyntaxError) return error.diagnostic;
    throw error;
  }
}

/**
 * Parser spans are empty, one code point, or a BMP backslash plus one code point.
 * A supplementary code point is two UTF-16 units and four UTF-8 bytes; every other
 * code point is one unit and one to three bytes. The escape consumes its backslash
 * before the unconsumed second code point is reported.
 */
function textPositionsAgree(
  start: number,
  end: number,
  codePointStart: number,
  codePointEnd: number,
  byteOffset: number,
): boolean {
  const units = end - start;
  const points = codePointEnd - codePointStart;
  const span =
    (points === 0 && units === 0) ||
    (points === 1 && (units === 1 || units === 2)) ||
    (points === 2 && (units === 2 || units === 3));
  if (!span || (points === 2 && byteOffset > TEXT_LIMITS.bytes - 1)) return false;
  const supplementary = start - codePointStart;
  const bmp = codePointStart - supplementary;
  if (supplementary < 0 || bmp < 0) return false;
  const minBytes = bmp + supplementary * 4;
  const maxBytes = bmp * 3 + supplementary * 4;
  return byteOffset >= minBytes && byteOffset <= maxBytes;
}

/** Admit only a closed wire diagnostic whose positions can occur together. */
export function readTextDiagnostic(value: unknown): TextDiagnostic | undefined {
  if (!value || typeof value !== 'object') return;
  const d = value as Record<string, unknown>;
  if (!TEXT_DIAGNOSTIC_REASONS.includes(d.reason as TextDiagnosticReason) || d.unit !== 'utf16') return;
  const { start, end, codePointStart, codePointEnd, byteOffset } = d;
  const limit = TEXT_LIMITS.bytes;
  const bounded = (n: unknown, maximum: number): n is number =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= maximum;
  // The cursor stops at the byte limit. The reported end may include one more code point:
  // two UTF-16 units, or a backslash plus a supplementary character.
  if (
    !bounded(start, limit) ||
    !bounded(end, limit + 2) ||
    !bounded(codePointStart, limit) ||
    !bounded(codePointEnd, limit + 1) ||
    !bounded(byteOffset, limit)
  )
    return;
  if (!textPositionsAgree(start, end, codePointStart, codePointEnd, byteOffset)) return;
  return {
    reason: d.reason as TextDiagnosticReason,
    unit: 'utf16',
    start,
    end,
    codePointStart,
    codePointEnd,
    byteOffset,
  };
}

/** Safe operation problem fields; HTTP adapters retain their existing problem identity. */
export function textSyntaxProblem(error: TextSyntaxError) {
  return {
    errors: [{ pointer: '/text', code: error.code }],
    extensions: { textDiagnostic: error.diagnostic },
  };
}
