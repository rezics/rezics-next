import { declareReportHistory } from './erasure-history.ts';
import { isRealmRuleBlockId, realmRuleSections } from '@rezics/document/realm-rules';
import { jsonParameter } from '../database/json.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import type { ReportTriage } from './report-triage-schemas.ts';
import { manuscriptReviewerCurrent } from './manuscript-protection.ts';
import { prepareManuscriptReport, type ReportManuscriptSelection } from './manuscript-protection-reports.ts';
import {
  canReadInteractivePilot,
  concealedPilotTargets,
  prepareThreadReadDecisions,
  type ThreadReadDecisions,
} from './interactive-audience.ts';
import { communityReportReadCheck, communityReportTargetFacts } from '../community/report-targets.ts';
import { ProblemError } from '../http/problem-error.ts';
import { createHmac } from 'node:crypto';
import type { Pool } from 'pg';
import { withReportReadConnection } from './report-read-connection.ts';
import {
  deadlineClient,
  within,
  createResourceAnonymousEligibility,
  commandAccessContext,
  resourceAuthorization,
  readAccount,
  readPublicAccountReportSource,
  accessCheck,
} from './access-port.ts';
import {
  authoritativeTimeValue,
  CommandUnavailableError,
  normalizeCommandKey,
  principalCommandIdentity,
  runCommand,
  type CommandAttempt,
  type CommandAuthorization,
  type CommandOutcome,
  type CommandPrincipal,
  type PrincipalCommandOptions,
  type PrincipalCommandReceipt,
} from '../command/command.ts';
import { anonymousCommandTarget, anonymousRequestDigest, requestDigest } from '../command/request.ts';
import { readPartition } from '../partition/partition.ts';
import type { Access, AccessClient, AccessCheck, Actor } from '../request/access.ts';
import { anchorRoute, derivedId, partitionOf, routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import { globalContextAnchor } from '../semantic/context.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { readSubjectReference } from '../semantic/references.ts';
import { SubjectRedirectError } from '../semantic/merges.ts';
import subjectFacts from './read-report-subject.sql';
import cataloguePage from './catalogue-report-page.sql';
import catalogueKindPage from './report-catalogue-kind-page.sql';
import insert from './insert-report.sql';
import relatedCasesPage from './page-related-report-cases.sql';
import page from './page-target-reports.sql';
import boardPage from './board-report-page.sql';
import { reportBoardPlacement } from './board-report-candidates.ts';
import read from './read-report.sql';
import readRelatedCase from './read-related-report-case.sql';
import reporterHistoryCases from './reporter-history-cases.sql';
import readReportBoard from './read-report-board.sql';
import readReportPost from './read-report-post.sql';
import readReportPostThread from './read-report-post-thread.sql';
import readReportRevision from './read-report-revision.sql';
import readInspectionRevision from './report-inspection-revision.sql';
import readReportThread from './read-report-thread.sql';
import readReportRule from './read-report-rule.sql';
import { preparePublishedRulesForReport, readBoard, readPost, readThread } from './reads.ts';
import type { TurnstileVerifier } from './turnstile.ts';
import type { Anchored, BoardId, Page, PostId, ReportId, RequestContext, RevisionId, ThreadId } from './model.ts';

export type ReportTarget =
  | Readonly<{ kind: 'board'; id: BoardId }>
  | Readonly<{ kind: 'thread'; id: ThreadId }>
  | Readonly<{ kind: 'post'; id: PostId }>
  | Readonly<{ kind: 'subject'; id: string }>
  | Readonly<{ kind: 'account'; id: string }>
  | Readonly<{ kind: 'manuscript'; id: string }>
  | Readonly<{ kind: 'realm'; id: string }>;
type ReportScope = ReportTarget | Readonly<{ kind: 'catalogue'; id: string }>;
export const CATALOGUE_REPORT_PAGE_LIMIT = 50;
export const RELATED_REPORT_CASE_LIMIT = 10;
// Four independently current inspections per candidate, each with Global and Subject snapshots, plus report fill.
export const SUBJECT_REPORT_INSPECTIONS_PER_CANDIDATE = 4;
export const CATALOGUE_REPORT_SNAPSHOT_CEILING =
  3 + CATALOGUE_REPORT_PAGE_LIMIT * (2 * SUBJECT_REPORT_INSPECTIONS_PER_CANDIDATE + 1);
export type ReportSelection = Readonly<{
  status?: 'all' | 'pending' | 'resolved';
  targetKind?: 'all' | ReportTarget['kind'];
  order?: 'newest' | 'oldest';
  triage?: 'urgent' | 'mine' | 'unassigned';
}>;
export type ReportRuleRef = Readonly<{ postId: PostId; revisionId: RevisionId; blockId: string }>;
export type ReportInput = Readonly<{
  target: ReportTarget;
  revisionId?: RevisionId;
  profileVersion?: string;
  manuscript?: ReportManuscriptSelection;
  ruleRef?: ReportRuleRef;
  reason: string;
  evidence?: string;
}>;
export type ReportOutcome = 'actioned' | 'dismissed' | 'withdrawn';
export type ReportView = Readonly<{
  id: ReportId;
  partition: number;
  target: ReportTarget;
  revisionId: RevisionId | null;
  ruleRef?: ReportRuleRef;
  reason: string;
  evidence: string | null;
  createdAt: string;
  outcome: ReportOutcome | null;
  resolvedAt: string | null;
  transactionId: string;
  triage?: ReportTriage;
  reporterId: string | null;
}>;
export type RelatedReportCase = Pick<ReportView, 'id' | 'outcome' | 'createdAt' | 'resolvedAt'>;
/** The reporter's submitted record, without moderator-only storage metadata. */
export type ReporterReportView = Pick<
  ReportView,
  'id' | 'target' | 'revisionId' | 'ruleRef' | 'reason' | 'evidence' | 'reporterId' | 'createdAt' | 'outcome' | 'resolvedAt'
> &
  Readonly<{ targetAvailability: 'available' | 'unavailable'; currentAccountHandle?: string }>;
export type ReportReadView = ReportView | ReporterReportView;
export type ReportDependencies = Readonly<{
  pool: Pool;
  access: Access;
  routeKey: Uint8Array;
  clock: () => Date;
  deadlineNow?: () => number;
  anonymousVerifier?: TurnstileVerifier;
}>;
/** Ephemeral admission credential. Implementations must verify it once and never persist it. */
export type ReportRequestContext = RequestContext & Readonly<{ botToken?: string }>;
const operation = 'content.report.create';
const createAction = 'report:create';
const inspectAction = 'moderation:read_reports';
const reasons = new Set(['realm_rule', 'off_topic', 'inappropriate', 'spam', 'illegal', 'other']);
export type ReportReadContext = Readonly<{ actor: Actor; deadline: number }>;
type ReadContext = ReportReadContext;
type ReportRow = {
  triage_revision?: number | null;
  assignee_id?: string | null;
  offered_to?: string | null;
  urgent?: boolean | null;
  route: number;
  report_id: string;
  target_kind: ReportTarget['kind'];
  target_id: string;
  revision_id: string | null;
  rule_post_id: string | null;
  rule_revision_id: string | null;
  rule_block_id: string | null;
  reason: string | null;
  evidence: string | null;
  reporter_account_id: string | null;
  recorded_transaction_id: string;
  created_at: string;
  outcome: ReportOutcome | null;
  resolved_at: string | null;
};
type TargetFacts = {
  verify?: (client: AccessClient) => Promise<boolean>;
  fingerprint: string;
  interactivePilot?: true;
  threadId?: string;
  firstPostId?: string;
  placeId?: string;
};

export class ReportUnavailableError extends Error {
  constructor() {
    super('Report is unavailable');
    this.name = 'ReportUnavailableError';
  }
}

export class ReportProofRequiredError extends Error {
  constructor() {
    super('A valid Turnstile proof is required');
    this.name = 'ReportProofRequiredError';
  }
}

export class ReportProofUnavailableError extends Error {
  constructor() {
    super('Turnstile proof verification is unavailable');
    this.name = 'ReportProofUnavailableError';
  }
}

function route(id: string): number {
  const value = routeOf(id);
  if (value === null) throw new TypeError('Invalid routed identity');
  return value;
}

function validateTarget(target: ReportTarget): void {
  if (!target || !['board', 'thread', 'post', 'subject', 'realm', 'account', 'manuscript'].includes(target.kind))
    throw new TypeError('Invalid report target');
  route(target.id);
}

/** Cursor signing has a separate domain from stable report-home derivation. */
export function reportTokens(dependencies: ReportDependencies): KeyRing {
  if (dependencies.routeKey.byteLength < 32) throw new RangeError('Report route key must contain at least 32 bytes');
  return {
    current: 1,
    keys: new Map([[1, createHmac('sha256', dependencies.routeKey).update('content.report.cursor.v1').digest()]]),
  };
}

async function snapshot<T>(
  dependencies: Pick<ReportDependencies, 'pool'>,
  id: string,
  deadline: number,
  work: (client: AccessClient) => Promise<T>,
): Promise<Anchored<T>> {
  return withReportReadConnection(dependencies.pool, deadline, async (client) => {
    const partitionNo = partitionOf(route(id));
    const partition = await readPartition(client, partitionNo);
    if (!partition) throw new CommandUnavailableError('deadline', partitionNo);
    if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo, partition.movedTo);
    const value = await work(client);
    return { value, anchor: { partition, epoch: partition.epoch, position: partition.position } };
  });
}

