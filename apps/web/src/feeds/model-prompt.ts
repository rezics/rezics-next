import { inferencePrompt, inferenceReplyLimit, modelItemLimit } from '@rezics/operations/inference';
import { parseTemplateJson } from '../templates/portable';
import { validSignals, type Signals } from './tuning';

export type ModelItem = { id: string; title: string; detail: string; label: string };
export type ModelSuggestion = Signals & { order: string[] };

export { modelItemLimit };
export const replyLimit = inferenceReplyLimit;
const phrases = { type: 'array', items: { type: 'string' }, maxItems: 8 };
const fields = {
  ticket: { type: 'string' },
  more: phrases,
  less: phrases,
  keep: phrases,
  allOf: phrases,
  anyOf: phrases,
  exclude: phrases,
  caps: {
    type: 'array',
    maxItems: 4,
    items: {
      type: 'object',
      properties: { phrase: { type: 'string' }, percent: { type: 'integer', minimum: 5, maximum: 95, multipleOf: 5 } },
      required: ['phrase', 'percent'],
      additionalProperties: false,
    },
  },
  variety: { type: 'boolean' },
  order: { type: 'array', items: { type: 'integer' } },
};
export const responseConstraint = {
  type: 'object',
  properties: fields,
  required: Object.keys(fields),
  additionalProperties: false,
};

function excerpt(text: string, size: number) {
  const plain = text.slice(0, size * 2).replace(/[\s\p{Cc}\p{Bidi_Control}]+/gu, ' ');
  return Array.from(plain).slice(0, size).join('').trim();
}

// The lookup stays in this tab. Project every field explicitly even if a caller passes richer rows.
export function modelInput(intent: string, items: readonly ModelItem[]) {
  const rows = items.slice(0, modelItemLimit);
  return {
    ids: rows.map((row) => row.id),
    request: excerpt(intent, 1000),
    items: rows.map((row, index) => ({
      number: index + 1,
      kind: excerpt(row.label, 48),
      title: excerpt(row.title, 96),
      excerpt: excerpt(row.detail, 160),
    })),
  };
}

type ModelInput = ReturnType<typeof modelInput>;

export function modelPrompt({ request, items }: ModelInput, ticket: string) {
  return inferencePrompt({ purpose: 'feed_tuning', ticket, request, items });
}

export function readSuggestion(text: string, ticket: string, { ids }: ModelInput): ModelSuggestion | null {
  if (text.length > replyLimit) return null;
  const parsed = parseTemplateJson(text);
  if (
    !validSignals(parsed) ||
    !('ticket' in parsed) ||
    parsed.ticket !== ticket ||
    !('order' in parsed) ||
    Object.keys(parsed).some((key) => !Object.hasOwn(fields, key))
  )
    return null;
  const { order, ticket: _ticket, ...signals } = parsed;
  if (
    !Array.isArray(order) ||
    order.length !== ids.length ||
    new Set(order).size !== ids.length ||
    order.some((n) => !Number.isInteger(n) || n < 1 || n > ids.length)
  )
    return null;
  return { ...signals, order: order.map((n) => ids[n - 1]!) };
}
