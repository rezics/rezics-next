import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { exactProgressDecimalIssue } from '@rezics/progress';
import { AgentError, closed, id } from './runtime.ts';
import { validateAudiobookshelfBinding } from './audiobookshelf.ts';
import { calibreBinding, validateCalibreBinding } from './calibre.ts';

/** One durable, host-private row. A successful compare-and-swap advances its version by one. */
export interface ReaderSyncStore {
  load(): { version: number; value: unknown };
  save(version: number, value: unknown): boolean;
}
const origin = t.String({ minLength: 1, maxLength: 1024 });
const providerId = t.String({ pattern: '^[a-zA-Z0-9_-]{1,128}$' });
const number = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
const date = t.Integer({ minimum: 0, maximum: 8.64e15 });
const amount = t.String({ maxLength: 19 });
export const personalSessionIdSchema = t.String({ pattern: '^[A-Za-z0-9_-]{1,1024}$' });
const selection = t.Object(
  {
    origin,
    accountId: id,
    deviceId: id,
    sessionId: id,
    editionId: id,
    unit: t.Union([t.Literal('second'), t.Literal('percent')]),
    source: t.Union([t.Object({ origin, userId: providerId, libraryItemId: providerId }, closed), calibreBinding]),
  },
  closed,
);
const observation = t.Object(
  {
    updatedAt: date,
    source: amount,
    revision: number,
    saved: t.Union([amount, t.Null()]),
  },
  closed,
);
const pending = t.Object(
  {
    key: id,
    proposal: observation,
    retryAt: date,
    attempts: number,
    effect: t.Union([t.Literal('unknown'), t.Literal('not_applied'), t.Literal('applied')]),
  },
  closed,
);
const link = t.Object(
  {
    selection,
    // Bound by the signed connection, never supplied as part of the reader selection.
    personalSessionId: t.Optional(personalSessionIdSchema),
    subjectId: id,
    versionSubjectId: t.Union([id, t.Null()]),
    policy: t.Union([t.Literal('review'), t.Literal('forward')]),
    cursor: observation,
    sourceThrough: date,
    reviewRequired: t.Boolean(),
    pending: t.Union([pending, t.Null()]),
  },
  closed,
);
export type ReaderSyncSelection = Static<typeof selection>;
export type Observation = Static<typeof observation>;
export type Pending = Static<typeof pending>;
export type Link = Static<typeof link>;
export function invalid(message: string, code = 'reader_selection', next = 'check_host'): never {
  throw new AgentError(message, { code, next });
}
export function validateSelection(value: unknown): asserts value is ReaderSyncSelection {
  if (!Value.Check(selection, value)) invalid('Choose an exact device, account, source, edition, session and unit.');
  const { source } = value;
  if ('kind' in source) {
    if (value.unit !== 'percent' || !validateCalibreBinding(source))
      invalid('Choose one local calibre book, two distinct custom columns and a percent measure.');
  } else if (!validateAudiobookshelfBinding(source) || value.origin === source.origin) {
    invalid('Choose separate server origins and an exact Audiobookshelf account and item.');
  }
  try {
    if (new URL(value.origin).origin === value.origin) return;
  } catch {
    /* Reject noncanonical origins below. */
  }
  invalid('Check the Kernel origin.');
}

function sameSource(a: ReaderSyncSelection['source'], b: ReaderSyncSelection['source']) {
  if ('kind' in a || 'kind' in b) {
    return (
      'kind' in a &&
      'kind' in b &&
      a.library === b.library &&
      a.bookId === b.bookId &&
      a.bookUuid === b.bookUuid &&
      a.percentField === b.percentField &&
      a.updatedField === b.updatedField
    );
  }
  return a.origin === b.origin && a.libraryItemId === b.libraryItemId && a.userId === b.userId;
}

function sameSelection(a: ReaderSyncSelection, b: ReaderSyncSelection) {
  return (
    a.origin === b.origin &&
    a.accountId === b.accountId &&
    a.deviceId === b.deviceId &&
    a.editionId === b.editionId &&
    a.sessionId === b.sessionId &&
    a.unit === b.unit &&
    sameSource(a.source, b.source)
  );
}

export function validPoint(point: Observation, unit: ReaderSyncSelection['unit']) {
  const rules = unit === 'second' ? { step: '1' } : { max: '100', step: '0.01' };
  return (
    point.updatedAt > 0 &&
    !exactProgressDecimalIssue(point.source, rules) &&
    (point.saved === null || !exactProgressDecimalIssue(point.saved, rules))
  );
}

export function checkpoint(store: ReaderSyncStore, target: ReaderSyncSelection, personalSessionId?: string) {
  const { version, value } = store.load();
  if (version === 0 && value === null) return { version, link: null };
  if (
    !Number.isSafeInteger(version) ||
    version < 1 ||
    !Value.Check(link, value) ||
    !sameSelection(value.selection, target) ||
    value.personalSessionId !== personalSessionId ||
    (personalSessionId !== undefined && value.policy !== 'review') ||
    (value.versionSubjectId ?? value.subjectId) !== target.editionId ||
    !validPoint(value.cursor, target.unit) ||
    value.sourceThrough < value.cursor.updatedAt ||
    (value.pending && !validPoint(value.pending.proposal, target.unit))
  )
    invalid(
      'This link was revoked, changed or belongs to another selection. Check the local host.',
      'reader_unavailable',
    );
  return { version, link: value };
}

export function changed(): never {
  invalid(
    'The link changed or was revoked. An in-flight command may still have applied. Inspect the saved session.',
    'reader_changed',
    'read_state',
  );
}

/** Offline owner inspection exposes no positions, credentials, keys or account identifiers. */
export function inspectReaderSync(store: ReaderSyncStore) {
  const { version, value } = store.load();
  if (version === 0 && value === null) return { version, state: 'unlinked', outstanding: false } as const;
  if (Value.Check(t.Object({ revoked: t.Literal(true), outstanding: t.Boolean() }, closed), value))
    return { version, state: 'revoked', outstanding: value.outstanding } as const;
  if (!Value.Check(link, value)) return { version, state: 'unknown', outstanding: true } as const;
  return { version, state: 'linked', outstanding: !!value.pending } as const;
}

/** Offline and terminal. A command already handed to transport may still commit. */
export function revokeReaderSync(store: ReaderSyncStore, expectedVersion?: number) {
  const { version, state, outstanding } = inspectReaderSync(store);
  if (expectedVersion !== undefined && expectedVersion !== version) changed();
  if (state === 'revoked') return { state, outstanding } as const;
  if (!store.save(version, { revoked: true, outstanding })) changed();
  return { state: 'revoked', outstanding } as const;
}