/** Security fences only, without loading revision bodies. All probes include the
 * exact route and ID. Missing ancestry, cycles and depth overflow fail closed. */
async function targetFacts(client: AccessClient, target: ReportTarget): Promise<TargetFacts | null> {
  if (target.kind === 'manuscript') return null; // Exact membership is required in prepareManuscriptReport.
  const home = route(target.id);
  if (target.kind === 'account') {
    const profile = await readPublicAccountReportSource(client, target.id);
    return profile ? { fingerprint: profile.version } : null;
  }
  if (target.kind === 'realm') return communityReportTargetFacts(client, target);
  if (target.kind === 'subject') {
    const subject = await subjectFacts.run(client, { route: home, subject_id: target.id });
    return subject ? { fingerprint: JSON.stringify(subject) } : null;
  }
  if (target.kind === 'board') {
    const board = await readReportBoard.run(client, { route: home, id: target.id });
    return board ? { fingerprint: JSON.stringify(board) } : null;
  }
  let threadId = target.id;
  if (target.kind === 'post') {
    const located = await readReportPostThread.run(client, { route: home, id: target.id });
    if (!located || route(located.thread_id) !== home) return null;
    threadId = located.thread_id;
  }
  const thread = await readReportThread.run(client, { route: home, id: threadId });
  if (!thread?.first_post_id) return null;
  const fences: unknown[] = [thread];
  let postId: string | null = target.kind === 'post' ? target.id : thread.first_post_id;
  const seen = new Set<string>();
  while (postId) {
    if (route(postId) !== home || seen.has(postId) || seen.size >= 33) return null;
    seen.add(postId);
    const post = await readReportPost.run(client, { route: home, id: postId, thread_id: threadId });
    if (!post) return null;
    fences.push(post);
    postId = post.reply_to_post_id;
  }
  return {
    fingerprint: JSON.stringify(fences),
    ...(thread.interactive_pilot ? { interactivePilot: true } : {}),
    threadId,
    firstPostId: thread.first_post_id,
    placeId: thread.publication_place_id,
  };
}

/** Use the actual disclosure driver; neither a publication flag nor authorship
 * substitutes for its container chain and shared Access decisions. */
async function discloseTarget(
  dependencies: ReportDependencies,
  target: ReportTarget,
  context: ReadContext,
): Promise<TargetFacts> {
  const initial = await snapshot(dependencies, target.id, context.deadline, (client) => targetFacts(client, target));
  const facts = initial.value;
  if (!facts) throw new ReportUnavailableError();
  if (target.kind === 'account') return facts;
  if (target.kind === 'realm') {
    if (!(await readableCommunityTarget(dependencies, target, context, facts.fingerprint)))
      throw new ReportUnavailableError();
    return facts;
  }
  if (target.kind === 'subject') {
    if (!(await readableSubject(dependencies, target.id, context))) throw new ReportUnavailableError();
    return facts;
  }
  const readers = {
    pool: dependencies.pool,
    access: dependencies.access,
    tokens: reportTokens(dependencies),
    clock: dependencies.clock,
  };
  const disclosed =
    target.kind === 'board'
      ? await readBoard(readers, target.id, context)
      : target.kind === 'thread'
        ? await readThread(readers, target.id, context)
        : await readPost(readers, facts.threadId!, target.id, context);
  if (!disclosed.value) throw new ReportUnavailableError();
  return facts;
}

async function exactRevision(
  client: AccessClient,
  target: ReportTarget,
  facts: TargetFacts,
  revisionId: string | null,
): Promise<boolean> {
  if (!revisionId) return true;
  if (!['thread', 'post'].includes(target.kind) || !facts.threadId || route(revisionId) !== route(target.id))
    return false;
  const revision = await readReportRevision.run(client, {
    route: route(revisionId),
    id: revisionId,
    thread_id: facts.threadId,
  });
  return !!revision && (target.kind === 'thread' || revision.post_id === target.id);
}

// Resolve the pin before following any caller-supplied Post pointer. Both the
// target placement and the active selection must survive to the receipt boundary.
async function prepareReportRule(
  dependencies: ReportDependencies,
  target: ReportTarget,
  facts: TargetFacts,
  rule: ReportRuleRef,
  context: ReadContext,
  attempt: CommandAttempt,
) {
  const realmId = facts.placeId;
  if (!realmId || realmId === GLOBAL_CONTEXT || routeOf(rule.postId) !== routeOf(rule.revisionId))
    throw new ReportUnavailableError();
  const pin = (client: AccessClient) =>
    nativeSourceQuery(client, readReportRule, {
      route: route(realmId),
      realm_id: realmId,
      post_id: rule.postId,
      revision_id: rule.revisionId,
    });
  const head = (await snapshot(dependencies, realmId, context.deadline, pin)).value?.head_revision_id;
  if (!head) throw new ReportUnavailableError();
  const readCurrent = await preparePublishedRulesForReport(dependencies, { ...rule, realmId }, context, attempt);
  if (!readCurrent) throw new ReportUnavailableError();
  return async (client: AccessClient) => {
    const partition = await readPartition(client, partitionOf(route(target.id)));
    if (!partition || partition.writeState === 'moved') return false;
    if ((await targetFacts(client, target))?.fingerprint !== facts.fingerprint) return false;
    if ((await pin(client))?.head_revision_id !== head) return false;
    const published = await readCurrent(client);
    return !!published && realmRuleSections(published.body).some((section) => section.blockId === rule.blockId);
  };
}

