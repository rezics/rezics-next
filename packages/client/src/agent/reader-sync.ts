import { PERSONAL_AGENT_CLIENT_ID } from '@rezics/auth-contract';
import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import {
  MAX_PROGRESS_MEASURES,
  readerEditionId,
  readerPositionUnits,
  reviewReaderPosition,
  type ReaderPositionReview,
} from '@rezics/progress';
import { decodeKernelFailure, parseRetryAfterDeadline } from '../problem.ts';
import type { AgentDecision, AgentHost, PersonalAgentSession } from './host-approval.ts';
import {
  AgentDelivery,
  closed,
  command,
  dispatcher,
  id,
  result,
  tool,
  type AgentContext,
  type AgentOptions,
} from './runtime.ts';
import { readAudiobookshelf } from './audiobookshelf.ts';
import { readCalibrePosition, type CalibreReader } from './calibre.ts';
import {
  changed,
  checkpoint,
  invalid,
  personalSessionIdSchema,
  validateSelection,
  validPoint,
  type ReaderSyncStore,
  type ReaderSyncSelection,
  type Observation,
  type Pending,
  type Link,
} from './reader-sync-checkpoint.ts';

export { CALIBRE_ROW_LIMIT_BYTES, validateCalibreBinding, type CalibreBinding } from './calibre.ts';
export {
  inspectReaderSync,
  revokeReaderSync,
  type ReaderSyncStore,
  type ReaderSyncSelection,
} from './reader-sync-checkpoint.ts';

const readSession = 'progress_session.read';
const recordPosition = 'progress_session.record';
const privateRead = { access: 'private', operations: [readSession] } as const;
const update = { access: 'draft', operations: [readSession, recordPosition] } as const;

export type ReaderSyncHost = {
  selection: ReaderSyncSelection;
  store: ReaderSyncStore;
  access: 'read' | 'draft';
  signal?: AbortSignal;
  observe?: AgentHost['observe'];
} & (
  | { token: NonNullable<AgentOptions['token']>; fetch?: typeof fetch; personalSession?: never }
  | { personalSession: PersonalAgentSession; token?: never; fetch?: never }
) & (
  | { audiobookshelfToken: string; audiobookshelfFetch?: typeof fetch; readCalibre?: never }
  | { readCalibre: CalibreReader; audiobookshelfToken?: never; audiobookshelfFetch?: never }
);

type Reading = {
  subjectId: string;
  versionSubjectId: string | null;
  point: Observation;
  change: ReaderPositionReview['change'];
};
function reason(link: Link, { point, change }: Reading) {
  const previous = link.cursor;
  if (point.revision !== previous.revision || point.saved !== previous.saved) return 'session_changed';
  const sameSource = point.source === previous.source;
  const sameSnapshot = sameSource && point.updatedAt === previous.updatedAt;
  if (!sameSnapshot && point.updatedAt <= link.sourceThrough) return 'older_or_replaced_source';
  if (link.reviewRequired) return 'review_required';
  // A bookmark or another unit can update the item without moving the selected position.
  if (sameSource) return 'unchanged';
  if (change === 'behind' || Number(point.source) < Number(previous.source)) return 'backwards';
  if (change === 'same') return 'already_matched';
  return link.policy === 'forward' ? 'ready' : 'manual';
}

function decision(link: Link, reading: Reading) {
  const { point } = reading;
  const pending = link.pending;
  if (pending) {
    if (point.revision > pending.proposal.revision) return 'newer_revision';
    if (pending.effect === 'applied') return 'read_again';
    if (point.revision !== pending.proposal.revision || point.saved !== pending.proposal.saved) return 'read_again';
    if (point.source !== pending.proposal.source || point.updatedAt !== pending.proposal.updatedAt)
      return 'source_changed';
    return pending.attempts >= 5 ? 'retry_review' : 'retry';
  }
  return reason(link, reading);
}

function advance(link: Link, point: Observation): Link {
  // An explicitly accepted old position cannot lower the observed source watermark.
  return {
    ...link,
    cursor: point,
    sourceThrough: Math.max(link.sourceThrough, point.updatedAt),
    pending: null,
    reviewRequired: false,
  };
}

