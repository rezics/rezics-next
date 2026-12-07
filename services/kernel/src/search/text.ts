import {
  TextSyntaxError,
  textSyntaxProblem,
  literalText,
  readTextExpression,
  positiveText,
  type TextNode,
} from '@rezics/search-text';
export { TEXT_LIMITS, TextSyntaxError, parseText, positiveText, textSyntaxProblem } from '@rezics/search-text';
export type { TextNode } from '@rezics/search-text';

import { ProblemError } from '../http/problem-error.ts';

export function admitText(input: unknown): TextNode {
  if (typeof input === 'string') {
    try {
      return literalText(input);
    } catch (error) {
      if (error instanceof TextSyntaxError) throw new ProblemError('unsupported_query', textSyntaxProblem(error));
      throw error;
    }
  }
  const expression = readTextExpression(input);
  if (!expression)
    throw new ProblemError('invalid_request', { errors: [{ pointer: '/text', code: 'invalid_format' }] });
  return expression;
}

/** Older string cursors interpreted operator characters. Preserve unambiguous bindings. */
export function bindTextOperand(input: import('@rezics/search-text').SearchText) {
  return typeof input === 'string' && /[()|"\\]|(?:^|\p{White_Space})-/u.test(input) ? { literal: input } : input;
}

type TextQuery =
  | { match: Record<string, { query: string; operator: 'and'; _name?: string; zero_terms_query?: 'all'; boost?: 0 }> }
  | { match_phrase: Record<string, { query: string; _name?: string }> }
  | { bool: { must?: TextQuery[]; must_not?: TextQuery[]; should?: TextQuery[]; minimum_should_match?: 1 } };

export type TextLeaf = { name: string; kind: 'term' | 'phrase'; value: string; negated: boolean };

export function textOperandQuery(
  { kind, value }: Extract<TextNode, { kind: 'term' | 'phrase' }>,
  field: string,
  name?: string,
): TextQuery {
  const named = name === undefined ? {} : { _name: name };
  return kind === 'phrase'
    ? { match_phrase: { [field]: { query: value, ...named } } }
    : { match: { [field]: { query: value, operator: 'and', ...named } } };
}

const separator = /^[\p{P}\p{S}\p{M}\p{Cf}]+$/u;

/** Only unquoted symbol operands can be neutral. A conjunction still needs a real positive match. */
export function conjunctiveSeparators(children: readonly TextNode[], negated: boolean) {
  if (negated) return undefined;
  const terms = children.filter((child) => child.kind === 'term' && separator.test(child.value));
  if (!terms.length) return undefined;
  const neutral = new Set<TextNode>(terms);
  const requireSymbol = !children.some((child) => !neutral.has(child) && positiveText(child));
  if (requireSymbol && terms.length === 1) return undefined;
  return { neutral, requireSymbol };
}

export function compileText(
  node: TextNode,
  { field, prefix }: { field: string; prefix: string },
): { query: Record<string, unknown>; leaves: TextLeaf[] } {
  const leaves: TextLeaf[] = [];
  function compile(current: TextNode, negated: boolean, optionalEmpty = false): TextQuery {
    switch (current.kind) {
      case 'term':
      case 'phrase': {
        const name = `${prefix}${leaves.length}`;
        const { kind, value } = current;
        leaves.push({ name, kind, value, negated });
        const term = textOperandQuery(current, field, name);
        if (kind === 'phrase' || !optionalEmpty) return term;
        // Only the original term scores and can report a matched leaf. The installed analyzer
        // decides whether this symbol has tokens (e.g. emoji) or is a neutral separator.
        return {
          bool: {
            should: [
              term,
              { match: { [field]: { query: value, operator: 'and', zero_terms_query: 'all', boost: 0 } } },
            ],
            minimum_should_match: 1,
          },
        };
      }
      case 'not':
        return { bool: { must_not: [compile(current.child, !negated)] } };
      case 'and': {
        const must: TextQuery[] = [];
        const must_not: TextQuery[] = [];
        const separators = conjunctiveSeparators(current.children, negated);
        const symbolMatches: TextQuery[] = [];
        for (const child of current.children) {
          if (child.kind === 'not') must_not.push(compile(child.child, !negated));
          else {
            const optional = separators?.neutral.has(child) ?? false;
            must.push(compile(child, negated, optional));
            if (separators?.requireSymbol && optional && child.kind === 'term')
              symbolMatches.push({ match: { [field]: { query: child.value, operator: 'and', boost: 0 } } });
          }
        }
        return {
          bool: {
            ...(must.length ? { must } : {}),
            ...(must_not.length ? { must_not } : {}),
            ...(symbolMatches.length ? { should: symbolMatches, minimum_should_match: 1 } : {}),
          },
        };
      }
      case 'or':
        return { bool: { should: current.children.map((child) => compile(child, negated)), minimum_should_match: 1 } };
    }
  }
  return { query: compile(node, false), leaves };
}