export async function createReport(
  dependencies: ReportDependencies,
  actor: Actor,
  input: ReportInput,
  context: ReportRequestContext,
): Promise<CommandOutcome<Readonly<{ reportId: ReportId }>>> {
  validateTarget(input.target);
  if ((input.target.kind === 'manuscript') !== (input.manuscript !== undefined)) throw new ReportUnavailableError();
  if (input.target.kind === 'account' && actor.kind !== 'account') throw new ReportUnavailableError();
  if (input.revisionId !== undefined) route(input.revisionId);
  const rule = input.ruleRef;
  if (
    (input.reason === 'realm_rule') !== (rule !== undefined) ||
    (rule !== undefined &&
      (!rule ||
        (input.target.kind !== 'thread' && input.target.kind !== 'post') ||
        routeOf(rule.postId) === null ||
        routeOf(rule.revisionId) === null ||
        !isRealmRuleBlockId(rule.blockId)))
  )
    throw new ProblemError('invalid_request');
  if (
    input.target.kind === 'account'
      ? typeof input.profileVersion !== 'string' ||
        !/^[a-f0-9]{64}$/.test(input.profileVersion) ||
        input.revisionId !== undefined
      : input.profileVersion !== undefined
  )
    throw new ReportUnavailableError();
  if (
    typeof input.reason !== 'string' ||
    !reasons.has(input.reason) ||
    (input.evidence !== undefined && typeof input.evidence !== 'string') ||
    Buffer.byteLength(input.reason) + Buffer.byteLength(input.evidence ?? '') > 2_097_152 ||
    Array.from(input.evidence ?? '').length > 4096 ||
    (['illegal', 'other'].includes(input.reason) && !input.evidence?.length)
  )
    throw new TypeError('Invalid report evidence');
  // Snapshot caller-owned values before any asynchronous admission work.
  const target: ReportTarget = Object.freeze({ kind: input.target.kind, id: input.target.id });
  const manuscript = input.manuscript;
  const semantic = {
    target,
    revisionId: input.revisionId ?? null,
    ...(rule && { ruleRef: { postId: rule.postId, revisionId: rule.revisionId, blockId: rule.blockId } }),
    ...(manuscript && {
      manuscript: {
        catalogueId: manuscript.catalogueId,
        sha256: manuscript.sha256,
        ...(manuscript.publicationId !== undefined && { publicationId: manuscript.publicationId }),
        ...(manuscript.occurrenceId !== undefined && { occurrenceId: manuscript.occurrenceId }),
        ...(manuscript.language !== undefined && { language: manuscript.language }),
      },
    }),
    ...(input.profileVersion === undefined ? {} : { profileVersion: input.profileVersion }),
    reason: input.reason,
    evidence: input.evidence ?? null,
  };
  const identity = principalCommandIdentity(actor);
  const principal: CommandPrincipal = identity.principal;
  const key = normalizeCommandKey(principal, context.idempotencyKey);
  const name = JSON.stringify([principal.kind, principal.id, operation, key]);
  const home =
    actor.kind === 'anonymous'
      ? anonymousCommandTarget(dependencies.routeKey, operation, context.idempotencyKey)
      : (() => {
          const reportRoute = anchorRoute(dependencies.routeKey, name);
          return { route: reportRoute, id: derivedId(principal.id, name, reportRoute) };
        })();
  // Provider proof is verified exactly once per invocation, before the command
  // boundary. A retry needs fresh proof; it never changes the semantic digest.
  let proof: Awaited<ReturnType<TurnstileVerifier['verify']>> | undefined;
  // With no verifier configured an anonymous report fails closed like an
  // ineligible target: no disclosure, no effect, and not a provider outage.
  if (actor.kind === 'anonymous' && !dependencies.anonymousVerifier) throw new ReportUnavailableError();
  if (context.botToken !== undefined && dependencies.anonymousVerifier) {
    try {
      proof = await dependencies.anonymousVerifier.verify(context.botToken, { deadline: context.deadline });
    } catch {
      throw new ReportProofUnavailableError();
    }
    if (!proof.ok && proof.reason === 'unavailable') throw new ReportProofUnavailableError();
  }
  let observed: TargetFacts | undefined;
  async function discloseReportSource(attempt?: CommandAttempt) {
    if (target.kind === 'manuscript') {
      const source = await prepareManuscriptReport(
        dependencies,
        target.id,
        semantic.revisionId,
        semantic.manuscript,
        { actor, deadline: context.deadline },
        attempt,
      );
      if (!source) throw new ReportUnavailableError();
      return source;
    }
    const facts = await discloseTarget(dependencies, target, { actor, deadline: context.deadline });
    if (target.kind === 'account' && facts.fingerprint !== semantic.profileVersion) throw new ReportUnavailableError();
    return facts;
  }
  if (actor.kind === 'anonymous') {
    // Establish the caller's current disclosure before reporting a proof error.
    // An unreadable target remains concealed, while a readable target can tell
    // the caller that Turnstile proof is missing or invalid.
    observed = await discloseReportSource();
    if (proof?.ok !== true) throw new ReportProofRequiredError();
  }
  let validRevision = false;
  let pilot: ThreadReadDecisions | undefined;
  let verifyRule: Awaited<ReturnType<typeof prepareReportRule>> | undefined;
  let subjectReadCheck: AccessCheck | undefined;
  const resource =
    target.kind === 'subject' || target.kind === 'account' || target.kind === 'manuscript'
      ? globalContextAnchor.resource
      : { route: route(target.id), id: target.id };
  const eligibility = createResourceAnonymousEligibility({
    resource,
    action: createAction,
    async prepare() {
      observed ??= await discloseReportSource();
      return observed;
    },
    async verify({ client, evidence }) {
      if (target.kind === 'manuscript') {
        if (!(await evidence.verify?.(client))) throw new ReportUnavailableError();
        return proof?.ok === true;
      }
      const current = await targetFacts(client, target);
      if (!current || current.fingerprint !== evidence.fingerprint) throw new ReportUnavailableError();
      return proof?.ok === true;
    },
  });
  const accessAuthorization = resourceAuthorization({
    access: dependencies.access,
    actor,
    action: createAction,
    anchor: {
      resource: { ...resource, eligibility },
      async validate(client, time) {
        if (target.kind === 'subject' || target.kind === 'account' || target.kind === 'manuscript') {
          if (!(await globalContextAnchor.validate(client, time))) return false;
          if (target.kind === 'subject' && (!subjectReadCheck || !(await subjectReadCheck(client, time))))
            throw new ReportUnavailableError();
        }
        const partition = await readPartition(client, partitionOf(route(target.id)));
        if (!partition || partition.writeState === 'moved' || !observed) return false;
        if (target.kind === 'manuscript') {
          if (!(await observed.verify?.(client))) throw new ReportUnavailableError();
          validRevision = true;
          return true;
        }
        const current = await targetFacts(client, target);
        if (!current || current.fingerprint !== observed.fingerprint) {
          if (target.kind === 'realm' || target.kind === 'account')
            throw new ReportUnavailableError();
          return false;
        }
        // This fact is consumed only by a new command body, AFTER receipt lookup.
        // A changed, nonexistent revision under a reused key must still conflict.
        validRevision = await exactRevision(client, target, current, semantic.revisionId);
        return true;
      },
    },
    context: { pool: dependencies.pool, deadline: context.deadline, partition: partitionOf(home.route) },
  });
  const authorization: CommandAuthorization = {
    ...accessAuthorization,
    async prepare(attempt) {
      // Resolve disclosure inside each live command attempt before report:create
      // authorization can turn an unreadable target into a generic denial.
      observed = await discloseReportSource(attempt);
      pilot = observed.interactivePilot
        ? await prepareThreadReadDecisions(dependencies.access, {
            actor,
            actions: new Set(['post:read']),
            context: commandAccessContext({ pool: dependencies.pool, deadline: context.deadline }, attempt),
            time: attempt.time,
          })
        : undefined;
      if (target.kind === 'subject') {
        subjectReadCheck = await accessCheck(
          dependencies.access,
          actor,
          'subject:read',
          {
            route: route(target.id),
            id: target.id,
            eligibility: subjectReadEligibility({ route: route(target.id), id: target.id }),
          },
          commandAccessContext({ pool: dependencies.pool, deadline: context.deadline }, attempt),
        );
      }
      const prepared = await accessAuthorization.prepare!(attempt);
      if (semantic.ruleRef) {
        verifyRule = await prepareReportRule(
          dependencies,
          target,
          observed,
          semantic.ruleRef,
          { actor, deadline: context.deadline },
          attempt,
        );
      }
      if (target.kind === 'realm') {
        if (
          !(await readableCommunityTarget(
            dependencies,
            target,
            { actor, deadline: context.deadline },
            observed.fingerprint,
          ))
        )
          throw new ReportUnavailableError();
      }
      return prepared;
    },
    async authorize(tx, attempt, proof) {
      const mode = await accessAuthorization.authorize(tx, attempt, proof);
      if (pilot && !(await pilot.allowsPilot(tx, actor))) throw new ReportUnavailableError();
      if (semantic.ruleRef && !(await verifyRule?.(tx))) throw new ReportUnavailableError();
      // Global admission prepared on a released connection. Require the exact
      // public source to remain valid at the writer before receipt lookup.
      if (target.kind === 'manuscript') {
        const partition = await readPartition(tx, partitionOf(route(target.id)));
        if (!partition || partition.writeState === 'moved' || !(await observed?.verify?.(tx)))
          throw new ReportUnavailableError();
      }
      return mode;
    },
  };
  const receipt: PrincipalCommandReceipt = {
    kind: operation,
    key: context.idempotencyKey,
    digest:
      actor.kind === 'anonymous'
        ? anonymousRequestDigest(operation, { semantic })
        : requestDigest(operation, actor, semantic),
  };
  const options: PrincipalCommandOptions = {
    ...identity,
    partition: partitionOf(home.route),
    deadline: context.deadline,
    clock: dependencies.clock,
    receipt,
    authorization,
  };
  return runCommand(dependencies.pool, options, async (tx, command) => {
    if (!validRevision) throw new ReportUnavailableError();
    await declareReportHistory(
      tx, actor.kind === 'account' ? actor.accountId : undefined, target.kind === 'account' ? target.id : undefined,
    );
    const parameters = {
      route: home.route,
      report_id: home.id,
      target_kind: target.kind,
      target_id: target.id,
      target_witness:
        target.kind === 'manuscript' ? JSON.stringify(semantic.manuscript) :
        target.kind === 'account'
          ? JSON.stringify({ profileVersion: observed!.fingerprint })
          : target.kind === 'realm'
            ? observed!.fingerprint
            : null,
      revision_id: semantic.revisionId,
      rule_post_id: semantic.ruleRef?.postId ?? null,
      rule_revision_id: semantic.ruleRef?.revisionId ?? null,
      rule_block_id: semantic.ruleRef?.blockId ?? null,
      reason: semantic.reason,
      evidence: semantic.evidence,
      reporter_account_id: actor.kind === 'account' ? actor.accountId : null,
      created_at: authoritativeTimeValue(command.time),
      transaction_id: command.transactionId,
    };
    await insert.run(tx, parameters);
    return {
      value: { reportId: home.id },
      events: [
        {
          type: 'com.rezics.content.report.created.v1',
          subject: home.id,
          data: {
            reportId: home.id,
            targetKind: target.kind,
            targetId: target.id,
            ...(semantic.revisionId ? { revisionId: semantic.revisionId } : {}),
          },
        },
      ],
    };
  });
}

