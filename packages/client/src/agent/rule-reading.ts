import { Value } from 'typebox/value';
import { changeReadNext, readNextMembership, ReadNextError } from '../read-next.ts';
import { lostCompletionVisit, readLibraryCompletions } from './library-completions.ts';
import { readChoiceWindow } from './reading.ts';
import {
  advance,
  fingerprint,
  keep,
  restart,
  type PersonalRule,
  type Position,
  type RuleSelection,
} from './rule-contract.ts';
import { AgentError, result, type AgentContext } from './runtime.ts';

type Queue = Extract<PersonalRule, { kind: 'read_next' }>;
type QueuePosition = Extract<Position, { kind: 'read_next' }>;
type Match = Awaited<ReturnType<typeof readChoiceWindow>>['matches'][number];

async function inspect(context: AgentContext, subjectId: string) {
  try {
    return await readNextMembership(context.kernel(), { accountId: context.account() }, subjectId);
  } catch (error) {
    if (!(error instanceof ReadNextError)) throw error;
    throw new AgentError('Could not check the exact book in this account’s Read next. Keep the current step.', {
      code: 'queue_unavailable',
      next: error.status === 401 || error.status === 403 ? 'check_access' : 'retry_selection',
      status: error.status,
    });
  }
}

function arrivalState(position: QueuePosition | undefined, page: Awaited<ReturnType<typeof readLibraryCompletions>>) {
  if (!position) return 'baseline';
  if (page.unavailable) return 'unavailable';
  if (page.completions.length) return 'activity';
  // A finish can be reopened before this read. Only a stable visit boundary supports an idle result.
  return 'arrivals' in position && position.arrivals === page.checkpoint ? 'unchanged' : 'empty';
}

// One completion can have many memberships and ties. Freeze its range before exposing
// any proposal, including on a terminal page. A later finish cannot stand in for this one.
async function arrival(context: AgentContext, position?: QueuePosition) {
  if (position && !('replay' in position) && !('arrivals' in position)) restart();
  const observed = await readLibraryCompletions(context.kernel(), position, 1);
  const { completions, replay, ...page } = observed;
  const row = completions[0] ?? null;
  const source = await fingerprint({ replay, row, ...page });
  if (position && 'replay' in position && (position.replay !== replay || position.source !== source))
    lostCompletionVisit();
  return { ...page, row, replay, source, state: arrivalState(position, observed) };
}

async function candidates(context: AgentContext, rule: Queue, position?: QueuePosition) {
  const observed = rule.mode === 'new' ? await arrival(context, position) : undefined;
  const before = position && 'step' in position ? position.step : undefined;
  const { matches, next, ...page } = await readChoiceWindow(
    context,
    {
      source: { kind: 'continuations' },
      language: rule.language,
      plan: rule.plan,
      ...(before && { cursor: before.cursor }),
    },
    true,
    observed?.row,
  ).catch((error: unknown) => {
    if (observed && error instanceof AgentError && error.toJSON().code === 'invalid_selection')
      lostCompletionVisit();
    throw error;
  });
  const step = await advance(before, next);
  let current = position;
  let after: QueuePosition | undefined;
  if (observed) {
    const { replay, source } = observed;
    const pinned = { kind: rule.kind, replay, source };
    current = { ...pinned, ...(before && { step: before }) };
    after = step
      ? { ...pinned, step }
      : { kind: rule.kind, arrivals: observed.checkpoint, pending: !observed.end };
    page.unavailable += observed.unavailable;
  } else if (step) after = { kind: rule.kind, step };
  const request: RuleSelection['request'] = {
    rule,
    ...(current && { checkpoint: await keep(context, rule, current) }),
  };
  const row = observed?.row;
  // Several statements can put the same exact book at this position.
  return {
    ...page,
    request,
    matches: [...new Map(matches.map((item) => [item.book.subjectId, item])).values()],
    ...(row && { completion: { kind: row.kind, position: row.position } }),
    state: observed?.state ?? ('scan' as const),
    end: !step && (observed?.end ?? true),
    checkpoint: after ? await keep(context, rule, after) : null,
  };
}

async function effectFor(
  { request, completion }: Awaited<ReturnType<typeof candidates>>,
  match: Match,
  queue: Pick<RuleSelection['effect'], 'collectionId' | 'revision'>,
): Promise<RuleSelection['effect']> {
  const { subjectId, reference } = match.book;
  if (!reference?.installment || match.book.started !== false || match.book.read !== false) restart();
  return {
    action: 'append',
    subjectId,
    completedSubjectId: reference.subjectId,
    ...(completion && { completion }),
    ...reference.installment,
    collectionId: queue.collectionId,
    revision: queue.revision,
    evidence: await fingerprint({ request, match }),
  };
}

