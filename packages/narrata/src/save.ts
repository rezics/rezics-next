import { Check } from 'typebox/schema';
import * as t from 'typebox/type';
import { choiceLimits, isStateKey, occurrencePattern, optionPattern } from './choice.ts';

export const saveLimits = Object.freeze({
  page: 8,
  depth: 32,
  counters: 128,
  visitBytes: 22 * 1024,
  visits: 32768,
  markers: 128,
  name: 80,
  language: 128,
  endings: 128,
  trialVisits: 128,
  trialBytes: 160 * 1024,
});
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
    chosenAt: t.Optional(t.String({ pattern: occurrencePattern })),
    selected: t.Array(t.String({ pattern: optionPattern }), { maxItems: choiceLimits.options }),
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
const name = t.String({ maxLength: saveLimits.name, pattern: '^[^\\u0000-\\u001f\\u007f]*$' });
const marker = t.Object({ step, name }, closed);
const personal = {
  markers: t.Optional(t.Array(marker, { maxItems: saveLimits.markers })),
  endings: t.Optional(t.Array(step, { maxItems: saveLimits.endings })),
  language: t.Optional(t.String({ minLength: 1, maxLength: saveLimits.language, pattern: '^[A-Za-z0-9-]+$' })),
};
export const headSchema = t.Object({ count: step, cursor: step, epoch: t.Optional(revision), ...personal }, closed);
export const guestRouteSchema = t.Object(
  {
    cursor: step,
    visits: t.Array(visitSchema, { maxItems: saveLimits.trialVisits }),
    ...personal,
  },
  closed,
);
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
    language: personal.language,
    change: t.Union([
      t.Object({ kind: t.Literal('visit'), visit: visitSchema, ending: t.Optional(t.Boolean()) }, closed),
      t.Object({ kind: t.Literal('marker'), step, name: t.Union([name, t.Null()]) }, closed),
      t.Object({ kind: t.Literal('import'), trial: guestRouteSchema }, closed),
      t.Object({ kind: t.Literal('trash') }, closed),
      t.Object({ kind: t.Literal('revisit'), step }, closed),
    ]),
  },
  closed,
);

export type GuestRoute = t.Static<typeof guestRouteSchema>;
export type Marker = t.Static<typeof marker>;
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
    visit.counters.every((c) => isStateKey(c.key) && (c.key.startsWith('picked:') ? c.value === 1 : c.value !== 0)) &&
    (!visit.ended || !visit.returns.length) &&
    (visit.lastFork === undefined || visit.lastFork <= visit.parent) &&
    (visit.resumeStep === undefined || (visit.transition === 'return' && visit.resumeStep <= visit.parent)) &&
    visit.returns.every((frame) => frame.step === undefined || frame.step <= visit.parent) &&
    new TextEncoder().encode(JSON.stringify(visit)).byteLength <= saveLimits.visitBytes
  );
}

function validHead({ count, cursor, markers = [], endings = [] }: Head): boolean {
  return (
    cursor <= count &&
    new Set(markers.map((mark) => mark.step)).size === markers.length &&
    markers.every(
      (mark) => mark.step <= count && mark.name.length <= saveLimits.name && mark.name === mark.name.trim(),
    ) &&
    new Set(endings).size === endings.length &&
    endings.every((at) => at <= count)
  );
}

export function isHead(input: unknown): input is Head {
  return Check(headSchema, input) && validHead(input as Head);
}

export function isGuestRoute(input: unknown): input is GuestRoute {
  if (!Check(guestRouteSchema, input)) return false;
  const trial = input as GuestRoute;
  return (
    validHead({ ...trial, count: trial.visits.length }) &&
    trial.visits.every((visit, i) => visit.parent <= i && isVisit(visit)) &&
    new TextEncoder().encode(JSON.stringify(trial)).byteLength <= saveLimits.trialBytes
  );
}

/** An opening bookmark is meaningful even before the reader makes the first choice. */
export function hasTrialProgress(trial: GuestRoute): boolean {
  return trial.visits.length > 0 || !!trial.markers?.length;
}