/** Prepare before checkout for a Realm target or publication place. Verify its witness before
 * readership on the caller's snapshot. The caller owns moderation authority and concealment. */
export async function prepareReportRealmRead(
  dependencies: Pick<ReportDependencies, 'pool' | 'access'>,
  target: Extract<ReportTarget, { kind: 'realm' }>,
  context: ReadContext,
  expected?: string,
) {
  const check = await communityReportReadCheck(dependencies, target, context);
  return async (client: AccessClient) => {
    const facts = await communityReportTargetFacts(client, target);
    return !!facts && (expected === undefined || facts.fingerprint === expected) && (await check(client));
  };
}

/** Native eligibility can conceal missing/removed heads by throwing not_found. Infrastructure failures propagate. */
async function readableCommunityTarget(
  dependencies: ReportDependencies,
  target: Extract<ReportTarget, { kind: 'realm' }>,
  context: ReadContext,
  expected?: string,
): Promise<boolean> {
  try {
    const check = await prepareReportRealmRead(dependencies, target, context, expected);
    return (await snapshot(dependencies, target.id, context.deadline, check)).value;
  } catch (error) {
    if (error instanceof ProblemError && error.code === 'not_found') return false;
    throw error;
  }
}

async function readableSubject(dependencies: ReportDependencies, id: string, context: ReadContext): Promise<boolean> {
  const resource = { route: route(id), id, eligibility: subjectReadEligibility({ route: route(id), id }) };
  const check = await accessCheck(dependencies.access, context.actor, 'subject:read', resource, {
    pool: dependencies.pool,
    deadline: context.deadline,
  });
  try {
    return !!(await within(context.deadline, () =>
      readSubjectReference(
        dependencies.pool,
        id,
        (client) => check(deadlineClient(client, context.deadline)),
        context.deadline,
      ),
    ));
  } catch (error) {
    if (error instanceof SubjectRedirectError) return false;
    throw error;
  }
}

async function inspect(dependencies: ReportDependencies, target: ReportScope, context: ReadContext, authorityId = target.id) {
  if (target.kind === 'catalogue' || target.kind === 'account' || target.kind === 'manuscript')
    return inspectCatalogue(dependencies, context, target.kind === 'account');
  if (target.kind === 'realm') {
    if (!(await readableCommunityTarget(dependencies, target, context))) {
      return snapshot(dependencies, target.id, context.deadline, async () => false);
    }
  }
  if (target.kind === 'subject') {
    const subject = await snapshot(
      dependencies,
      target.id,
      context.deadline,
      async (client) => !!(await targetFacts(client, target)),
    );
    const allowed = await inspectCatalogue(dependencies, context);
    return { ...subject, value: subject.value && allowed.value };
  }
  const check =
    context.actor.kind === 'account'
      ? await accessCheck(
          dependencies.access,
          context.actor,
          inspectAction,
          { route: route(authorityId), id: authorityId },
          { pool: dependencies.pool, deadline: context.deadline },
        )
      : null;
  const observed = await snapshot(dependencies, target.id, context.deadline, async (client) => {
    if (!check) return null;
    const facts = await targetFacts(client, target);
    return facts && (await check(client)) ? facts : null;
  });
  const allowed =
    !!observed.value && (!observed.value.interactivePilot || (await canReadInteractivePilot(dependencies, context)));
  return { ...observed, value: allowed };
}

/** Access already checks native standing; this additional gate limits Account case review to people. */
export async function accountReportHumanReviewer(client: AccessClient, actor: Actor): Promise<boolean> {
  if (actor.kind !== 'account') return false;
  const account = await readAccount(client, route(actor.accountId), actor.accountId);
  return (
    !!account &&
    account.kind === 'actor' &&
    account.state === 'active' &&
    !account.fenced &&
    account.operatorAccountId === null
  );
}

async function inspectCatalogue(dependencies: ReportDependencies, context: ReadContext, humanOnly = false) {
  const check =
    context.actor.kind === 'account'
      ? await accessCheck(dependencies.access, context.actor, inspectAction, globalContextAnchor.resource, {
          pool: dependencies.pool,
          deadline: context.deadline,
        })
      : null;
  return snapshot(
    dependencies,
    GLOBAL_CONTEXT,
    context.deadline,
    async (client) =>
      !!check &&
      !!(
        await client.query('SELECT 1 FROM semantic.context WHERE route = $1 AND context_id = $2 AND kind = $3', [
          0,
          GLOBAL_CONTEXT,
          'global',
        ])
      ).rowCount &&
      (await check(client)) &&
      (!humanOnly || (await accountReportHumanReviewer(client, context.actor))),
  );
}

function sameReportReference(left: ReportRow, right: ReportRow): boolean {
  return (
    left.route === right.route &&
    left.report_id === right.report_id &&
    left.target_kind === right.target_kind &&
    left.target_id === right.target_id &&
    left.revision_id === right.revision_id &&
    left.reporter_account_id === right.reporter_account_id &&
    left.recorded_transaction_id === right.recorded_transaction_id &&
    left.created_at === right.created_at &&
    left.outcome === right.outcome &&
    left.resolved_at === right.resolved_at
  );
}

