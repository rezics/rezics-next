import { catalogueBytes, catalogueDigest } from '@rezics/definitions/contract';
import {
  AgentHandoffProposalSchema,
  AgentHandoffSchema,
  handoffPromptLimit,
  proposeHandoff,
  type AgentHandoffProposal,
} from '@rezics/operations/agent-handoff';
import { type Static, Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { condition, cursor, filter, revision, visibility } from './collection-common.ts';
import type { ReaderSyncStore } from './reader-sync-checkpoint.ts';
import { AgentError, closed, id } from './runtime.ts';

export type CollectionReviewStore = ReaderSyncStore;
const digest = t.String({ pattern: '^sha256:[a-f0-9]{64}$', maxLength: 71 });
const position = t.Integer({ minimum: 1, maximum: 100 });
const base = {
  format: t.Literal('rezics.list-review/1'),
  ticket: AgentHandoffSchema.properties.ticket,
  collectionId: id,
  revision,
  visibility,
  view: t.Literal('BASIC'),
  limit: t.Literal(100),
  returnEntries: t.Array(t.Object({ number: position, memberId: id }, closed), { maxItems: 20 }),
};
const schema = t.Union([
  t.Object({ ...base, scope: t.Literal('all-occurrences') }, closed),
  t.Object(
    { ...base, scope: t.Literal('all-matches'), filter, filterReleaseKey: digest, sort: t.Literal('id') },
    closed,
  ),
]);
export type ReviewRequest = Static<typeof schema>;
type Proposal = Extract<AgentHandoffProposal, { kind: 'list' }>;
const listSchema = AgentHandoffProposalSchema.anyOf.find((entry) => Value.Check(entry.properties.kind, 'list'));
if (!listSchema || !('order' in listSchema.properties)) throw new Error('Missing list handoff contract.');
export const order = listSchema.properties.order;

export function stamp(value: unknown) {
  return catalogueDigest(catalogueBytes(value));
}

export function unavailable(): never {
  throw new AgentError('Check the approved list request, private checkpoint, account, connection and expiry.', {
    code: 'list_review_unavailable',
    next: 'check_access',
  });
}

export function changed(): never {
  throw new AgentError('The review evidence changed. Close this visit and approve a fresh list request.', {
    code: 'list_review_changed',
    next: 'restart_selection',
  });
}

export function invalidProposal(): never {
  throw new AgentError(
    'Use the current receipt and two or more distinct approved numbers with reasons and uncertainty.',
    {
      code: 'list_review_proposal',
      next: 'collection_review_status',
    },
  );
}

export function readRequest(value: unknown): ReviewRequest {
  try {
    if (
      catalogueBytes(value).length > 4 * handoffPromptLimit ||
      JSON.stringify(value).length > handoffPromptLimit ||
      !Value.Check(schema, value)
    )
      unavailable();
    const entries = value.returnEntries;
    if (
      entries.length === 1 ||
      entries.some(({ number }, i) => number <= (entries[i - 1]?.number ?? 0)) ||
      new Set(entries.map((item) => item.memberId)).size !== entries.length
    )
      unavailable();
    if (value.scope === 'all-matches' && !Value.Equal(condition(value.filter), value.filter)) unavailable();
    return structuredClone(value);
  } catch {
    throw new AgentError(
      'Use the complete current list request from the Web editor, including its exact filter and release.',
      {
        code: 'invalid_list_review',
        next: 'request_current_selection',
      },
    );
  }
}

export function checkedReply(
  request: ReviewRequest,
  items: { number: number; title: string }[],
  proposal: Proposal['order'],
) {
  const picked = new Set(proposal.map(({ number }) => number));
  const context = {
    kind: 'list' as const,
    revision: request.revision,
    items: items.filter(({ number }) => picked.has(number)).map(({ number, title }) => ({ number, title })),
  };
  const reply = proposeHandoff(
    { version: 1, ticket: request.ticket, request: 'Review list order', context },
    { kind: 'list', order: proposal },
  );
  if (!reply || reply.kind !== 'list' || proposal.some(({ reason }) => /\p{Bidi_Control}/u.test(reason)))
    invalidProposal();
  return reply;
}

const count = t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
const next = t.Union([t.Null(), cursor]);
const checkpoint = t.Object(
  {
    format: t.Literal('rezics.collection-review/1'),
    binding: digest,
    visit: id,
    receipt: id,
    expiresAt: count,
    retryAt: count,
    pages: count,
    rows: count,
    unavailableRows: count,
    complete: t.Boolean(),
    positionLost: t.Boolean(),
    // A confirmed restart must prove the same pages through the original stopping point.
    prefix: t.Union([digest, t.Null()]),
    replay: t.Union([t.Object({ pages: count, prefix: digest }, closed), t.Null()]),
    cursor: next,
    // Cycle detection uses one moving reference, irrespective of the list's length.
    trail: t.Union([t.Null(), t.Object({ checkpoint: next, interval: count, sinceCheckpoint: count }, closed)]),
    definitionHead: t.Union([count, t.Null()]),
    lastSubject: t.Union([id, t.Null()]),
    selected: t.Array(
      t.Object(
        {
          number: position,
          identity: digest,
          subject: t.Union([id, t.Null()]),
          target: digest,
        },
        closed,
      ),
      { maxItems: 20 },
    ),
    // A page may prove several separate occurrences of the same canonical work.
    witnesses: t.Array(
      t.Object(
        {
          before: next,
          page: digest,
          numbers: t.Array(position, { minItems: 1, maxItems: 20, uniqueItems: true }),
          offset: count,
        },
        closed,
      ),
      { maxItems: 20 },
    ),
    proposal: t.Union([t.Null(), order]),
  },
  closed,
);
export type ReviewState = Static<typeof checkpoint>;

const stored = t.Object({ state: checkpoint, check: digest }, closed);
export function load(store: CollectionReviewStore) {
  const { value, version } = store.load();
  if (!Number.isSafeInteger(version) || version < 0) unavailable();
  if (value === null) return { version, state: null };
  if (!version || !Value.Check(stored, value) || stamp(value.state) !== value.check) unavailable();
  const state = structuredClone(value.state);
  const numbers = state.witnesses.flatMap((witness) => witness.numbers);
  if (
    state.complete !== (state.pages > 0 && !state.cursor) ||
    !Number.isSafeInteger(state.rows + state.unavailableRows) ||
    state.rows + state.unavailableRows > state.pages * 100 ||
    (state.pages === 0) !== (state.trail === null) ||
    (state.pages === 0) !== (state.prefix === null) ||
    (state.replay && (state.complete || state.pages >= state.replay.pages)) ||
    (state.positionLost && !state.pages) ||
    (!state.pages && state.cursor) ||
    (state.proposal && !state.complete) ||
    numbers.length > 20 ||
    new Set(numbers).size !== numbers.length
  )
    unavailable();
  return { version, state };
}

export function save(store: CollectionReviewStore, version: number, state: ReviewState) {
  state.receipt = crypto.randomUUID();
  const value = { state, check: stamp(state) };
  if (!Value.Check(stored, value) || catalogueBytes(value).length > 128 * 1024 || !store.save(version, value))
    unavailable();
}

export function inspectCollectionReview(store: CollectionReviewStore) {
  const { state, version } = load(store);
  if (!state) return { version, phase: version ? 'closed' : 'empty' };
  return {
    version,
    phase:
      Date.now() >= state.expiresAt
        ? 'expired'
        : state.positionLost
          ? 'position_lost'
          : state.proposal
            ? 'proposed'
            : state.complete
              ? 'complete'
              : 'reading',
    expiresAt: state.expiresAt,
    pages: state.pages,
    visibleRows: state.rows,
    returnedUnavailableRows: state.unavailableRows,
  };
}

export function revokeCollectionReview(store: CollectionReviewStore, version: number) {
  if (!Number.isSafeInteger(version) || version < 1 || !store.save(version, null)) unavailable();
}
