import { Check } from 'typebox/schema';
import * as t from 'typebox/type';
import { choiceLimits, occurrencePattern } from './choice.ts';

export const saveLimits = Object.freeze({ page: 8, depth: 32, counters: 128, visitBytes: 22 * 1024, visits: 32768 });
const closed = { additionalProperties: false } as const;
const position = t.Object(
  {
    occurrenceId: t.String({ pattern: occurrencePattern }),
    point: t.Integer({ minimum: 0, maximum: choiceLimits.points }),
  },
  closed,
);
const counter = t.Object(
  {
    key: t.String({ minLength: 1, maxLength: choiceLimits.key, pattern: '^[^\\u0000-\\u001f\\u007f]+$' }),
    value: t.Integer({ minimum: -choiceLimits.integer, maximum: choiceLimits.integer }),
  },
  closed,
);
const step = t.Integer({ minimum: 0, maximum: saveLimits.visits });
const revision = t.Integer({ minimum: 0, maximum: 2147483647 });
export const visitSchema = t.Object(
  {
    parent: step,
    selected: t.Array(t.String({ pattern: '^option:[0-9a-f]{32}$' }), { maxItems: choiceLimits.options }),
    position,
    returns: t.Array(t.Object({ ...position.properties, step: t.Optional(step) }, closed), {
      maxItems: saveLimits.depth,
    }),
    transition: t.Optional(
      t.Union([t.Literal('continue'), t.Literal('call'), t.Literal('goto'), t.Literal('return'), t.Literal('end')]),
    ),
    lastFork: t.Optional(step),
    resumeStep: t.Optional(step),
    counters: t.Array(counter, { maxItems: saveLimits.counters }),
    ended: t.Boolean(),
  },
  closed,
);
export const headSchema = t.Object({ count: step, cursor: step }, closed);
export const visitsSchema = t.Array(visitSchema, { maxItems: saveLimits.page });
export const saveReceiptSchema = t.Object({ generation: revision, revision }, closed);
export const savePageSchema = t.Object(
  {
    ...saveReceiptSchema.properties,
    ...headSchema.properties,
    writable: t.Boolean(),
    lastRelease: t.Union([t.String({ pattern: occurrencePattern }), t.Null()]),
    first: step,
    visits: visitsSchema,
  },
  closed,
);
export const saveChangeSchema = t.Object(
  {
    generation: revision,
    expectedRevision: t.Integer({ minimum: 0, maximum: 2147483646 }),
    change: t.Union([
      t.Object({ kind: t.Literal('visit'), visit: visitSchema }, closed),
      t.Object({ kind: t.Literal('revisit'), step }, closed),
    ]),
  },
  closed,
);

export type Position = t.Static<typeof position>;
export type Visit = t.Static<typeof visitSchema>;
export type Head = t.Static<typeof headSchema>;
export type SaveReceipt = t.Static<typeof saveReceiptSchema>;
export type SavePage = t.Static<typeof savePageSchema>;
export type SaveChange = t.Static<typeof saveChangeSchema>;

export function isVisit(input: unknown): input is Visit {
  if (!Check(visitSchema, input)) return false;
  const visit = input as Visit;
  return (
    new Set(visit.selected).size === visit.selected.length &&
    new Set(visit.counters.map((c) => c.key)).size === visit.counters.length &&
    visit.counters.every((c) => c.key === c.key.trim() && c.key.length <= choiceLimits.key && c.value !== 0) &&
    (!visit.ended || !visit.returns.length) &&
    (visit.lastFork === undefined || visit.lastFork <= visit.parent) &&
    (visit.resumeStep === undefined || (visit.transition === 'return' && visit.resumeStep <= visit.parent)) &&
    visit.returns.every((frame) => frame.step === undefined || frame.step <= visit.parent) &&
    new TextEncoder().encode(JSON.stringify(visit)).byteLength <= saveLimits.visitBytes
  );
}

export function isSaveChange(input: unknown): input is SaveChange {
  if (!Check(saveChangeSchema, input)) return false;
  const { change } = input as SaveChange;
  return change.kind === 'revisit' || isVisit(change.visit);
}

export function firstOnPage(step: number) {
  return step === 0 ? 0 : step - ((step - 1) % saveLimits.page);
}

export function isSavePage(input: unknown, step?: number): input is SavePage {
  if (!Check(savePageSchema, input)) return false;
  const { cursor, count, first, visits } = input as SavePage;
  if (cursor > count || (step ?? cursor) > count || firstOnPage(step ?? cursor) !== first) return false;
  if (first === 0) return visits.length === 0;
  return (
    visits.length === Math.min(count - first + 1, saveLimits.page) &&
    visits.every((visit, index) => visit.parent < first + index && isVisit(visit))
  );
}

export function isSaveReceipt(input: unknown): input is SaveReceipt {
  return Check(saveReceiptSchema, input);
}