async function reporterCanReadOwnReport(
  dependencies: ReportDependencies,
  actor: Actor,
  reporterAccountId: string,
  context: ReadContext,
): Promise<boolean> {
  if (actor.kind !== 'account' || actor.accountId !== reporterAccountId) return false;
  return (await reporterHistoryAuthority(dependencies, context)).value;
}

/** Reporter retention uses the native current account policy independently of
 * target readership and inspection. This is also the own-inventory admission. */
export async function reporterHistoryAuthority(
  dependencies: ReportDependencies,
  context: ReadContext,
): Promise<Anchored<boolean>> {
  const actor = context.actor;
  if (actor.kind !== 'account') throw new ReportUnavailableError();
  const reporterAccountId = actor.accountId;
  const accountRoute = route(reporterAccountId);
  const check = await accessCheck(
    dependencies.access,
    actor,
    'account:read',
    { route: accountRoute, id: reporterAccountId },
    { pool: dependencies.pool, deadline: context.deadline },
  );
  return snapshot(
    dependencies,
    reporterAccountId,
    context.deadline,
    async (client) => (await reporterAccountIsCurrent(client, actor)) && check(client),
  );
}

export async function reporterAccountIsCurrent(client: AccessClient, actor: Extract<Actor, { kind: 'account' }>) {
  const account = await readAccount(client, route(actor.accountId), actor.accountId);
  return (
    !!account &&
    account.accountId === actor.accountId &&
    account.kind === 'actor' &&
    account.state === 'active' &&
    !account.fenced &&
    BigInt(actor.authnEpoch) >= account.minimumAuthnEpoch
  );
}

/** Private submitted fields come from the original cases, grouped by native
 * home, only after current recipient authorization on every fill/recheck. */
export async function readReporterHistoryCases(
  dependencies: ReportDependencies,
  ids: readonly string[],
  context: ReadContext,
): Promise<ReadonlyMap<string, ReportView>> {
  if (ids.length > 21) throw new RangeError('At most 20 raw cases and one exact selection');
  if (context.actor.kind !== 'account') throw new ReportUnavailableError();
  const reporter = context.actor.accountId;
  const groups = new Map<number, string[]>();
  for (const id of new Set(ids)) {
    const home = partitionOf(route(id));
    const group = groups.get(home) ?? [];
    group.push(id);
    groups.set(home, group);
  }
  const records = new Map<string, ReportView>();
  if (groups.size === 0 && !(await reporterHistoryAuthority(dependencies, context)).value)
    throw new ReportUnavailableError();
  for (const keys of groups.values()) {
    if (!(await reporterHistoryAuthority(dependencies, context)).value) throw new ReportUnavailableError();
    const result = await snapshot(dependencies, keys[0]!, context.deadline, async (client) => {
      const parameters = { reporter, keys: jsonParameter(keys.map((id) => ({ route: route(id), id }))) };
      return (await client.query<ReportRow>(reporterHistoryCases.sql, nativeQueryValues(reporterHistoryCases, parameters)))
        .rows;
    });
    for (const row of result.value) {
      if (row.reporter_account_id === reporter && row.reason !== null) records.set(row.report_id, view(row));
    }
  }
  const hidden = await concealedPilotTargets(
    dependencies,
    context,
    [...records.values()].map(({ target }) => target),
  );
  for (const [id, { target }] of records) if (hidden.has(target.kind + '/' + target.id)) records.delete(id);
  return records;
}

function view(row: ReportRow): ReportView {
  if (row.reason === null) throw new ReportUnavailableError();
  return {
    id: row.report_id,
    partition: partitionOf(row.route),
    target: { kind: row.target_kind, id: row.target_id },
    revisionId: row.revision_id,
    ...(row.rule_post_id && row.rule_revision_id && row.rule_block_id && {
      ruleRef: { postId: row.rule_post_id, revisionId: row.rule_revision_id, blockId: row.rule_block_id },
    }),
    reason: row.reason,
    evidence: row.evidence,
    reporterId: row.reporter_account_id,
    createdAt: row.created_at,
    outcome: row.outcome,
    resolvedAt: row.resolved_at,
    transactionId: row.recorded_transaction_id,
    ...(row.triage_revision == null ? {} : {
      triage: {
        revision: row.triage_revision,
        assigneeId: row.assignee_id ?? null,
        offeredTo: row.offered_to ?? null,
        urgent: row.urgent === true,
      },
    }),
  };
}

async function loadReport(
  dependencies: ReportDependencies,
  reportId: ReportId,
  context: ReadContext,
  includePrivate: boolean,
  ownerAccountId: string | null = null,
): Promise<Anchored<ReportRow | null>> {
  const record = await snapshot(dependencies, reportId, context.deadline, async (client) => {
    const parameters = {
      route: route(reportId),
      report_id: reportId,
      include_private: includePrivate,
      owner_account_id: ownerAccountId,
    };
    const { rows } = await client.query<ReportRow>(read.sql, nativeQueryValues(read, parameters));
    return rows[0] ?? null;
  });
  if (record.value) {
    const target = { kind: record.value.target_kind, id: record.value.target_id };
    if ((await concealedPilotTargets(dependencies, context, [target])).size) return { ...record, value: null };
  }
  return record;
}

/** The exact case and reporter history share the same immutable release selection.
 * Only public address components leave this reader, never the stored witness. */
export async function observeReportedManuscript(
  dependencies: ReportDependencies,
  report: Pick<ReportView, 'id' | 'target' | 'revisionId'>,
  context: ReadContext,
) {
  const { target, revisionId } = report;
  if (target.kind !== 'manuscript' || !revisionId) return null;
  const { value: selection } = await snapshot(dependencies, report.id, context.deadline, async (client) => {
    const result = await client.query<{ target_witness: ReportManuscriptSelection | null }>(
      `SELECT target_witness FROM content.report
       WHERE route=$1 AND report_id=$2 AND target_kind='manuscript' AND target_id=$3 AND revision_id=$4`,
      [route(report.id), report.id, target.id, revisionId],
    );
    return result.rows[0]?.target_witness;
  });
  if (!selection) return null;
  const source = await prepareManuscriptReport(dependencies, target.id, revisionId, selection, context);
  if (!source) return null;
  const { catalogueId, publicationId, occurrenceId, language } = selection;
  // The public opening is independently readable before the first chapter release.
  return { opening: target.id === catalogueId, catalogueId, publicationId, occurrenceId, language, verify: source.verify };
}

/** The public handle and its availability belong to one observation of the exact account and active claim. */
async function reporterTarget(
  dependencies: ReportDependencies,
  report: ReportView,
  context: ReadContext,
): Promise<Pick<ReporterReportView, 'targetAvailability' | 'currentAccountHandle'>> {
  const { target } = report;
  if (target.kind !== 'account')
    return { targetAvailability: await targetAvailability(dependencies, target, context, report) };
  const { value } = await snapshot(dependencies, target.id, context.deadline, (client) =>
    readPublicAccountReportSource(client, target.id),
  );
  return value?.id === target.id
    ? { targetAvailability: 'available', currentAccountHandle: value.handle }
    : { targetAvailability: 'unavailable' };
}

/** Native exact reads own current target/container/Realm disclosure. Each checkout
 * is released before the next home is touched; failures propagate to the caller. */