export function isSaveChange(input: unknown): input is SaveChange {
  if (!Check(saveChangeSchema, input)) return false;
  const { change } = input as SaveChange;
  switch (change.kind) {
    case 'visit':
      return isVisit(change.visit);
    case 'marker':
      return change.name === null || (change.name.length <= saveLimits.name && change.name === change.name.trim());
    case 'import':
      return isGuestRoute(change.trial) && hasTrialProgress(change.trial);
    default:
      return true;
  }
}

export function firstOnPage(step: number) {
  return step === 0 ? 0 : step - ((step - 1) % saveLimits.page);
}

export function isSavePage(input: unknown, step?: number): input is SavePage {
  if (!Check(savePageSchema, input)) return false;
  const { cursor, count, first, visits } = input as SavePage;
  if (!validHead(input as SavePage) || (step ?? cursor) > count || firstOnPage(step ?? cursor) !== first) return false;
  if (first === 0) return visits.length === 0;
  return (
    visits.length === Math.min(count - first + 1, saveLimits.page) &&
    visits.every((visit, index) => visit.parent < first + index && isVisit(visit))
  );
}

export function isSaveReceipt(input: unknown): input is SaveReceipt {
  return Check(saveReceiptSchema, input);
}

export class SaveRejected extends Error {
  constructor(readonly reason: 'invalid' | 'conflict' | 'limit') {
    super('Cannot update story progress: ' + reason);
  }
}

function offset(visit: Visit, count: number): Visit {
  const move = (at: number) => (at ? at + count : 0);
  return {
    ...visit,
    parent: move(visit.parent),
    ...(visit.lastFork !== undefined && { lastFork: move(visit.lastFork) }),
    ...(visit.resumeStep !== undefined && { resumeStep: move(visit.resumeStep) }),
    returns: visit.returns.map((frame) => (frame.step === undefined ? frame : { ...frame, step: move(frame.step) })),
  };
}

/** The account and temporary readers share one append-only branch contract.
 * Step zero always denotes the same published opening, including when importing a second path. */
export function reviseStory(current: Head, input: SaveChange): { head: Head; appended: Visit[] } {
  const { change, language } = input;
  const { count, cursor } = current;
  const head = { ...current };
  const appended: Visit[] = [];
  if (language) head.language = language;
  switch (change.kind) {
    case 'visit': {
      if (change.visit.parent !== cursor) throw new SaveRejected('conflict');
      if (count >= saveLimits.visits) throw new SaveRejected('limit');
      head.cursor = head.count = count + 1;
      appended.push(change.visit);
      if (change.ending || change.visit.ended)
        head.endings = [head.cursor, ...(current.endings ?? [])].slice(0, saveLimits.endings);
      break;
    }
    case 'revisit': {
      if (change.step > count || change.step === cursor) throw new SaveRejected('invalid');
      head.cursor = change.step;
      break;
    }
    case 'marker': {
      if (change.step > count) throw new SaveRejected('invalid');
      const markers = (current.markers ?? []).filter((m) => m.step !== change.step);
      if (change.name !== null) markers.unshift({ step: change.step, name: change.name });
      if (markers.length > saveLimits.markers) throw new SaveRejected('limit');
      head.markers = markers;
      break;
    }
    case 'import': {
      const { trial } = change;
      if (count + trial.visits.length > saveLimits.visits) throw new SaveRejected('limit');
      const move = (n: number) => (n ? n + count : 0);
      appended.push(...trial.visits.map((v) => offset(v, count)));
      if (!appended.every(isVisit)) throw new SaveRejected('limit');
      head.count = count + appended.length;
      head.cursor = move(trial.cursor);
      if (trial.language) head.language = trial.language;
      const existing = current.markers ?? [];
      const markers = (trial.markers ?? []).filter((mark) => mark.step > 0 || !existing.some((m) => m.step === 0));
      if (markers.length + existing.length > saveLimits.markers) throw new SaveRejected('limit');
      head.markers = [...markers.map((mark) => ({ ...mark, step: move(mark.step) })), ...existing];
      head.endings = [...new Set([...(trial.endings ?? []).map(move), ...(current.endings ?? [])])].slice(
        0,
        saveLimits.endings,
      );
      break;
    }
    case 'trash':
      throw new SaveRejected('invalid');
  }
  return { head, appended };
}