function pendingStatus(value: Pending | null) {
  if (!value) return null;
  return { proposal: value.proposal, attempts: value.attempts, effect: value.effect, retryAt: value.retryAt };
}
function describe(link: Link, reading: Reading) {
  return {
    editionId: link.selection.editionId,
    sessionId: link.selection.sessionId,
    unit: link.selection.unit,
    policy: link.policy,
    previous: link.cursor,
    sourceThrough: link.sourceThrough,
    ...reading.point,
    change: reading.change,
    reason: decision(link, reading),
    pending: pendingStatus(link.pending),
  };
}
export type ReaderSyncPreview = ReturnType<typeof describe>;
type Approval<T, U extends string> = (preview: T) => U | Promise<U>;

/** A trusted host owns this instance and its single private checkpoint. Only agent crosses into stdio. */
export function createReaderSyncHost(options: ReaderSyncHost) {
  const target = structuredClone(options.selection);
  validateSelection(target);
  const {
    store,
    access,
    token,
    personalSession: paired,
    observe,
    audiobookshelfToken,
    audiobookshelfFetch,
    signal = new AbortController().signal,
    fetch: transport = globalThis.fetch,
  } = options;
  const otherAuthority = [
    'host',
    'origin',
    'accountId',
    'publishingAs',
    'allowDiscard',
    'allowLibraryExport',
    'ruleSelection',
    'openingSelection',
    'communitySelection',
    'continuity',
  ];
  if (
    (access !== 'read' && access !== 'draft') ||
    otherAuthority.some((key) => key in options) ||
    (paired
      ? token !== undefined ||
        options.fetch !== undefined ||
        (!('kind' in target.source) && paired.fetch === (audiobookshelfFetch ?? transport)) ||
        paired.clientId !== PERSONAL_AGENT_CLIENT_ID ||
        !Value.Check(personalSessionIdSchema, paired.sessionId) ||
        ('lifetime' in paired && paired.lifetime === 'once')
      : !token)
  )
    invalid('Choose one reusable personal connection or matching account token, and read or draft access.');
  const personalSessionId = paired?.sessionId;
  const signer = paired?.fetch;
  let version = -1;
  let context: AgentContext;
  let needsRecord = false;

  function sameConnection() {
    if (
      !paired ||
      signal.aborted ||
      paired.origin !== target.origin ||
      paired.accountId !== target.accountId ||
      paired.clientId !== PERSONAL_AGENT_CLIENT_ID ||
      paired.sessionId !== personalSessionId ||
      paired.fetch !== signer ||
      !paired.allows(readSession) ||
      (needsRecord && !paired.allows(recordPosition))
    )
      return false;
    if (version >= 0) return store.load().version === version;
    // Discovery and dispatch must also stop on a replaced or revoked link.
    checkpoint(store, target, personalSessionId);
    return true;
  }
  function guard(expected = version, write = needsRecord) {
    if (signal.aborted)
      invalid('Stopped. Check status before continuing an interrupted command.', 'cancelled', 'read_state');
    if (expected < 0 || store.load().version !== expected) changed();
    if (paired && (!context.canAccess('private') || (write && !context.allows(recordPosition))))
      invalid('Check the original personal connection and progress permissions.', 'access_changed', 'reconcile');
  }
  function guarded(send: typeof fetch) {
    return (async (input, init) => {
      guard();
      return send(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, signal]) : signal });
    }) as typeof fetch;
  }

  function bindSource(source: ReaderSyncSelection['source']) {
    const { readCalibre } = options;
    if ('kind' in source) {
      if (typeof readCalibre !== 'function' || audiobookshelfToken !== undefined || audiobookshelfFetch !== undefined)
        invalid('Configure only a local calibre reader for this source.');
      return () => readCalibrePosition(source, readCalibre, signal);
    }
    if (typeof audiobookshelfToken !== 'string' || !audiobookshelfToken || readCalibre !== undefined)
      invalid('Configure only an Audiobookshelf credential for this source.');
    const provider = guarded(audiobookshelfFetch ?? transport);
    return () => readAudiobookshelf(source, audiobookshelfToken, signal, provider);
  }
  const readSource = bindSource(target.source);

  // Keep the source credential out of Kernel requests. The dispatcher checks the account binding.
  async function credential() {
    const value = typeof token === 'function' ? await token() : token;
    if (!value || value === audiobookshelfToken) invalid('Check the account selected for the Kernel credential.');
    return value;
  }

  function save(link: Link) {
    guard();
    if (!store.save(version, link)) changed();
    version++;
  }
  function draft() {
    if (access !== 'draft') invalid('This host has read access only.');
  }
  async function run<T>(operation: (link: Link | null) => Promise<T>, write = false) {
    if (version !== -1) invalid('One reader operation is already in progress.', 'busy', 'read_state');
    const state = checkpoint(store, target, personalSessionId);
    version = state.version;
    needsRecord = write;
    try {
      guard();
      const response = await operation(state.link);
      // The dispatcher can refresh credentials after this operation gives up its slot.
      const completed = version;
      return new AgentDelivery(() => {
        guard(completed, write);
        return response;
      });
    } finally {
      version = -1;
      needsRecord = false;
    }
  }
  function linked<T>(operation: (link: Link) => Promise<T>, write = false) {
    return run(
      (link) => (link ? operation(link) : invalid('Approve this device and session in the trusted host first.')),
      write,
    );
  }
  const endpoint = () => context.kernel().progressSessions({ sessionId: target.sessionId });
  async function read(link: Link | null): Promise<Reading> {
    const response = await endpoint().get({ query: { view: 'FULL', presentation: 'FULL' }, fetch: { signal } });
    const { progressSession: session } = result(response);
    if (
      !session ||
      session.id !== target.sessionId ||
      !Value.Check(id, session.subjectId) ||
      (session.measures && (!Array.isArray(session.measures) || session.measures.length > MAX_PROGRESS_MEASURES)) ||
      readerEditionId(session) !== target.editionId ||
      !readerPositionUnits(session).includes(target.unit) ||
      !Number.isSafeInteger(session.revision) ||
      session.revision < 1 ||
      (link &&
        (session.subjectId !== link.subjectId ||
          session.versionSubjectId !== link.versionSubjectId ||
          session.revision < link.cursor.revision))
    )
      invalid('Read the original, current session before continuing.');
    guard();
    const { position, updatedAt } = await readSource();
    guard();
    const review = reviewReaderPosition(position, session, {
      sessionId: target.sessionId,
      editionId: target.editionId,
      unit: target.unit,
      revision: session.revision,
    });
    if (!review)
      invalid(
        'Check this edition, active session, supported measure and duration.',
        'reader_unavailable',
        'review_state',
      );
    const point = { updatedAt, source: review.amount, saved: review.saved, revision: review.revision };
    if (!validPoint(point, target.unit)) invalid('Check the precision of the selected measure.');
    return { subjectId: session.subjectId, versionSubjectId: session.versionSubjectId, change: review.change, point };
  }

  // Host-only enrollment. The caller has separately consented to previewing the selected source and session.
  function enroll(approve: Approval<Reading, 'forward' | 'review' | 'cancel'>) {
    draft();
    return run(async (link) => {
      if (link) invalid('This checkpoint already belongs to a link.');
      const reading = await read(null);
      const policy = await approve(structuredClone(reading));
      if (paired && policy === 'forward') invalid('A personal connection needs owner review of each new value.');
      if (policy !== 'forward' && policy !== 'review') return { state: 'cancelled' } as const;
      const reviewRequired = reading.change !== 'same';
      save({
        selection: target,
        ...(personalSessionId && { personalSessionId }),
        subjectId: reading.subjectId,
        versionSubjectId: reading.versionSubjectId,
        policy,
        cursor: reading.point,
        sourceThrough: reading.point.updatedAt,
        pending: null,
        reviewRequired,
      });
      return { state: 'linked', policy, reviewRequired } as const;
    });
  }

  async function send(link: Link, point: Observation) {
    draft();
    const prior = link.pending;
    const now = Date.now();
    if (prior && (prior.effect === 'applied' || prior.retryAt > now))
      return { state: 'wait', pending: pendingStatus(prior) } as const;
    const attempts = (prior?.attempts ?? 0) + 1;
    const pending: Pending = {
      key: prior?.key ?? crypto.randomUUID(),
      proposal: point,
      attempts,
      effect: 'unknown',
      retryAt: now + Math.min(30000, 2 ** Math.min(attempts, 5) * 1000),
    };
    // The next process has the exact key, account, unit, value and revision even after abrupt exit.
    save({ ...link, pending });
    const body = { revision: point.revision, measureId: target.unit, amount: point.source };
    const response = await endpoint()
      .$record.post(body, { ...command(pending.key), fetch: { signal } })
      .catch(() => null);
    const session = response?.data?.progressSession;
    const saved = (session?.measures ?? (session ? [session] : [])).find((row) => row.unit === target.unit);
    if (
      response?.status === 200 &&
      session &&
      session.id === target.sessionId &&
      session.subjectId === link.subjectId &&
      session.versionSubjectId === link.versionSubjectId &&
      session.revision === point.revision + 1 &&
      saved?.amount === point.source
    ) {
      save(advance(link, { ...point, revision: session.revision, saved: point.source }));
      return { state: 'recorded', unit: target.unit, amount: point.source, revision: session.revision } as const;
    }
    const failure = decodeKernelFailure(response);
    const problem = failure.kind === 'problem' ? failure.problem : undefined;
    // A refusal on a replay cannot clear an earlier unknown outcome.
    const effect =
      problem?.effect_status === 'applied'
        ? 'applied'
        : problem?.effect_status === 'not_applied' && prior?.effect !== 'unknown'
          ? 'not_applied'
          : 'unknown';
    if (effect === 'not_applied' && !problem?.retryable) {
      save({ ...link, pending: null, reviewRequired: true });
      return { state: 'review', reason: problem?.code, effect } as const;
    }
    const retryAt = Math.max(pending.retryAt, parseRetryAfterDeadline(failure.retryAfter, Date.now()) ?? 0);
    const retained = { ...pending, effect, retryAt } satisfies Pending;
    save({ ...link, pending: retained });
    return { state: 'pending', reason: problem?.code ?? failure.kind, pending: pendingStatus(retained) } as const;
  }

  function status() {
    return run(async (link) =>
      link
        ? ({
            state: 'linked',
            policy: link.policy,
            unit: target.unit,
            reviewRequired: link.reviewRequired,
            pending: link.pending && {
              attempts: link.pending.attempts,
              effect: link.pending.effect,
              retryAt: link.pending.retryAt,
            },
          } as const)
        : ({ state: 'unlinked' } as const),
    );
  }
  function preview() {
    return linked(async (link) => describe(link, await read(link)));
  }
  function cycle(retry: boolean) {
    draft();
    return linked(async (link) => {
      if (retry && !link.pending) return { state: 'nothing_to_retry' } as const;
      if (link.pending?.effect === 'not_applied' && link.pending.retryAt > Date.now())
        return { state: 'wait', retryAt: link.pending.retryAt } as const;
      const reading = await read(link);
      const { point } = reading;
      const view = describe(link, reading);
      if (link.pending) {
        // A later native revision prevents this command from producing another effect. It does not prove who wrote it.
        if (view.reason === 'newer_revision') {
          const original = link.pending.proposal;
          if (point.saved === original.source && point.revision === original.revision + 1) {
            save(advance(link, { ...original, saved: point.saved, revision: point.revision }));
            return { state: 'observed', revision: point.revision, amount: point.saved } as const;
          }
          save({ ...link, pending: null, reviewRequired: true });
          return { state: 'review', reason: 'session_changed' } as const;
        }
        if (retry && view.reason === 'retry') return send(link, link.pending.proposal);
        return { state: 'pending', preview: view } as const;
      }
      if (view.reason === 'ready') return send(link, point);
      if (view.reason === 'unchanged' || view.reason === 'already_matched') {
        if (point.updatedAt !== link.cursor.updatedAt) save(advance(link, point));
        return { state: 'unchanged', updatedAt: point.updatedAt } as const;
      }
      if (!link.reviewRequired && view.reason !== 'manual') save({ ...link, reviewRequired: true });
      return { state: 'review', preview: view } as const;
    }, true);
  }

  /** The owner can keep a local change, approve this exact position or deliberately retry an old command. */
  function review(approve: Approval<ReaderSyncPreview, 'apply' | 'keep' | 'retry' | 'cancel'>) {
    draft();
    return linked(async (link) => {
      const reading = await read(link);
      const view = describe(link, reading);
      if (link.pending && (view.reason === 'newer_revision' || view.reason === 'read_again'))
        return { state: 'pending', preview: view } as const;
      const choice = await approve(structuredClone(view));
      if (choice === 'cancel') return { state: 'cancelled' } as const;
      if (link.pending && choice !== 'retry' && !(link.pending.effect === 'not_applied' && choice === 'keep'))
        invalid('Resolve the existing command before deciding on another position.');
      if (!link.pending && choice !== 'keep' && choice !== 'apply') invalid('Choose a current proposal.');
      const fresh = await read(link);
      if (JSON.stringify(reading) !== JSON.stringify(fresh))
        return { state: 'review', preview: describe(link, fresh) } as const;
      if (link.pending && choice === 'retry') return send(link, link.pending.proposal);
      if (choice === 'keep' || fresh.change === 'same') {
        save(advance(link, fresh.point));
        return { state: 'kept', revision: fresh.point.revision } as const;
      }
      return send(link, fresh.point);
    }, true);
  }
  const step = () => cycle(false);
  const retry = () => cycle(true);
  const agent = dispatcher(
    {
      origin: target.origin,
      accountId: target.accountId,
      access,
      ...(paired ? { personalSession: paired } : { token: credential, fetch: guarded(transport) }),
      host: {
        ...(observe && { observe }),
        ...(paired && {
          isCurrent: sameConnection,
          authorize({ tool }: AgentDecision) {
            // A paired step can request a comparison. Only review() creates a command.
            // A replay must already belong to this reviewed link.
            const { link } = checkpoint(store, target, personalSessionId);
            if (tool === 'reader_sync_status') return true;
            if (tool === 'reader_sync_retry') return !!link?.pending;
            return !!link && (tool === 'reader_sync_preview' || tool === 'reader_sync_step');
          },
        }),
      },
    },
    (ctx) => {
      context = ctx;
      const none = t.Object({}, closed);
      return [
        tool(
          'reader_sync_status',
          'Inspect the link policy, review requirement and outstanding command status. No source or Kernel request.',
          none,
          status,
          privateRead,
        ),
        tool(
          'reader_sync_preview',
          'Compare the selected reader position with the current edition and measure. No write.',
          none,
          preview,
          privateRead,
        ),
        tool(
          'reader_sync_step',
          paired
            ? 'Compare the selected positions and reconcile prior work. New values need owner review in the terminal.'
            : 'Process one update on the selected link. Only an approved forward change can record. Stop on review or pending.',
          none,
          step,
          update,
          'replace',
        ),
        tool(
          'reader_sync_retry',
          'Reconcile an outstanding update. Replay only the original unchanged command after retryAt. Stop on review.',
          none,
          retry,
          update,
          'replace',
        ),
      ];
    },
  );
  function direct<Args extends unknown[], T>(operation: (...args: Args) => Promise<AgentDelivery<T>>) {
    return (...args: Args) => operation(...args).then((pending) => pending.release());
  }
  return {
    agent,
    enroll: direct(enroll),
    status: direct(status),
    preview: direct(preview),
    step: direct(step),
    retry: direct(retry),
    review: direct(review),
  };
}