async function targetAvailability(
  dependencies: ReportDependencies,
  target: Exclude<ReportTarget, { kind: 'account' }>,
  context: ReadContext,
  report?: Pick<ReportView, 'id' | 'target' | 'revisionId'>,
): Promise<ReporterReportView['targetAvailability']> {
  if (target.kind === 'manuscript')
    return report && (await observeReportedManuscript(dependencies, report, context)) ? 'available' : 'unavailable';
  if (target.kind === 'realm')
    return (await readableCommunityTarget(dependencies, target, context)) ? 'available' : 'unavailable';
  if (target.kind === 'subject')
    return (await readableSubject(dependencies, target.id, context)) ? 'available' : 'unavailable';
  const readers = {
    pool: dependencies.pool,
    access: dependencies.access,
    tokens: reportTokens(dependencies),
    clock: dependencies.clock,
  };
  if (target.kind === 'board') {
    const { value } = await readBoard(readers, target.id, context);
    return value?.availability === 'available' && value.visibility !== 'taken_down' ? 'available' : 'unavailable';
  }
  if (target.kind === 'thread') {
    const { value } = await readThread(readers, target.id, context);
    return value?.availability === 'available' &&
      value.visibility !== 'taken_down' &&
      value.firstPost.availability === 'available'
      ? 'available'
      : 'unavailable';
  }
  const located = await snapshot(dependencies, target.id, context.deadline, (client) =>
    readReportPostThread.run(client, { route: route(target.id), id: target.id }),
  );
  if (!located.value || routeOf(located.value.thread_id) !== route(target.id)) return 'unavailable';
  const { value } = await readPost(readers, located.value.thread_id, target.id, context);
  return value?.availability === 'available' && value.visibility !== 'taken_down' ? 'available' : 'unavailable';
}

/** Lists always use inspection, even when a moderator happens to own a report. */
async function inspectReport(
  dependencies: ReportDependencies,
  reportId: ReportId,
  target: ReportTarget,
  context: ReadContext,
): Promise<Anchored<ReportView | null>> {
  const initial = await inspect(dependencies, target, context);
  if (!initial.value) return { ...initial, value: null };
  const record = await loadReport(dependencies, reportId, context, true);
  const final = await inspect(dependencies, target, context);
  return {
    ...record,
    value:
      record.value && final.value && record.value.target_kind === target.kind && record.value.target_id === target.id
        ? view(record.value)
        : null,
  };
}

export async function readReport(
  dependencies: ReportDependencies,
  reportId: ReportId,
  context: ReadContext,
  ownOnly = false,
): Promise<Anchored<ReportView | null>> {
  // Resolve only references until ownership or current target inspection passes.
  const owner = context.actor.kind === 'account' ? context.actor.accountId : null;
  const reference = await loadReport(dependencies, reportId, context, false, ownOnly ? owner : null);
  if (!reference.value) return { ...reference, value: null };
  const target: ReportTarget = { kind: reference.value.target_kind, id: reference.value.target_id };

  if (context.actor.kind === 'account' && owner !== null && reference.value.reporter_account_id === owner) {
    if (await reporterCanReadOwnReport(dependencies, context.actor, owner, context)) {
      const record = await loadReport(dependencies, reportId, context, true, owner);
      if (!record.value || !sameReportReference(reference.value, record.value)) return { ...record, value: null };
      const report = view(record.value);
      const currentTarget = await reporterTarget(dependencies, report, context);
      const finalReference = await loadReport(dependencies, reportId, context, false, owner);
      if (
        !finalReference.value ||
        !sameReportReference(reference.value, finalReference.value) ||
        !(await reporterCanReadOwnReport(dependencies, context.actor, owner, context))
      )
        return { ...finalReference, value: null };
      // Retain the native adapter's existing complete signature for direct callers.
      // HTTP uses reportReadView to project only the reporter's receipt.
      const submitted = { ...report, ...currentTarget };
      return { ...finalReference, value: submitted };
    }
  }

  if (ownOnly) return { ...reference, value: null };
  const inspected = await inspectReport(dependencies, reportId, target, context);
  if (inspected.value && target.kind === 'manuscript' && !(await manuscriptReviewerCurrent(dependencies, context)))
    return { ...inspected, value: null };
  return inspected;
}

/** Exact moderator selection. Authorization is checked on the report's parent
 * before the private row is retained; a missing current target does not turn a
 * retained, independently authorized report into a concealed report. */
export async function readModerationReportReference(
  dependencies: ReportDependencies,
  reportId: ReportId,
  context: ReadContext,
): Promise<Anchored<ReportView | null>> {
  const reference = await loadReport(dependencies, reportId, context, false);
  if (!reference.value) return { ...reference, value: null };
  const target: ReportTarget = { kind: reference.value.target_kind, id: reference.value.target_id };
  if (!(await moderationReportParentAllowed(dependencies, target, context))) return { ...reference, value: null };

  const record = await loadReport(dependencies, reportId, context, true);
  const finalReference = await loadReport(dependencies, reportId, context, false);
  if (
    !record.value ||
    !finalReference.value ||
    !sameReportReference(reference.value, record.value) ||
    !sameReportReference(reference.value, finalReference.value) ||
    !(await moderationReportParentAllowed(dependencies, target, context)) ||
    (target.kind === 'manuscript' && !(await manuscriptReviewerCurrent(dependencies, context)))
  )
    return { ...finalReference, value: null };
  return { ...finalReference, value: view(record.value) };
}

async function moderationReportParentAllowed(
  dependencies: ReportDependencies,
  target: ReportTarget,
  context: ReadContext,
): Promise<boolean> {
  if (context.actor.kind !== 'account') return false;
  if (target.kind === 'subject' || target.kind === 'account' || target.kind === 'manuscript')
    return (await inspectCatalogue(dependencies, context, target.kind === 'account')).value;
  if (target.kind === 'realm') return (await inspect(dependencies, target, context)).value;
  const check = await accessCheck(
    dependencies.access,
    context.actor,
    inspectAction,
    { route: route(target.id), id: target.id },
    { pool: dependencies.pool, deadline: context.deadline },
  );
  return snapshot(dependencies, target.id, context.deadline, async (client) => !!check && (await check(client))).then(
    ({ value }) => value,
  );
}

/** Read the newest independent cases on an exact readable target. Null means the lookup was not admitted. */
export async function readRelatedReportCases(
  dependencies: ReportDependencies,
  reportId: ReportId,
  context: ReportReadContext,
): Promise<readonly RelatedReportCase[] | null> {
  if (context.actor.kind !== 'account') return null;
  const selected = await loadReport(dependencies, reportId, context, false);
  if (!selected.value) return null;
  const target: ReportTarget = { kind: selected.value.target_kind, id: selected.value.target_id };
  if (target.kind === 'account') return null;
  const initial = await inspect(dependencies, target, context);
  if (!initial.value || (await targetAvailability(dependencies, target, context)) !== 'available') return null;

  const candidates = await snapshot(dependencies, target.id, context.deadline, async (client) => {
    const parameters = {
      route: route(target.id),
      target_kind: target.kind,
      target_id: target.id,
      selected_report_id: reportId,
      limit: RELATED_REPORT_CASE_LIMIT,
    };
    const { rows } = await client.query<{ report_route: number; report_id: ReportId; created_at: string }>(
      relatedCasesPage.sql,
      relatedCasesPage.params.map((name) => parameters[name as keyof typeof parameters]),
    );
    return rows;
  });
  if (candidates.anchor.epoch !== initial.anchor.epoch) return null;

  const related: RelatedReportCase[] = [];
  for (const candidate of candidates.value) {
    if (routeOf(candidate.report_id) !== candidate.report_route) continue;
    const result = await snapshot(dependencies, candidate.report_id, context.deadline, async (client) => {
      const parameters = {
        route: candidate.report_route,
        report_id: candidate.report_id,
        target_kind: target.kind,
        target_id: target.id,
        created_at: candidate.created_at,
      };
      const { rows } = await client.query<RelatedReportCase>(
        readRelatedCase.sql,
        readRelatedCase.params.map((name) => parameters[name as keyof typeof parameters]),
      );
      return rows[0] ?? null;
    });
    if (result.value) related.push(result.value);
  }

  const finalSelected = await loadReport(dependencies, reportId, context, false);
  if (
    !finalSelected.value ||
    finalSelected.anchor.epoch !== selected.anchor.epoch ||
    !sameReportReference(selected.value, finalSelected.value) ||
    (await targetAvailability(dependencies, target, context)) !== 'available'
  )
    return null;
  const final = await inspect(dependencies, target, context);
  return final.value && final.anchor.epoch === candidates.anchor.epoch ? related : null;
}