export async function checkQueue(context: AgentContext, rule: Queue, position?: Position) {
  if (position && position.kind !== 'read_next') restart();
  const page = await candidates(context, rule, position);
  const effects: RuleSelection['effect'][] = [];
  const alreadyQueued: string[] = [];
  for (const match of page.matches) {
    const current = await inspect(context, match.book.subjectId);
    if (current.present) alreadyQueued.push(current.subjectId);
    else effects.push(await effectFor(page, match, current));
  }
  return {
    kind: rule.kind,
    ...page,
    alreadyQueued,
    effects,
  };
}

export async function checkShelf(
  context: AgentContext,
  rule: Extract<PersonalRule, { kind: 'curate' }>,
  position?: Position,
) {
  if (position && position.kind !== 'curate') restart();
  const { collectionId, source, language, plan } = rule;
  const { collection } = result(
    await context
      .kernel()
      .collections({ collectionId })
      .get({ query: { ownerManagement: true } }),
  );
  if (
    collection.id !== collectionId ||
    collection.curatorAccountId !== context.account() ||
    collection.membershipKind !== 'curated' ||
    collection.visibility !== 'private' ||
    'builtinKind' in collection ||
    collection.readNext ||
    !Number.isSafeInteger(collection.revision) ||
    collection.revision < 1 ||
    (position && position.revision !== collection.revision)
  )
    throw new AgentError('Check your private curated destination and its revision before restarting.', {
      code: 'destination_changed',
      next: 'restart_selection',
    });
  const { revision, title } = collection;
  const { next, ...page } = await readChoiceWindow(
    context,
    { source, language, plan, includeLibrary: true, ...(position && { cursor: position.step.cursor }) },
    true,
  );
  const targets = [...new Set(page.matches.map((row) => row.book.subjectId))].map((subjectId) => ({ subjectId }));
  const step = await advance(position?.step, next);
  return {
    kind: rule.kind,
    ...page,
    destination: { collectionId, title, revision, visibility: collection.visibility },
    // An explicit native preview still needs the host's own key and separate manifest review.
    proposal: targets.length
      ? {
          action: 'add_to_collection' as const,
          collectionId,
          selection: { kind: 'explicit' as const, targets },
        }
      : null,
    end: !step,
    checkpoint: step ? await keep(context, rule, { kind: rule.kind, revision, step }) : null,
  };
}

function remaining(selection: RuleSelection) {
  const ms = selection.expiresAt - Date.now();
  if (ms <= 0)
    throw new AgentError('The host selection expired. Check Read next and review any remaining change.', {
      code: 'rule_expired',
      next: 'review_state',
    });
  return Math.min(ms, 2_147_483_647);
}

function stale(): never {
  throw new AgentError('The queue or supporting evidence changed. Review a new preview before any new write.', {
    code: 'rule_stale',
    next: 'review_state',
  });
}

/** Reconcile a lost reply first. Never substitute a new revision, selection or idempotency key. */
export async function applyQueue(context: AgentContext, selection: RuleSelection) {
  remaining(selection);
  const { request, effect, key } = selection;
  const { subjectId, revision, collectionId } = effect;
  const current = await inspect(context, subjectId);
  if (current.present) return { state: 'already_present' as const, current };
  // Creation and append have separate receipts. Only a replay of this creation key can use revision 1.
  const interruptedCreation = revision === 0 && current.revision === 1;
  if (!interruptedCreation && (current.revision !== revision || current.collectionId !== collectionId)) stale();
  const page = await candidates(context, request.rule, request.checkpoint?.position);
  const match = page.matches.find((item) => item.book.subjectId === subjectId);
  if (!match || !Value.Equal(effect, await effectFor(page, match, effect))) stale();
  const viewer = { accountId: context.account(), signal: AbortSignal.timeout(remaining(selection)) };
  let receipt: Awaited<ReturnType<typeof changeReadNext>>;
  try {
    receipt = await changeReadNext(context.kernel(), viewer, {
      action: 'add',
      subjectId,
      revision,
      idempotencyKey: key,
    });
  } catch (error) {
    // Even a refused append can follow successful creation or an earlier lost reply.
    throw new AgentError('Check Read next. Keep this exact host selection and key for reconciliation.', {
      code: 'rule_write_unconfirmed',
      next: 'reconcile',
      effect_status: 'unknown',
      ...(error instanceof ReadNextError && { status: error.status }),
    });
  }
  try {
    const verified = await inspect(context, subjectId);
    if (verified.collectionId === receipt.collectionId && verified.revision >= receipt.revision)
      return {
        state: verified.present ? ('confirmed' as const) : ('removed_since' as const),
        receipt,
        current: verified,
      };
  } catch {
    // A confirmed command survives a subsequent read failure.
  }
  return { state: 'applied_unverified' as const, subjectId, receipt, next: 'read_state' };
}
