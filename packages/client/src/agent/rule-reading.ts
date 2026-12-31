import { Value } from 'typebox/value';
import { changeReadNext, readNextMembership, ReadNextError } from '../read-next.ts';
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

async function candidates(context: AgentContext, rule: Queue, cursor?: string) {
  const { matches, ...page } = await readChoiceWindow(
    context,
    { source: { kind: 'continuations' }, language: rule.language, plan: rule.plan, ...(cursor && { cursor }) },
    true,
  );
  // Several statements can put the same exact book at this position.
  return { ...page, matches: [...new Map(matches.map((row) => [row.book.subjectId, row])).values()] };
}

async function effectFor(
  rule: Queue,
  match: Match,
  queue: Pick<RuleSelection['effect'], 'collectionId' | 'revision'>,
): Promise<RuleSelection['effect']> {
  const { subjectId, reference } = match.book;
  if (!reference?.installment || match.book.started !== false || match.book.read !== false) restart();
  return {
    action: 'append',
    subjectId,
    completedSubjectId: reference.subjectId,
    ...reference.installment,
    collectionId: queue.collectionId,
    revision: queue.revision,
    evidence: await fingerprint({ rule, match }),
  };
}

export async function checkQueue(context: AgentContext, rule: Queue, position?: Position) {
  if (position && position.kind !== 'read_next') restart();
  const { next, matches, ...facts } = await candidates(context, rule, position?.step.cursor);
  const step = await advance(position?.step, next);
  const effects: RuleSelection['effect'][] = [];
  const alreadyQueued: string[] = [];
  for (const match of matches) {
    const current = await inspect(context, match.book.subjectId);
    if (current.present) alreadyQueued.push(current.subjectId);
    else effects.push(await effectFor(rule, match, current));
  }
  const request: RuleSelection['request'] = {
    rule,
    ...(position && { checkpoint: await keep(context, rule, position) }),
  };
  return {
    kind: rule.kind,
    request,
    matches,
    ...facts,
    alreadyQueued,
    effects,
    end: !step,
    checkpoint: step ? await keep(context, rule, { kind: rule.kind, step }) : null,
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
  const page = await candidates(context, request.rule, request.checkpoint?.position.step.cursor);
  const match = page.matches.find((item) => item.book.subjectId === subjectId);
  if (!match || !Value.Equal(effect, await effectFor(request.rule, match, effect))) stale();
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