export type ReportTargetInspection = Readonly<{
  state: 'available' | 'taken-down' | 'erased' | 'withheld' | 'unavailable';
  value: unknown | null;
  destination: Readonly<{ placeId: string; threadId: string }> | null;
}>;

/** One exact current-target read and, when recorded, one exact historical post
 * revision read. Current destination disclosure is a separate native read. */
export async function readReportTargetInspection(
  dependencies: ReportDependencies,
  report: ReportView,
  context: ReadContext,
): Promise<Readonly<{ current: ReportTargetInspection; reportedRevision: ReportTargetInspection; unrestrictedPostRevision?: boolean }>> {
  const target = report.target;
  const notAvailable: ReportTargetInspection = { state: 'unavailable', value: null, destination: null };
  if (target.kind === 'manuscript') {
    // The reported public address is the only inspectable source. Never
    // substitute an unpublished working head or a different release.
    const state = await targetAvailability(dependencies, target, context, report);
    const exact = { state, value: null, destination: null };
    return { current: exact, reportedRevision: exact };
  }
  if (target.kind === 'account') {
    const { value: profile } = await snapshot(dependencies, target.id, context.deadline, (client) =>
      readPublicAccountReportSource(client, target.id),
    );
    return {
      reportedRevision: notAvailable,
      current: profile
        ? {
            state: 'available',
            value: { id: profile.id, handle: profile.handle, displayName: profile.displayName },
            destination: null,
          }
        : notAvailable,
    };
  }
  const facts = await snapshot(dependencies, target.id, context.deadline, (client) => targetFacts(client, target));
  const readers = {
    pool: dependencies.pool,
    access: dependencies.access,
    tokens: reportTokens(dependencies),
    clock: dependencies.clock,
  };
  let reportedRevision: ReportTargetInspection = notAvailable;
  let unrestrictedPostRevision = false;
  if (report.revisionId && (target.kind === 'thread' || target.kind === 'post')) {
    const metadata = await snapshot(dependencies, report.revisionId, context.deadline, (client) =>
      readInspectionRevision.run(client, {
        route: route(report.revisionId!),
        id: report.revisionId!,
        target_kind: target.kind,
        target_id: target.id,
      }),
    );
    if (metadata.value) {
      const result = await readPost(
        readers,
        metadata.value.thread_id as ThreadId,
        metadata.value.post_id as PostId,
        context,
        report.revisionId,
      );
      const post = result.value;
      unrestrictedPostRevision = target.kind === 'post' && metadata.value.unrestricted === true &&
        post?.availability === 'available' && post.id === target.id && post.revisionId === report.revisionId;
      reportedRevision = {
        state:
          post?.availability === 'available' ? 'available' : post?.availability === 'erased' ? 'erased' : 'unavailable',
        value: post?.availability === 'available' ? post : null,
        destination: null,
      };
    }
  }
  if (!facts.value) return { current: notAvailable, reportedRevision };

  let current: ReportTargetInspection = notAvailable;
  if (target.kind === 'thread' || target.kind === 'post') {
    const threadId = facts.value.threadId;
    if (threadId) {
      const thread = await readThread(readers, threadId, context);
      const post =
        thread.value && target.kind === 'post'
          ? await readPost(readers, threadId, target.id, context)
          : null;
      const selected = target.kind === 'post' ? post?.value : thread.value;
      const takenDown =
        thread.value?.visibility === 'taken_down' ||
        (selected && 'visibility' in selected && selected.visibility === 'taken_down');
      const status =
        selected?.availability === 'erased'
          ? 'erased'
          : takenDown
            ? 'taken-down'
            : selected?.availability === 'available' && thread.value?.availability === 'available'
              ? 'available'
              : 'unavailable';
      if (status === 'available' && thread.value) {
        current = {
          state: 'available',
          value: target.kind === 'post' ? post?.value : thread.value,
          destination: {
            placeId: thread.value.placeId,
            threadId: thread.value.id,
          },
        };
      } else current = { ...notAvailable, state: status };
    }
  } else {
    const availability = await targetAvailability(dependencies, target, context);
    current = { ...notAvailable, state: availability === 'available' ? 'available' : 'unavailable' };
  }

  return { current, reportedRevision, unrestrictedPostRevision };
}

/** Dismissal can settle an independently readable report after its target is
 * concealed. Both commands still authorize their own writes. */
export async function readReportActionAdvice(
  dependencies: ReportDependencies,
  report: ReportView,
  current: ReportTargetInspection,
  context: ReadContext,
): Promise<Readonly<{ dismiss: boolean; takeDown: boolean }>> {
  if (report.outcome !== null || context.actor.kind !== 'account') return { dismiss: false, takeDown: false };
  const target = report.target;
  const global = target.kind === 'subject' || target.kind === 'account' || target.kind === 'manuscript';
  const targetResource = global ? globalContextAnchor.resource : { route: route(target.id), id: target.id };
  const check = await accessCheck(dependencies.access, context.actor, 'moderation:takedown', targetResource, {
    pool: dependencies.pool,
    deadline: context.deadline,
  });
  const pointId = global ? GLOBAL_CONTEXT : target.id;
  const allowed = await snapshot(
    dependencies,
    pointId,
    context.deadline,
    async (client) =>
      !!check &&
      (await check(client)) &&
      (target.kind !== 'account' || (await accountReportHumanReviewer(client, context.actor))),
  );
  return {
    dismiss: allowed.value,
    takeDown: allowed.value && current.state === 'available' && ['thread', 'post', 'manuscript'].includes(target.kind),
  };
}

/** Minimal current projection for an outcome notice owned by its reporter.
 * It does not load report reason/evidence or inspect the target body. */
export async function readReporterNoticeOutcome(
  dependencies: ReportDependencies,
  reportId: ReportId,
  context: ReadContext,
) {
  if (context.actor.kind !== 'account') return null;
  const owner = context.actor.accountId;
  const before = await loadReport(dependencies, reportId, context, false, owner);
  if (!before.value || !(await reporterCanReadOwnReport(dependencies, context.actor, owner, context))) return null;
  const after = await loadReport(dependencies, reportId, context, false, owner);
  if (
    !after.value ||
    !sameReportReference(before.value, after.value) ||
    !(await reporterCanReadOwnReport(dependencies, context.actor, owner, context))
  )
    return null;
  const report = after.value;
  const outcome = report.outcome;
  if (outcome !== 'actioned' && outcome !== 'dismissed') return null;
  let threadId = report.target_kind === 'thread' ? report.target_id : null;
  if (report.target_kind === 'post') {
    const located = await snapshot(dependencies, report.target_id, context.deadline, (client) =>
      readReportPostThread.run(client, { route: route(report.target_id), id: report.target_id }),
    );
    if (located.value && routeOf(located.value.thread_id) === route(report.target_id))
      threadId = located.value.thread_id;
  }
  return {
    anchor: after.anchor,
    value: {
      id: report.report_id,
      target: { kind: report.target_kind, id: report.target_id },
      threadId,
      outcome,
      resolvedAt: report.resolved_at,
      reporterId: after.value.reporter_account_id,
    },
  };
}

/** Closed reporter projection, independent of the required moderator/list fields. */
export function reportReadView(report: ReportReadView): ReportReadView {
  if (!('targetAvailability' in report)) return report;
  if (report.targetAvailability !== 'available' && report.targetAvailability !== 'unavailable')
    throw new TypeError('Invalid reporter target availability');
  return {
    id: report.id,
    target: report.target,
    revisionId: report.revisionId,
    ...(report.ruleRef && { ruleRef: report.ruleRef }),
    reason: report.reason,
    evidence: report.evidence,
    reporterId: report.reporterId,
    createdAt: report.createdAt,
    outcome: report.outcome,
    resolvedAt: report.resolvedAt,
    targetAvailability: report.targetAvailability,
    ...(report.target.kind === 'account' && report.targetAvailability === 'available' && report.currentAccountHandle
      ? { currentAccountHandle: report.currentAccountHandle }
      : {}),
  };
}

export async function listTargetReports(
  dependencies: ReportDependencies,
  target: ReportTarget,
  context: ReadContext,
  cursor?: string,
  limit = target.kind === 'subject' ? CATALOGUE_REPORT_PAGE_LIMIT : 100,
): Promise<Page<ReportView>> {
  return listSelectedTargetReports(dependencies, target, context, cursor, limit);
}

/** Additive selection adapter; the original native list contract retains its defaults. */
export async function listSelectedTargetReports(
  dependencies: ReportDependencies,
  target: ReportTarget,
  context: ReadContext & { publicationPlaceId?: string },
  cursor?: string,
  limit = target.kind === 'subject' ? CATALOGUE_REPORT_PAGE_LIMIT : 100,
  selection: ReportSelection = {},
): Promise<Page<ReportView>> {
  return listReports(dependencies, target, context, cursor, limit, selection);
}

export async function listCatalogueReports(
  dependencies: ReportDependencies,
  context: ReadContext & { publicationPlaceId?: string },
  cursor?: string,
  limit = 20,
  selection: ReportSelection = {},
) {
  const page = await listReports(dependencies, { kind: 'catalogue', id: GLOBAL_CONTEXT }, context, cursor, limit, selection);
  // Mixed catalogue pages can also carry manuscript evidence. Observe once per page, never per row.
  if (
    page.entries.some((report) => report.target.kind === 'manuscript') &&
    !(await manuscriptReviewerCurrent(dependencies, context))
  )
    return { ...page, entries: [], nextCursor: null };
  return page;
}

async function listReports(
  dependencies: ReportDependencies,
  target: ReportScope,
  context: ReadContext & { publicationPlaceId?: string },
  cursor: string | undefined,
  limit: number,
  selection: ReportSelection,
): Promise<Page<ReportView>> {
  if (target.kind !== 'catalogue') validateTarget(target);
  if ((target.kind === 'catalogue' || target.kind === 'subject') && limit > CATALOGUE_REPORT_PAGE_LIMIT)
    throw new RangeError('Report limit must be 1 to 50');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Report limit must be 1 to 100');
  const status = selection.status ?? 'all';
  const targetKind = selection.targetKind ?? 'all';
  const order = selection.order ?? 'newest';
  if (
    !['all', 'pending', 'resolved'].includes(status) ||
    !['all', 'board', 'thread', 'post', 'subject', 'realm', 'account', 'manuscript'].includes(targetKind) ||
    !['newest', 'oldest'].includes(order)
  )
    throw new TypeError('Invalid report selection');
  const inspectScope = () =>
    target.kind === 'catalogue' && targetKind === 'account'
      ? inspectCatalogue(dependencies, context, true)
      : inspect(dependencies, target, context, target.kind === 'board' ? context.publicationPlaceId : undefined);
  const initial = await inspectScope();
  const empty = { entries: [], nextCursor: null, anchor: initial.anchor };
  if (!initial.value) return empty;
  const ring = reportTokens(dependencies);
  const binding: CursorBinding = {
    // Versioned binding deliberately refuses legacy cursors lacking selection/credential authority.
    operation: target.kind === 'catalogue' ? 'catalogue_report.list' : 'content.target-reports.v2',
    parameters: {
      kind: target.kind,
      id: target.id,
      actor: context.actor.kind === 'account' ? context.actor.accountId : null,
      client: context.actor.kind === 'account' ? context.actor.clientId : null,
      requestedBy: context.actor.kind === 'account' ? context.actor.requestedBy : null,
      authnEpoch: context.actor.kind === 'account' ? context.actor.authnEpoch : null,
      scopes: context.actor.kind === 'account' ? JSON.stringify([...new Set(context.actor.scopes)].sort()) : null,
      status,
      triage: selection.triage ?? null,
      targetKind,
      order,
      limit,
    },
  };
  let after: { at: string; id: string } | null = null;
  if (cursor !== undefined) {
    const decoded = decodeCursor(ring, binding, cursor);
    if (
      !decoded.ok ||
      decoded.epoch !== initial.anchor.epoch ||
      decoded.after.length !== 2 ||
      typeof decoded.after[0] !== 'string' ||
      typeof decoded.after[1] !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(decoded.after[0]) ||
      !Number.isFinite(Date.parse(decoded.after[0])) ||
      routeOf(decoded.after[1]) === null
    )
      throw new TypeError('Invalid report cursor');
    after = { at: decoded.after[0], id: decoded.after[1] };
  }
  const candidates = await snapshot(dependencies, target.id, context.deadline, async (client) => {
    const parameters = {
      route: route(target.id),
      board_id: target.id,
      target_kind: target.kind === 'catalogue' ? targetKind : target.kind,
      target_id: target.id,
      created_at: after?.at ?? (order === 'oldest' ? '-infinity' : 'infinity'),
      oldest: order === 'oldest',
      report_id: after?.id ?? '00000000-0000-0000-0000-000000000000',
      limit: limit + 1,
    };
    const statement =
      target.kind === 'catalogue'
        ? targetKind === 'all'
          ? cataloguePage
          : catalogueKindPage
        : target.kind === 'board'
          ? boardPage
          : page;
    const { rows } = await client.query<{
      report_route: number;
      report_id: string;
      created_at: string;
      target_kind: ReportTarget['kind'];
      target_id: string;
    }>(
      statement.sql,
      statement.params.map((name) => parameters[name as keyof typeof parameters]),
    );
    return rows;
  });
  const selected = candidates.value.slice(0, limit);
  const entries: ReportView[] = [];
  for (const candidate of selected) {
    if (route(candidate.report_id) !== candidate.report_route) throw new ReportUnavailableError();
    const candidateTarget: ReportTarget = { kind: candidate.target_kind, id: candidate.target_id };
    if (targetKind !== 'all' && candidateTarget.kind !== targetKind) continue;
    // Explicit inspection is required even when the viewer also owns the report.
    if (!(await inspect(dependencies, candidateTarget, context)).value) continue;
    if (
      target.kind === 'board' &&
      (
        await snapshot(dependencies, candidateTarget.id, context.deadline, (client) =>
          reportBoardPlacement(client, candidateTarget),
        )
      ).value !== target.id
    )
      continue;
    const record = await inspectReport(dependencies, candidate.report_id, candidateTarget, context);
    if (
      !record.value ||
      record.value.target.id !== candidateTarget.id ||
      record.value.target.kind !== candidateTarget.kind
    )
      continue;
    if (!(await inspect(dependencies, candidateTarget, context)).value) continue;
    if (
      target.kind === 'board' &&
      (
        await snapshot(dependencies, candidateTarget.id, context.deadline, (client) =>
          reportBoardPlacement(client, candidateTarget),
        )
      ).value !== target.id
    )
      continue;
    if (status === 'pending' && record.value.outcome !== null) continue;
    if (status === 'resolved' && record.value.outcome === null) continue;
    const assignment = record.value.triage;
    if (selection.triage === 'urgent' && !assignment?.urgent) continue;
    if (selection.triage === 'unassigned' && assignment?.assigneeId) continue;
    if (selection.triage === 'mine' && (context.actor.kind !== 'account' ||
      (assignment?.assigneeId !== context.actor.accountId && assignment?.offeredTo !== context.actor.accountId))) continue;
    entries.push(record.value);
  }
  // No evidence or identifiers leave the adapter after revocation during hydration.
  const final = await inspectScope();
  if (!final.value) return { ...empty, anchor: final.anchor };
  const last = selected.at(-1);
  return {
    entries,
    anchor: final.anchor,
    nextCursor:
      candidates.value.length > limit && last
        ? encodeCursor(ring, binding, { epoch: final.anchor.epoch, after: [last.created_at, last.report_id] })
        : null,
  };
}
