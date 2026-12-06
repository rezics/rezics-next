import { prepareRealmDiscoverySource, type RealmDiscoveryBinding } from '../community/discovery-source.ts';
import { appendDiscoveryStart } from './discovery.ts';
import readDiscoveryBoard from './discovery-board.sql';
import { createHash, createHmac } from 'node:crypto';
import canonicalize from 'canonicalize';
import { documentPhotoAlts, parseStoredDocument } from '@rezics/document';
import type { Pool } from 'pg';
import { GrantDeniedError } from '../access/contract/index.ts';
import {
  commandAccessContext,
  createResourceCreationManifest,
  initializeResourceGrants,
  parentCreationAuthorization,
  resourceAuthorization,
} from './access-port.ts';
import type { ResourceCreationEntry, ResourceCreationPort } from '../access/content-adapter.ts';
import defaults from '../access/resource-roles.json';
import { installResourceRoleCatalogue, resourceRoleCatalogue } from '../access/resource-roles.ts';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type CommandAttempt,
  type AuthoritativeTime,
  type CommandAuthorization,
  type CommandOutcome,
  type CommandTransaction,
} from '../command/command.ts';
import { accessCheck } from './access-port.ts';
import type { Access, AccessClient, Actor, Resource } from '../request/access.ts';
import { prepareRealmParticipationResult, type RealmParticipationCheck } from '../community/participation.ts';
import { allowRealmRead, realmReadEligibility } from '../community/realm-read.ts';
import readRealmHead from '../community/realm-read.sql';
import membershipHistory from '../community/membership-history.sql';
import { readPartition } from '../partition/partition.ts';
import { withConnection } from '../database/pool.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { anchorRoute, newId, partitionOf, routeOf } from '../route/route.ts';
import { isStoredRatingUnit, ratingQuestionHistogramIndex } from '../rating/question-scale.ts';
import { MAX_REVIEW_CITATIONS, type StoredReviewCitations } from './review-citations.ts';
import { readVisibleRatingQuestion } from '../rating/question-directory.ts';
import { STANDARD_QUESTION_ID } from '../rating/votes.ts';
import questionScaleRead from '../rating/question-scale-read.sql';
import { InvalidDocumentError, validateContentDocument, type ValidatedContentDocument } from './document.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import readGlobalContext from '../semantic/setup-read-global.sql';
import { hostedCatalogue } from './hosted-chapters-store.ts';
import { insertCommunityPoll, type CommunityPollInput } from './community-poll-store.ts';
import { prepareThreadSubjectReferences } from './thread-subject-references.ts';
import { claimMedia, InvalidMediaClaimError, MediaUnavailableError } from './media.ts';
import {
  mediaParentBoard,
  mediaParentSnapshot,
  realmParticipationMatches,
  type RealmParticipationProof,
} from './media-parent.ts';
import type {
  ContentCommandValue,
  PostBlockRevisionInput,
  PostInput,
  PublicationThreadInput,
  RequestContext,
  RevisionInput,
  ReviewVoteCitation,
  ThreadInput,
} from './model.ts';
import readBoard from './read-board.sql';
import readPublicationPolicyRow from './read-publication-policy.sql';
import {
  preparePublicationAudienceRead,
  publicationPolicyParameters,
  readPublicationPolicy,
} from './publication-policy.ts';
import readThread from './read-thread.sql';
import readPost from './read-post.sql';
import readRevision from './read-revision.sql';
import insertThread from './create-thread.sql';
import insertPost from './create-post.sql';
import insertRevision from './create-revision.sql';
import updateHead from './update-head.sql';
import publishOpeningThread from './publish-opening-thread.sql';
import readReviewVote from './read-review-vote.sql';
import {
  BoardSlowAdmissionUnavailableError,
  boardSlowAdmission,
  type BoardSlowReceiptReference,
} from './board-slow.ts';

export type { ReviewVoteCitation } from './model.ts';

export { DocumentTooLargeError, InvalidDocumentError } from './document.ts';
export type ContentCommandDependencies = Readonly<{
  pool: Pool;
  access: Access;
  routeKey: Uint8Array;
  realmParticipation?: RealmParticipationCheck;
  clock: () => Date;
}>;
export type ThreadTarget = Resource;
type RealmRulesOpening = Readonly<{
  rules: { realmId: string; expectedHead: string };
  title: string;
  body: unknown;
}>;
type ThreadCreationInput =
  | ((ThreadInput | PublicationThreadInput) & Readonly<{ mediaIds?: readonly string[] }>)
  | RealmRulesOpening;
const CREATE_THREAD = 'content.thread.create';
const CREATE_POST = 'content.post.create';
const REVISE_POST = 'content.post.revise';
const SLOW_MODE_REPLAY_PROBE = Symbol('slow mode replay probe');
const CONTENT_GRANT_TYPES = ['content.thread', 'content.post'] as const;

/** Role resolution drops a content template when any named action is unmounted.
 * Thread and post creation still have to install the canonical owner and standing
 * grants; the definitions live in the shared role document. */
function ensureContentGrantTemplates(access: Access): void {
  const installed = resourceRoleCatalogue(access);
  if (!installed || CONTENT_GRANT_TYPES.every((type) => installed.types.has(type))) return;
  const roles = new Map(installed.roles);
  const types = new Map(installed.types);
  const roleActions = defaults.roles as Readonly<Record<string, readonly string[]>>;
  const typeTemplates = defaults.types as Readonly<
    Record<string, { readonly owner?: string; readonly standing: readonly string[] }>
  >;
  for (const type of CONTENT_GRANT_TYPES) {
    if (types.has(type)) continue;
    const template = typeTemplates[type];
    if (!template) continue;
    const roleNames = [...(template.owner === undefined ? [] : [template.owner]), ...template.standing];
    for (const role of roleNames) {
      const actions = roleActions[role];
      if (!roles.has(role) && actions) roles.set(role, actions);
    }
    if (!roleNames.every((role) => roles.has(role))) continue;
    types.set(type, {
      ...(template.owner === undefined ? {} : { owner: template.owner }),
      standing: [...template.standing],
    });
  }
  installResourceRoleCatalogue(access, { roles, types });
}

export class ContentNotFoundError extends Error {
  constructor() {
    super('Content not found');
    this.name = 'ContentNotFoundError';
  }
}
export class ContentUndisclosedError extends ContentNotFoundError {
  constructor() {
    super();
    this.name = 'ContentUndisclosedError';
  }
}
export class ContentForbiddenError extends Error {
  constructor() {
    super('Content write is not authorized');
    this.name = 'ContentForbiddenError';
  }
}
export class RevisionPreconditionError extends Error {
  constructor() {
    super('Revision precondition failed');
    this.name = 'RevisionPreconditionError';
  }
}
export class ReviewConflictError extends Error {
  constructor(
    readonly policyId?: string,
    readonly subjectId?: string,
  ) {
    super('The author already has a live review of this subject in the publication scope');
    this.name = 'ReviewConflictError';
  }
}
function account(actor: Actor) {
  if (actor.kind !== 'account') throw new ContentForbiddenError();
  return actor;
}
function route(id: string): number {
  const value = routeOf(id);
  if (value === null) throw new ContentNotFoundError();
  return value;
}
function reviewCitation(value: unknown): ReviewVoteCitation | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new InvalidDocumentError();
  const citation = value as Record<string, unknown>;
  if (
    Object.keys(citation).length !== 3 ||
    Object.keys(citation).some((key) => !['questionId', 'units', 'revision'].includes(key)) ||
    typeof citation.questionId !== 'string' ||
    routeOf(citation.questionId) === null ||
    !isStoredRatingUnit(citation.units) ||
    !Number.isSafeInteger(citation.revision) ||
    (citation.revision as number) < 1 ||
    (citation.revision as number) > 2147483647
  )
    throw new InvalidDocumentError();
  return {
    questionId: citation.questionId,
    units: citation.units as number,
    revision: citation.revision as number,
  };
}
function proposedReviewCitations(body: { voteCitation?: ReviewVoteCitation; voteCitations?: ReviewVoteCitation[] }) {
  if (body.voteCitations !== undefined && (!Array.isArray(body.voteCitations) || body.voteCitation !== undefined))
    throw new InvalidDocumentError('Submit only one review citation selection');
  const values = body.voteCitations ?? (body.voteCitation === undefined ? [] : [body.voteCitation]);
  if (values.length > MAX_REVIEW_CITATIONS) throw new InvalidDocumentError('Too many review citations');
  const citations = values.map((value) => {
    const citation = reviewCitation(value);
    if (!citation) throw new InvalidDocumentError();
    return citation;
  });
  if (new Set(citations.map((citation) => citation.questionId)).size !== citations.length)
    throw new InvalidDocumentError('Repeated review citation question');
  return citations;
}

async function requireReviewQuestions(
  dependencies: ContentCommandDependencies,
  actor: Actor,
  citations: readonly ReviewVoteCitation[],
  deadline: number,
) {
  for (const citation of citations) {
    if (
      citation.questionId !== STANDARD_QUESTION_ID &&
      !(await readVisibleRatingQuestion(dependencies, actor, citation.questionId, deadline))
    )
      throw new InvalidDocumentError('Vote citation question is unavailable');
  }
}

async function currentReviewCitations(
  tx: CommandTransaction,
  authorId: string,
  subjectId: string,
  citations: readonly ReviewVoteCitation[],
  retained: readonly ReviewVoteCitation[] = [],
): Promise<StoredReviewCitations> {
  for (const citation of citations) {
    if (
      !retained.some(
        (value) =>
          value.questionId === citation.questionId &&
          value.units === citation.units &&
          value.revision === citation.revision,
      )
    )
      await currentReviewCitation(tx, authorId, subjectId, citation);
  }
  return citations.length > 1 ? [...citations] : (citations[0] ?? null);
}

async function currentReviewCitation(
  tx: CommandTransaction,
  authorId: string,
  subjectId: string,
  value: unknown,
): Promise<ReviewVoteCitation | null> {
  const citation = reviewCitation(value);
  if (!citation) return null;
  const row = await readReviewVote.run(tx, {
    route: route(authorId),
    voter_id: authorId,
    question_id: citation.questionId,
    target_id: subjectId,
  });
  if (!row || row.units === null || Number(row.units) !== citation.units || Number(row.revision) !== citation.revision)
    throw new InvalidDocumentError('Vote citation does not match the author’s current vote');
  const questionRoute = routeOf(citation.questionId)!;
  const scale = await questionScaleRead.run(await partitionReadClient(tx, partitionOf(questionRoute)), {
    question_id: citation.questionId,
  });
  if (!scale) throw new InvalidDocumentError('Vote citation question is unavailable');
  try {
    ratingQuestionHistogramIndex(scale, citation.units);
  } catch {
    throw new InvalidDocumentError('Vote citation is outside its question scale');
  }
  return citation;
}
function postgresConstraint(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'constraint' in error && typeof error.constraint === 'string'
    ? error.constraint
    : undefined;
}
export function threadTarget(routeKey: Uint8Array, accountId: string, idempotencyKey: string): Resource {
  return threadTargetAtRoute(routeKey, accountId, idempotencyKey);
}
function threadTargetAtRoute(
  routeKey: Uint8Array,
  accountId: string,
  idempotencyKey: string,
  routeOverride?: number,
): Resource {
  const identity = `${accountId}\n${CREATE_THREAD}\n${idempotencyKey}`;
  const r = routeOverride ?? anchorRoute(routeKey, identity);
  const bytes = createHmac('sha256', routeKey).update(`content.thread.target.id\n${identity}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x80;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  bytes[10] = r >>> 8;
  bytes[11] = r & 0xff;
  const hex = bytes.toString('hex');
  return {
    route: r,
    id: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
  };
}
function options(
  dependencies: ContentCommandDependencies,
  actor: Actor,
  r: number,
  kind: string,
  input: unknown,
  context: RequestContext,
) {
  const identity = principalCommandIdentity(account(actor));
  return {
    ...identity,
    partition: partitionOf(r),
    deadline: context.deadline,
    clock: dependencies.clock,
    receipt: {
      kind,
      key: context.idempotencyKey,
      digest: createHash('sha256')
        .update(canonicalize([identity, kind, input])!)
        .digest(),
    },
  };
}

/** Current authorization and receipt lookup finish before admission opens a
 * board-home checkout. No-receipt probes roll back before admission begins.
 */
async function probeSlowModeReplay(
  pool: Pool,
  commandOptions: ReturnType<typeof options>,
  authorization: CommandAuthorization,
): Promise<CommandOutcome<ContentCommandValue> | null> {
  try {
    return await runCommand<ContentCommandValue>(pool, { ...commandOptions, authorization }, async () => {
      throw SLOW_MODE_REPLAY_PROBE;
    });
  } catch (error) {
    if (error === SLOW_MODE_REPLAY_PROBE) return null;
    throw error;
  }
}
// Snapshot the request before the first await; semantic document validation belongs
// after authorization and receipt lookup, inside the body phase.
function request<T>(input: T): T {
  return JSON.parse(canonicalize(input)!) as T;
}
type ThreadRow = NonNullable<Awaited<ReturnType<typeof readThread.run>>>;
type PostRow = NonNullable<Awaited<ReturnType<typeof readPost.run>>>;
type Chain = { thread: ThreadRow; posts: PostRow[] };
async function thread(client: AccessClient, id: string): Promise<ThreadRow> {
  const row = await readThread.run(client, { route: route(id), id });
  if (!row || row.availability !== 'available' || row.visibility === 'taken_down') throw new ContentNotFoundError();
  return row;
}
function erasedRow(row: PostRow): boolean {
  return row.availability === 'erased' || row.revision_availability === 'erased';
}
async function post(client: AccessClient, id: string, threadId: string, allowErased = false): Promise<PostRow> {
  if (route(id) !== route(threadId)) throw new ContentNotFoundError();
  const row = await readPost.run(client, { route: route(id), id });
  if (!row || row.thread_id !== threadId || row.visibility === 'taken_down') throw new ContentNotFoundError();
  // The row already carries availability. Authorization may observe an erased
  // chain; a fresh command refuses it in the body before any write.
  if (
    !(allowErased && erasedRow(row)) &&
    (row.availability !== 'available' || row.revision_availability !== 'available')
  )
    throw new ContentNotFoundError();
  return row;
}
async function chain(client: AccessClient, threadId: string, itemId: string | null, limit: number): Promise<Chain> {
  const root = await thread(client, threadId);
  const posts: PostRow[] = [];
  const seen = new Set<string>();
  let id = itemId;
  while (id !== null) {
    if (seen.has(id) || posts.length >= limit) throw new ContentNotFoundError();
    seen.add(id);
    posts.push(await post(client, id, threadId, true));
    id = posts.at(-1)!.reply_to_post_id;
  }
  return { thread: root, posts };
}
function sameChain(left: Chain, right: Chain): boolean {
  // Only identity/containment/security participate: a concurrent ordinary edit
  // does not turn an authorized receipt replay into a different operation.
  const signature = (value: Chain) =>
    JSON.stringify([
      value.thread.thread_id,
      value.thread.board_id,
      value.thread.publication_place_id,
      value.thread.publication_audience_id,
      value.thread.visibility,
      value.thread.security_revision,
      value.thread.availability,
      value.posts.map((row) => [
        row.post_id,
        row.thread_id,
        row.reply_to_post_id,
        row.author_account_id,
        row.visibility,
        row.security_revision,
        row.availability,
        row.revision_availability,
      ]),
    ]);
  return signature(left) === signature(right);
}
function mediaReferences(value: unknown, r: number): string[] {
  if (!Array.isArray(value) || value.length > 32) throw new InvalidMediaClaimError();
  const ids: string[] = [];
  for (const id of value as unknown[]) {
    if (typeof id !== 'string') throw new InvalidMediaClaimError();
    if (routeOf(id) !== r) throw new MediaUnavailableError();
    ids.push(id);
  }
  if (new Set(ids).size !== ids.length) throw new InvalidMediaClaimError();
  return ids;
}
function document(body: unknown, licence: string, subjectIds: readonly (string | null)[]) {
  if (!Array.isArray(subjectIds) || subjectIds.length > 128)
    throw new InvalidDocumentError('Too many subject references');
  return validateContentDocument({ body, licence, subjectIds });
}

function storedSubjectIds(values: readonly (string | null)[]): string[] {
  if (values.some((value) => typeof value !== 'string')) throw new TypeError('Stored subject references are invalid');
  return values as string[];
}

async function prepareContentParticipation(
  dependencies: ContentCommandDependencies,
  actor: Actor,
  realmId: string | null,
  time: AuthoritativeTime,
  deadline: number,
  concealDepartedMember = false,
): Promise<RealmParticipationProof> {
  const proof = await prepareRealmParticipationResult(
    dependencies.pool,
    dependencies.realmParticipation,
    actor,
    realmId,
    time,
    deadline,
  );
  if (proof.readable === false) {
    if (concealDepartedMember && actor.kind === 'account' && realmId !== null) {
      const route = routeOf(realmId);
      if (route !== null) {
        const history = await withConnection(dependencies.pool, (client) =>
          membershipHistory.run(client, { route, realm_id: realmId, account_id: actor.accountId }),
        );
        if (history?.hadMembership) throw new ContentUndisclosedError();
      }
    }
    throw new ContentNotFoundError();
  }
  return proof;
}

/** Keep command-action Access evidence attempt-bound until the command transaction. */
function commandActionCheck(
  dependencies: ContentCommandDependencies,
  actor: Actor,
  authorization: CommandAuthorization,
  deadline: number,
) {
  const checks = new WeakMap<CommandAttempt, Awaited<ReturnType<typeof accessCheck>>>();
  return {
    async prepare(attempt: CommandAttempt): Promise<void> {
      const check = await accessCheck(
        dependencies.access,
        actor,
        authorization.action,
        authorization.resource,
        commandAccessContext({ pool: dependencies.pool, deadline }, attempt),
      );
      checks.set(attempt, check);
    },
    async authorize(tx: CommandTransaction, attempt: CommandAttempt): Promise<void> {
      const check = checks.get(attempt);
      if (!check) throw authorization.denied();
      checks.delete(attempt);
      if (!(await check(tx, attempt.time))) throw authorization.denied();
    },
  };
}

function containerAuthorization(
  dependencies: ContentCommandDependencies,
  actor: Actor,
  threadId: string,
  itemId: string | null,
  context: RequestContext,
  revising: boolean,
  receipt: BoardSlowReceiptReference,
  concealDepartedMember = false,
  admitSlowMode = false,
) {
  const r = route(threadId);
  const resource = { route: r, id: revising ? itemId! : threadId };
  let prepared: Chain;
  let current: Chain;
  let checks: Awaited<ReturnType<typeof accessCheck>>[] = [];
  let realmRead: Awaited<ReturnType<typeof accessCheck>> | undefined;
  let audienceRead: Awaited<ReturnType<typeof accessCheck>> | undefined;
  const participation = new WeakMap<AuthoritativeTime, RealmParticipationProof>();
  let currentPlaceId = GLOBAL_CONTEXT;
  const slow = boardSlowAdmission(dependencies, actor, context, r, receipt);
  const limit = revising ? 33 : 32;
  // A non-author never held a revise receipt. Keep today's not_found ahead of
  // the authorship denial. The author's fresh key is refused in the body so an
  // exact replay can pass authorization and return its receipt.
  function concealErasedRevise(value: Chain): void {
    if (!revising || !value.posts.some((row) => erasedRow(row))) return;
    if (value.posts[0]?.author_account_id !== account(actor).accountId) throw new ContentNotFoundError();
  }
  async function validate(client: AccessClient, time: AuthoritativeTime) {
    current = await chain(client, threadId, itemId, limit);
    if (!sameChain(prepared, current)) throw new ContentNotFoundError();
    concealErasedRevise(current);
    currentPlaceId = current.thread.publication_place_id;
    const realmId = currentPlaceId === GLOBAL_CONTEXT ? null : currentPlaceId;
    if (realmId && (!realmRead || !(await allowRealmRead(realmRead, client, time)))) throw new ContentNotFoundError();
    const audienceId = current.thread.publication_audience_id;
    if (audienceId) {
      const audience = await readBoard.run(client, { route: route(audienceId), id: audienceId });
      if (
        !audience ||
        audience.realm_id !== realmId ||
        audience.visibility === 'taken_down' ||
        (audience.visibility !== 'published' && (!audienceRead || !(await audienceRead(client, time))))
      )
        throw new ContentNotFoundError();
    }
    if (dependencies.realmParticipation && !realmParticipationMatches(participation.get(time), realmId))
      throw new ContentForbiddenError();
    if (revising && current.posts[0]?.author_account_id !== account(actor).accountId) throw new ContentForbiddenError();
    for (const check of checks) if (!(await check(client, time))) throw new ContentNotFoundError();
    return true;
  }
  return {
    resource,
    validate,
    slow,
    get current() {
      return current;
    },
    get placeId() {
      return currentPlaceId;
    },
    wrap(base: CommandAuthorization, includeSlowMode = admitSlowMode): CommandAuthorization {
      const actionCheck = commandActionCheck(dependencies, actor, base, context.deadline);
      return {
        ...base,
        async prepare(attempt) {
          prepared = await mediaParentSnapshot(dependencies.pool, r, context.deadline, (client) =>
            chain(client, threadId, itemId, limit),
          );
          concealErasedRevise(prepared);
          if (revising && prepared.posts[0]?.author_account_id !== account(actor).accountId)
            throw new ContentForbiddenError();
          checks = [];
          const nodes = [
            { id: threadId, kind: 'thread', visibility: prepared.thread.visibility },
            ...prepared.posts.map((row) => ({ id: row.post_id, kind: 'post', visibility: row.visibility })),
          ];
          for (const node of nodes) {
            if (node.visibility !== 'published')
              checks.push(
                await accessCheck(
                  dependencies.access,
                  actor,
                  `${node.kind}:read`,
                  { route: r, id: node.id },
                  { pool: dependencies.pool, deadline: context.deadline },
                ),
              );
          }
          const placeId = prepared.thread.publication_place_id;
          const realmId = placeId === GLOBAL_CONTEXT ? null : placeId;
          if (realmId) {
            const realm = { route: route(realmId), id: realmId };
            realmRead = await accessCheck(
              dependencies.access,
              actor,
              'realm:read',
              { ...realm, eligibility: realmReadEligibility(realm) },
              commandAccessContext({ pool: dependencies.pool, deadline: context.deadline }, attempt),
            );
          }
          const audienceId = prepared.thread.publication_audience_id;
          if (audienceId) {
            audienceRead = await accessCheck(
              dependencies.access,
              actor,
              'board:read',
              { route: route(audienceId), id: audienceId },
              { pool: dependencies.pool, deadline: context.deadline },
            );
            await mediaParentSnapshot(dependencies.pool, route(audienceId), context.deadline, async (client) => {
              const audience = await readBoard.run(client, { route: route(audienceId), id: audienceId });
              if (
                !audience ||
                audience.realm_id !== realmId ||
                audience.visibility === 'taken_down' ||
                (audience.visibility !== 'published' && !(await audienceRead!(client, attempt.time)))
              )
                throw new ContentNotFoundError();
            });
          }
          if (dependencies.realmParticipation) {
            const proof = await prepareContentParticipation(
              dependencies,
              actor,
              realmId,
              attempt.time,
              context.deadline,
              concealDepartedMember,
            );
            if (!proof.allowed) throw new ContentForbiddenError();
            participation.set(attempt.time, proof);
          }
          let evidence: unknown;
          try {
            evidence = await base.prepare!(attempt);
          } catch (error) {
            // Erasure used to fail closed before the creation grant. A fresh reply
            // from a persona without post:create stays not_found and writes nothing.
            // An authorized replay still reaches its receipt.
            if (!revising && prepared.posts.some((row) => erasedRow(row)) && error instanceof GrantDeniedError)
              throw new ContentNotFoundError();
            throw error;
          }
          await actionCheck.prepare(attempt);
          if (includeSlowMode) await slow.prepare(prepared.thread.board_id, attempt.time);
          return evidence;
        },
        async authorize(tx, attempt, evidence) {
          await actionCheck.authorize(tx, attempt);
          const mode = await base.authorize(tx, attempt, evidence);
          // Recheck the sole mutation partition in its serializable transaction,
          // before the receipt seam, including for replay.
          await validate(tx, attempt.time);
          return mode;
        },
      };
    },
  };
}

/** Hosted structure edits share the ordinary Post owner and container admission.
 * They do not create a Post, publish a body or reserve a posting interval. */
export function hostedPostAuthorization(
  dependencies: ContentCommandDependencies,
  actor: Actor,
  threadId: string,
  postId: string,
  context: RequestContext,
  receipt: BoardSlowReceiptReference,
): CommandAuthorization {
  account(actor);
  const container = containerAuthorization(dependencies, actor, threadId, postId, context, true, receipt);
  const base = container.wrap(
    resourceAuthorization({
      access: dependencies.access,
      actor,
      action: 'post:revise',
      anchor: { resource: container.resource, validate: container.validate },
      context: { pool: dependencies.pool, deadline: context.deadline, partition: partitionOf(route(postId)) },
    }),
    false,
  );
  return {
    ...base,
    async authorize(tx, attempt, evidence) {
      const mode = await base.authorize(tx, attempt, evidence);
      if (container.current.posts.some(erasedRow)) throw new ContentNotFoundError();
      return mode;
    },
    async finalize(tx, attempt, evidence) {
      await container.validate(tx, attempt.time);
      if (container.current.posts.some(erasedRow)) throw new ContentNotFoundError();
      await base.finalize?.(tx, attempt, evidence);
    },
  };
}

/** Each declaration proves a unique INSERT, exact provenance and trusted T on
 * this transaction. An existing resource cannot acquire fresh creation rights. */
function creationEntries(
  actor: Actor,
  resources: readonly { resource: Resource; type: 'content.thread' | 'content.post' }[],
  inserted: WeakMap<CommandTransaction, string>,
): ResourceCreationEntry[] {
  return resources.map(({ resource, type }) => ({
    resource,
    type,
    creator: account(actor).accountId,
    creation: {
      async validate(tx, target, time) {
        const row =
          type === 'content.thread'
            ? await readThread.run(tx, { route: target.route, id: target.id })
            : await readPost.run(tx, { route: target.route, id: target.id });
        return (
          row !== null &&
          row.inserted_here === true &&
          inserted.get(tx) !== undefined &&
          row.recorded_transaction_id === inserted.get(tx) &&
          row.author_account_id === account(actor).accountId &&
          typeof row.created_at === 'string' &&
          Date.parse(row.created_at) === Date.parse(authoritativeTimeValue(time))
        );
      },
    } satisfies ResourceCreationPort,
  }));
}
async function appendRevision(
  tx: CommandTransaction,
  value: ContentCommandValue,
  validated: ValidatedContentDocument,
  boardId: string,
  mediaIds: readonly string[],
  transactionId: string,
  time: AuthoritativeTime,
  voteCitation: StoredReviewCitations = null,
) {
  await insertRevision.run(tx, {
    route: route(value.threadId),
    thread_id: value.threadId,
    post_id: value.itemId,
    revision_id: value.revisionId,
    body: Buffer.from(validated.canonicalBytes),
    body_sha256: Buffer.from(validated.sha256, 'hex'),
    search_text: validated.searchText,
    licence: validated.licence,
    subject_ids: validated.subjectIds,
    board_id: boardId,
    media_ids: [...mediaIds],
    vote_citation: voteCitation,
    transaction_id: transactionId,
    at: authoritativeTimeValue(time),
  });
  return validated.subjectIds;
}
const CREATED_EVENT = {
  thread: 'com.rezics.content.thread.created.v1',
  post: 'com.rezics.content.post.created.v1',
  revision: 'com.rezics.content.revision.created.v1',
} as const;

type ThreadIndexEventFields = Readonly<{
  placeId: string;
  kind: 'discussion' | 'review';
  subjectIds: readonly string[];
  activityAt: string;
  previousSubjectIds?: readonly string[];
}>;

function eventActivityAt(time: AuthoritativeTime): string {
  const authoritative = authoritativeTimeValue(time);
  const value = new Date(authoritative);
  if (!Number.isFinite(value.getTime())) throw new TypeError('Invalid authoritative content time');
  const fraction = /\.(\d+)(?=(?:Z|[+-]\d\d(?::?\d\d)?)$)/.exec(authoritative)?.[1] ?? '';
  const microseconds = `${fraction}000000`.slice(0, 6);
  return value.toISOString().replace(/\.\d{3}Z$/, `.${microseconds}Z`);
}

function result<Noun extends keyof typeof CREATED_EVENT>(
  value: ContentCommandValue,
  actor: Actor,
  noun: Noun,
  index: ThreadIndexEventFields,
  firstPublication = false,
) {
  // Pin the revision chosen by this transaction while preserving existing events.
  const { previousSubjectIds: _previous, ...publicationIndex } = index;
  return {
    value,
    events: [
      {
        type: CREATED_EVENT[noun],
        subject: value.itemId,
        data: { ...value, actorId: account(actor).accountId, ...index },
      },
      ...(firstPublication
        ? [
            {
              type: 'com.rezics.content.post.published.v1',
              subject: value.itemId,
              data: { ...value, actorId: account(actor).accountId, ...publicationIndex },
            },
          ]
        : []),
    ],
  };
}

function normalizeCommunityPoll(input: CommunityPollInput): CommunityPollInput {
  const question = input.question.trim();
  if (!question || [...question].length > 500 || input.options.length < 2 || input.options.length > 16)
    throw new InvalidDocumentError();
  const options = input.options.map((option) => {
    if (option.kind === 'text') {
      const label = option.label.trim();
      if (!label || [...label].length > 200) throw new InvalidDocumentError();
      return { kind: 'text' as const, label };
    }
    if (option.kind !== 'subject' || routeOf(option.subjectId) === null) throw new InvalidDocumentError();
    return { kind: 'subject' as const, subjectId: option.subjectId.toLowerCase() };
  });
  const optionKeys = options.map((option) =>
    option.kind === 'subject' ? 'subject:' + option.subjectId : 'text:' + option.label.normalize('NFC'),
  );
  if (new Set(optionKeys).size !== options.length) throw new InvalidDocumentError();
  const end = input.closesAt == null ? null : Date.parse(input.closesAt);
  if (end !== null && !Number.isFinite(end)) throw new InvalidDocumentError();
  return { question, options, closesAt: end === null ? null : new Date(end).toISOString() };
}

function withPrimarySubject<T extends string | null>(subjectId: string, references: readonly T[]) {
  return [subjectId, ...references.filter((id) => id !== subjectId)];
}

export async function createThread(
  dependencies: ContentCommandDependencies,
  actor: Actor,
  input: ThreadCreationInput,
  context: RequestContext,
): Promise<CommandOutcome<ContentCommandValue>> {
  ensureContentGrantTemplates(dependencies.access);
  const author = account(actor);
  const original = request(input);
  const rules = 'rules' in original ? original.rules : undefined;
  const threadKind = 'kind' in original ? (original.kind ?? 'discussion') : 'discussion';
  const subjectPublication = 'placeId' in original ? original : undefined;
  const primarySubject = subjectPublication?.subjectId;
  if (subjectPublication && threadKind === 'review' && !primarySubject)
    throw new InvalidDocumentError('A review must name a subject');
  const scope = subjectPublication ?? (rules && { placeId: rules.realmId, audienceId: undefined });
  const policy = scope
    ? { placeId: scope.placeId, kind: threadKind, ...(scope.audienceId ? { audienceId: scope.audienceId } : {}) }
    : undefined;
  const parameters = policy ? publicationPolicyParameters(policy) : undefined;
  let body: ThreadInput & Readonly<{ mediaIds?: readonly string[] }>;
  if (policy && scope && parameters) {
    const boardId = await readPublicationPolicy(dependencies.pool, policy, context.deadline);
    if (!boardId) throw new ContentNotFoundError();
    if (subjectPublication) {
      const { placeId: _placeId, audienceId: _audienceId, subjectId, subjectIds = [], ...content } = subjectPublication;
      body = { ...content, boardId, subjectIds: subjectId ? withPrimarySubject(subjectId, subjectIds) : subjectIds };
    } else {
      body = {
        title: original.title,
        body: original.body,
        boardId,
        subjectIds: [],
        licence: 'LicenseRef-rezics-terms',
        visibility: 'published',
      };
    }
  } else if ('boardId' in original) {
    body = original;
  } else {
    throw new ContentNotFoundError();
  }
  const board = { route: route(body.boardId), id: body.boardId };
  const direct = scope !== undefined && scope.audienceId === undefined;
  const parent = direct ? { route: route(scope.placeId), id: scope.placeId } : board;
  const target = threadTargetAtRoute(
    dependencies.routeKey,
    author.accountId,
    context.idempotencyKey,
    threadKind === 'review' ? route(author.accountId) : undefined,
  );
  const postTarget = { route: target.route, id: newId(target.route) };
  const value = { threadId: target.id, itemId: postTarget.id, revisionId: newId(target.route) };
  const commandOptions = options(dependencies, actor, target.route, CREATE_THREAD, original, context);
  const inserted = new WeakMap<CommandTransaction, string>();
  const entries = creationEntries(
    actor,
    [
      { resource: target, type: 'content.thread' },
      { resource: postTarget, type: 'content.post' },
    ],
    inserted,
  );
  const slow = boardSlowAdmission(dependencies, actor, context, target.route, commandOptions.receipt);
  let boardCheck: Awaited<ReturnType<typeof accessCheck>>;
  let scopedAudienceRead: Awaited<ReturnType<typeof preparePublicationAudienceRead>> | undefined;
  let threadPlaceId = GLOBAL_CONTEXT;
  const discovery = new WeakMap<AuthoritativeTime, { boardVersion: string; binding: RealmDiscoveryBinding }>();
  const participation = new WeakMap<AuthoritativeTime, RealmParticipationProof>();
  const scopeChecks = new WeakMap<
    AuthoritativeTime,
    {
      realm?: Awaited<ReturnType<typeof accessCheck>>;
      placeWrite?: Awaited<ReturnType<typeof accessCheck>>;
      manageRealm?: Awaited<ReturnType<typeof accessCheck>>;
      subject?: Awaited<ReturnType<typeof prepareThreadSubjectReferences>>;
    }
  >();
  let poll: CommunityPollInput | undefined;
  const pollSubjects = new WeakMap<AuthoritativeTime, Awaited<ReturnType<typeof prepareThreadSubjectReferences>>>();
  const base = parentCreationAuthorization({
    access: dependencies.access,
    actor,
    action: 'thread:create',
    parent: {
      resource: parent,
      async validate(client, time) {
        const partition = await readPartition(client, partitionOf(board.route));
        if (!partition || partition.writeState === 'moved') throw new ContentNotFoundError();
        const row = await readBoard.run(client, { route: board.route, id: board.id });
        if (
          !row ||
          row.visibility === 'taken_down' ||
          (!direct && row.visibility !== 'published' && !(await boardCheck(client, time)))
        )
          throw new ContentNotFoundError();
        if (
          scope?.audienceId &&
          (!scopedAudienceRead || !(await scopedAudienceRead(client, board.id, row.visibility === 'published')))
        )
          throw new ContentNotFoundError();
        const current = await mediaParentBoard(client, board.id);
        if (scope) {
          const checks = scopeChecks.get(time);
          if (
            !checks ||
            (current.realm_id ?? GLOBAL_CONTEXT) !== scope.placeId ||
            (await readPublicationPolicyRow.run(client, parameters!))?.board_id !== board.id ||
            (checks.realm && !(await allowRealmRead(checks.realm, client, time))) ||
            (!checks.realm && !(await readGlobalContext.run(client, { route: 0, context_id: GLOBAL_CONTEXT })))
          )
            throw new ContentNotFoundError();
          if (checks.placeWrite && !(await checks.placeWrite(client, time))) throw new ContentForbiddenError();
          if (rules && (!checks.manageRealm || !(await checks.manageRealm(client, time))))
            throw new ContentForbiddenError();
        }
        threadPlaceId = current.realm_id ?? GLOBAL_CONTEXT;
        const qualified = discovery.get(time);
        if (
          qualified &&
          (current.realm_id !== qualified.binding.realmId ||
            row.visibility !== 'published' ||
            row.security_revision !== qualified.boardVersion)
        )
          discovery.delete(time);
        // board_identity makes purpose immutable, so this validation cannot race a purpose change.
        if ((current.purpose === 'reviews') !== (threadKind === 'review')) throw new InvalidDocumentError();
        if (dependencies.realmParticipation && !realmParticipationMatches(participation.get(time), current.realm_id))
          throw new ContentForbiddenError();
        return true;
      },
    },
    context: {
      pool: dependencies.pool,
      deadline: context.deadline,
      resource: target,
      creation: entries[0]!.creation,
      manifest: createResourceCreationManifest(entries),
    },
  });
  const makeAuthorization = (admitSlowMode: boolean): CommandAuthorization => {
    const actionCheck = commandActionCheck(dependencies, actor, base, context.deadline);
    return {
      ...base,
      async prepare(attempt) {
        if (scope) {
          const place = { route: route(scope.placeId), id: scope.placeId };
          const accessContext = commandAccessContext({ pool: dependencies.pool, deadline: context.deadline }, attempt);
          const realm =
            scope.placeId === GLOBAL_CONTEXT
              ? undefined
              : await accessCheck(
                  dependencies.access,
                  actor,
                  'realm:read',
                  { ...place, eligibility: realmReadEligibility(place) },
                  accessContext,
                );
          const placeWrite = direct
            ? undefined
            : await accessCheck(dependencies.access, actor, 'thread:create', place, accessContext);
          const manageRealm = rules
            ? await accessCheck(dependencies.access, actor, 'realm:manage', place, accessContext)
            : undefined;
          const subject = primarySubject
            ? await prepareThreadSubjectReferences(
                dependencies,
                actor,
                [primarySubject],
                context.deadline,
                attempt,
              )
            : undefined;
          scopeChecks.set(attempt.time, {
            ...(realm ? { realm } : {}),
            ...(placeWrite ? { placeWrite } : {}),
            ...(manageRealm ? { manageRealm } : {}),
            ...(subject ? { subject } : {}),
          });
        }
        if (!direct)
          boardCheck = await accessCheck(dependencies.access, actor, 'board:read', board, {
            pool: dependencies.pool,
            deadline: context.deadline,
          });
        if (scope?.audienceId)
          scopedAudienceRead = await preparePublicationAudienceRead(
            dependencies.access,
            actor,
            dependencies.pool,
            context.deadline,
          );
        if (dependencies.realmParticipation) {
          const current = await mediaParentSnapshot(
            dependencies.pool,
            board.route,
            context.deadline,
            async (client) => {
              try {
                return await mediaParentBoard(client, board.id);
              } catch (error) {
                if (error instanceof GrantDeniedError) throw new ContentNotFoundError();
                throw error;
              }
            },
          );
          const proof = await prepareContentParticipation(
            dependencies,
            actor,
            current.realm_id,
            attempt.time,
            context.deadline,
          );
          if (!proof.allowed) throw new ContentForbiddenError();
          participation.set(attempt.time, proof);
        }
        if (threadKind === 'discussion' && body.visibility === 'published') {
          const original = await mediaParentSnapshot(dependencies.pool, board.route, context.deadline, (client) =>
            readDiscoveryBoard.run(client, {
              route: board.route,
              board_id: board.id,
              at: authoritativeTimeValue(attempt.time),
            }),
          );
          if (original && original.realm_id !== null) {
            const binding = await prepareRealmDiscoverySource(
              dependencies,
              original.realm_id,
              attempt.time,
              context.deadline,
            );
            if (binding) discovery.set(attempt.time, { boardVersion: original.security_revision, binding });
          }
        }
        const evidence = await base.prepare!(attempt);
        await actionCheck.prepare(attempt);
        if (admitSlowMode) {
          await slow.prepare(body.boardId, attempt.time);
          if (poll) {
            const ids = poll.options.flatMap((option) => (option.kind === 'subject' ? [option.subjectId] : []));
            if (ids.length)
              pollSubjects.set(
                attempt.time,
                await prepareThreadSubjectReferences(dependencies, actor, ids, context.deadline, attempt),
              );
          }
        }
        return evidence;
      },
      async authorize(tx, attempt, evidence) {
        await actionCheck.authorize(tx, attempt);
        const decision = await base.authorize(tx, attempt, evidence);
        if (primarySubject && !(await scopeChecks.get(attempt.time)?.subject?.(tx, attempt.time)))
          throw new ContentNotFoundError();
        return decision;
      },
    };
  };
  const preflightAuthorization = makeAuthorization(false);
  const authorization = makeAuthorization(true);
  try {
    const replay = await probeSlowModeReplay(dependencies.pool, commandOptions, preflightAuthorization);
    if (replay) return replay;
    if (body.poll !== undefined) {
      if (threadKind !== 'discussion' || body.visibility === 'draft') throw new InvalidDocumentError();
      poll = normalizeCommunityPoll(body.poll);
    }
    const citations = proposedReviewCitations(body);
    if (threadKind === 'review') await requireReviewQuestions(dependencies, author, citations, context.deadline);
    const outcome = await runCommand(dependencies.pool, { ...commandOptions, authorization }, async (tx, command) => {
      slow.assertAllowed(command.time);
      if (
        typeof body.title !== 'string' ||
        body.title.trim().length === 0 ||
        (body.visibility !== 'published' && body.visibility !== 'draft' && body.visibility !== 'protected') ||
        (threadKind !== 'discussion' && threadKind !== 'review')
      )
        throw new InvalidDocumentError();
      const isReview = threadKind === 'review';
      if (isReview && (body.subjectIds.length !== 1 || routeOf(body.subjectIds[0]!) === null))
        throw new InvalidDocumentError('A review must name exactly one subject');
      if (!isReview && (body.voteCitation !== undefined || body.voteCitations !== undefined))
        throw new InvalidDocumentError();
      // Validate the entire opening before inserting either member of the
      // deferred thread/post cycle. Keep validation after authorized replay.
      const validated = document(body.body, body.licence, body.subjectIds);
      if (rules) {
        const realmRoute = route(rules.realmId);
        const current = await readRealmHead.run(await partitionReadClient(tx, partitionOf(realmRoute)), {
          route: realmRoute,
          id: rules.realmId,
          at: authoritativeTimeValue(command.time),
        });
        if (current?.head_revision_id !== rules.expectedHead) throw new RevisionPreconditionError();
        if (validated.snapshot.profile !== 'text' || validated.canonicalBytes.byteLength > 64 * 1024)
          throw new InvalidDocumentError('Community rules require a text document of at most 64 KiB');
      }
      const citation = isReview
        ? await currentReviewCitations(tx, author.accountId, body.subjectIds[0]!, citations)
        : null;
      const mediaIds = mediaReferences(body.mediaIds === undefined ? [] : body.mediaIds, target.route);
      const at = authoritativeTimeValue(command.time);
      if (poll) {
        const verify = pollSubjects.get(command.time);
        if (
          (poll.closesAt && Date.parse(poll.closesAt) <= Date.parse(at)) ||
          (verify && !(await verify(tx, command.time)))
        )
          throw new InvalidDocumentError();
      }
      await insertThread.run(tx, {
        route: target.route,
        thread_id: value.threadId,
        author_id: author.accountId,
        board_id: body.boardId,
        publication_place_id: threadPlaceId,
        publication_audience_id: direct ? null : body.boardId,
        kind: threadKind,
        review_subject_id: isReview ? body.subjectIds[0]! : null,
        discussion_subject_id: isReview ? null : (subjectPublication?.subjectId ?? null),
        title: body.title,
        visibility: body.visibility,
        transaction_id: command.transactionId,
        first_post_id: value.itemId,
        at,
      });
      await insertPost.run(tx, {
        route: target.route,
        thread_id: value.threadId,
        post_id: value.itemId,
        parent_id: null,
        author_id: author.accountId,
        revision_id: value.revisionId,
        visibility: body.visibility,
        transaction_id: command.transactionId,
        at,
      });
      const subjectIds = await appendRevision(
        tx,
        value,
        validated,
        body.boardId,
        mediaIds,
        command.transactionId,
        command.time,
        citation,
      );
      if (poll) await insertCommunityPoll(tx, target.route, value.threadId, poll);
      inserted.set(tx, command.transactionId);
      for (const entry of entries) await initializeResourceGrants(tx, entry);
      if (mediaIds.length)
        await claimMedia(tx, {
          mediaIds,
          containerId: value.threadId,
          author,
          itemId: value.itemId,
          revisionId: value.revisionId,
          boardId: body.boardId,
          ...(subjectPublication ? { publication: subjectPublication } : {}),
        });
      await slow.claim(tx, command.time, {
        targetPostId: value.itemId,
        revisionId: value.revisionId,
        transactionId: command.transactionId,
        postedAt: at,
      });
      const created = result(
        value,
        actor,
        'thread',
        {
          placeId: threadPlaceId,
          kind: threadKind,
          subjectIds,
          activityAt: eventActivityAt(command.time),
        },
        body.visibility === 'published',
      );
      const qualified = discovery.get(command.time);
      const deltas = qualified
        ? await appendDiscoveryStart(tx, {
            threadId: value.threadId,
            boardId: body.boardId,
            binding: qualified.binding,
            time: command.time,
          })
        : [];
      return { value: created.value, events: [...created.events, ...deltas] };
    });
    try {
      await slow.finish(outcome);
    } catch {
      // Registered Content recovery finalizes the committed ticket after transient board-home failure.
    }
    return outcome;
  } catch (error) {
    try {
      await slow.recoverLatest();
    } catch {
      throw new BoardSlowAdmissionUnavailableError();
    }
    if (postgresConstraint(error) === 'thread_one_live_review_idx')
      throw new ReviewConflictError(body.boardId, body.subjectIds[0]);
    throw error;
  }
}

export async function createPost(
  dependencies: ContentCommandDependencies,
  actor: Actor,
  input: PostInput,
  context: RequestContext,
): Promise<CommandOutcome<ContentCommandValue>> {
  ensureContentGrantTemplates(dependencies.access);
  const author = account(actor);
  const body = request(input);
  const r = route(body.threadId);
  const target = { route: r, id: newId(r) };
  const value = { threadId: body.threadId, itemId: target.id, revisionId: newId(r) };
  const commandOptions = options(dependencies, actor, r, CREATE_POST, body, context);
  const container = containerAuthorization(
    dependencies,
    actor,
    body.threadId,
    body.parentId ?? null,
    context,
    false,
    commandOptions.receipt,
    true,
  );
  const inserted = new WeakMap<CommandTransaction, string>();
  const entries = creationEntries(actor, [{ resource: target, type: 'content.post' }], inserted);
  const baseAuthorization = parentCreationAuthorization({
    access: dependencies.access,
    actor,
    action: 'post:create',
    parent: { resource: container.resource, validate: container.validate },
    context: {
      pool: dependencies.pool,
      deadline: context.deadline,
      resource: target,
      creation: entries[0]!.creation,
      manifest: createResourceCreationManifest(entries),
    },
  });
  const preflightAuthorization = container.wrap(baseAuthorization, false);
  const authorization = container.wrap(baseAuthorization, true);
  try {
    const replay = await probeSlowModeReplay(dependencies.pool, commandOptions, preflightAuthorization);
    if (replay) return replay;
    const outcome = await runCommand(dependencies.pool, { ...commandOptions, authorization }, async (tx, command) => {
      container.slow.assertAllowed(command.time);
      if (container.current.posts.some((row) => erasedRow(row))) throw new ContentNotFoundError();
      if (
        body.visibility !== undefined &&
        body.visibility !== 'published' &&
        body.visibility !== 'draft' &&
        body.visibility !== 'protected'
      )
        throw new InvalidDocumentError();
      const visibility = body.visibility ?? 'published';
      const root = container.current.thread;
      if (body.boardId !== undefined && body.boardId !== root.board_id)
        throw new InvalidDocumentError('Board mismatch');
      const firstPost = await post(tx, root.first_post_id!, body.threadId);
      const mediaIds = mediaReferences(body.mediaIds === undefined ? [] : body.mediaIds, r);
      const validated = document(
        body.body,
        body.licence,
        body.subjectIds === undefined ? firstPost.subject_ids : body.subjectIds,
      );
      await insertPost.run(tx, {
        route: r,
        thread_id: value.threadId,
        post_id: value.itemId,
        parent_id: body.parentId ?? null,
        author_id: author.accountId,
        revision_id: value.revisionId,
        visibility,
        transaction_id: command.transactionId,
        at: authoritativeTimeValue(command.time),
      });
      await appendRevision(tx, value, validated, root.board_id, mediaIds, command.transactionId, command.time);
      inserted.set(tx, command.transactionId);
      await initializeResourceGrants(tx, entries[0]!);
      if (mediaIds.length)
        await claimMedia(tx, {
          mediaIds,
          containerId: body.threadId,
          author,
          itemId: value.itemId,
          revisionId: value.revisionId,
        });
      await container.slow.claim(tx, command.time, {
        targetPostId: value.itemId,
        revisionId: value.revisionId,
        transactionId: command.transactionId,
        postedAt: authoritativeTimeValue(command.time),
      });
      return result(
        value,
        actor,
        'post',
        {
          placeId: container.placeId,
          kind: container.current.thread.kind,
          subjectIds: storedSubjectIds(firstPost.subject_ids),
          activityAt: eventActivityAt(command.time),
        },
        visibility === 'published',
      );
    });
    try {
      await container.slow.finish(outcome);
    } catch {
      // Registered Content recovery finalizes the committed ticket after transient board-home failure.
    }
    return outcome;
  } catch (error) {
    try {
      await container.slow.recoverLatest();
    } catch {
      throw new BoardSlowAdmissionUnavailableError();
    }
    throw error;
  }
}

/** The ordinary Post command already admits the owning draft and its container.
 * Resolve all three exact bodies in that command's serializable snapshot. */
async function reapplySelectedBlock(
  tx: CommandTransaction,
  input: PostBlockRevisionInput,
  headRevisionId: string,
  mediaIds: readonly string[],
) {
  const { threadId, itemId } = input;
  const { baseRevisionId, sourceRevisionId, blockId } = input.block;
  const r = route(threadId);
  async function readBody(revisionId: string) {
    if (routeOf(revisionId) !== r) throw new ContentNotFoundError();
    const [row] = await readRevision.run(tx, {
      route: r,
      thread_id: threadId,
      post_id: itemId,
      revision_id: revisionId,
    });
    if (row?.availability !== 'available' || !row.body || row.revision_restriction !== null)
      throw new ContentNotFoundError();
    const body = parseStoredDocument(Buffer.from(row.body).toString('utf8'));
    if (!body) throw new ContentNotFoundError();
    return body;
  }

  const base = await readBody(baseRevisionId);
  const source = baseRevisionId === sourceRevisionId ? base : await readBody(sourceRevisionId);
  const current =
    headRevisionId === baseRevisionId
      ? base
      : headRevisionId === sourceRevisionId
        ? source
        : await readBody(headRevisionId);
  const original = base.doc.content?.find((block) => block.attrs?.id === blockId);
  const replacement = source.doc.content?.find((block) => block.attrs?.id === blockId);
  const currentBlocks = current.doc.content ?? [];
  const index = currentBlocks.findIndex((block) => block.attrs?.id === blockId);
  if (!original || !replacement || index < 0) throw new RevisionPreconditionError();
  const expected = canonicalize(original);
  if (canonicalize(currentBlocks[index]) !== expected || canonicalize(replacement) === expected)
    throw new RevisionPreconditionError();
  // A body-only revision cannot bring back an attachment absent from the current draft.
  for (const mediaId of documentPhotoAlts(replacement, true).keys())
    if (!mediaIds.includes(mediaId)) throw new MediaUnavailableError();

  const content = currentBlocks.slice();
  content[index] = replacement;
  return { ...current, doc: { ...current.doc, content } };
}

export function revisePost(
  dependencies: ContentCommandDependencies,
  actor: Actor,
  input: RevisionInput,
  context: RequestContext,
): Promise<CommandOutcome<ContentCommandValue>> {
  return writePostRevision(dependencies, actor, input, context);
}

export function reapplyPostBlock(
  dependencies: ContentCommandDependencies,
  actor: Actor,
  input: PostBlockRevisionInput,
  context: RequestContext,
): Promise<CommandOutcome<ContentCommandValue>> {
  return writePostRevision(dependencies, actor, input, context);
}

async function writePostRevision(
  dependencies: ContentCommandDependencies,
  actor: Actor,
  input: RevisionInput | PostBlockRevisionInput,
  context: RequestContext,
): Promise<CommandOutcome<ContentCommandValue>> {
  const author = account(actor);
  const body = request('block' in input ? input : { ...input, expectedRevisionId: input.expectedRevisionId ?? null });
  const revision: Omit<RevisionInput, 'threadId' | 'itemId' | 'body'> = 'block' in body ? {} : body;
  const r = route(body.threadId);
  const value = { threadId: body.threadId, itemId: body.itemId, revisionId: newId(r) };
  const commandOptions = options(dependencies, actor, r, REVISE_POST, body, context);
  const container = containerAuthorization(
    dependencies,
    actor,
    body.threadId,
    body.itemId,
    context,
    true,
    commandOptions.receipt,
  );
  const baseAuthorization = resourceAuthorization({
    access: dependencies.access,
    actor,
    action: 'post:revise',
    anchor: { resource: container.resource, validate: container.validate },
    context: { pool: dependencies.pool, deadline: context.deadline, partition: partitionOf(r) },
  });
  const preflightAuthorization = container.wrap(baseAuthorization, false);
  const authorization = container.wrap(baseAuthorization, true);
  try {
    const replay = await probeSlowModeReplay(dependencies.pool, commandOptions, preflightAuthorization);
    if (replay) return replay;
    const citations = proposedReviewCitations(revision);
    await requireReviewQuestions(dependencies, author, citations, context.deadline);
    const outcome = await runCommand(dependencies.pool, { ...commandOptions, authorization }, async (tx, command) => {
      container.slow.assertAllowed(command.time);
      const previous = container.current.posts[0]!;
      const threadSecurityRevision = container.current.thread.security_revision;
      if (previous.security_revision === null || threadSecurityRevision === null) throw new ContentNotFoundError();
      // A fresh key cannot revise an erased post or any erased ancestor. Replay
      // never enters this body. updateHead also refuses to advance an erased head.
      if (container.current.posts.some((row) => erasedRow(row))) throw new ContentNotFoundError();
      if ('block' in body && previous.visibility !== 'draft') throw new RevisionPreconditionError();
      if (revision.visibility !== undefined && revision.visibility !== 'published' && revision.visibility !== 'draft')
        throw new InvalidDocumentError();
      const visibility = revision.visibility ?? previous.visibility;
      if (visibility !== previous.visibility && !(previous.visibility === 'draft' && visibility === 'published'))
        throw new InvalidDocumentError('Only draft-to-published visibility changes are allowed');
      const firstPublication = previous.visibility === 'draft' && visibility === 'published';
      const expectedRevisionId = revision.expectedRevisionId ?? null;
      if (expectedRevisionId !== null && expectedRevisionId !== previous.head_revision_id)
        throw new RevisionPreconditionError();
      if (revision.boardId !== undefined && revision.boardId !== container.current.thread.board_id)
        throw new InvalidDocumentError('Board mismatch');
      const mediaIds = mediaReferences(revision.mediaIds === undefined ? previous.media_ids : revision.mediaIds, r);
      const isFirstPost = value.itemId === container.current.thread.first_post_id;
      const previousSubjectIds = storedSubjectIds(previous.subject_ids);
      if (revision.title !== undefined) {
        if (!isFirstPost) throw new InvalidDocumentError('Only an opening revision may change the thread title');
        if (
          typeof revision.title !== 'string' ||
          revision.title.trim().length === 0 ||
          [...revision.title].length > 1024
        )
          throw new InvalidDocumentError('Invalid thread title');
        if (container.current.thread.kind === 'discussion' && expectedRevisionId === null)
          throw new RevisionPreconditionError();
      }
      if (
        (revision.voteCitation !== undefined || revision.voteCitations !== undefined) &&
        (container.current.thread.kind !== 'review' || !isFirstPost)
      )
        throw new InvalidDocumentError();
      const submittedReferences = revision.subjectIds ?? previous.subject_ids;
      const primarySubject = isFirstPost ? container.current.thread.discussion_subject_id : null;
      const revisedSubjectIdsInput = primarySubject
        ? withPrimarySubject(primarySubject, submittedReferences)
        : submittedReferences;
      if (
        container.current.thread.kind === 'review' &&
        isFirstPost &&
        (revisedSubjectIdsInput.length !== 1 ||
          revisedSubjectIdsInput[0] !== container.current.thread.review_subject_id)
      )
        throw new InvalidDocumentError('A review must retain exactly its target subject');
      const previousCitations = previous.vote_citation as StoredReviewCitations;
      let currentCitation = previousCitations;
      if (revision.voteCitation !== undefined || revision.voteCitations !== undefined) {
        if (previous.author_account_id !== author.accountId)
          throw new InvalidDocumentError('Only the author can select review ratings');
        currentCitation = await currentReviewCitations(
          tx,
          author.accountId,
          container.current.thread.review_subject_id!,
          citations,
          Array.isArray(previousCitations) ? previousCitations : previousCitations ? [previousCitations] : [],
        );
      }
      const revisedBody =
        'block' in body ? await reapplySelectedBlock(tx, body, previous.head_revision_id, mediaIds) : body.body;
      const revisedSubjectIds = await appendRevision(
        tx,
        value,
        document(
          revisedBody,
          revision.licence === undefined ? previous.licence : revision.licence,
          revisedSubjectIdsInput,
        ),
        revision.boardId === undefined ? previous.board_id : revision.boardId,
        mediaIds,
        command.transactionId,
        command.time,
        currentCitation,
      );
      if (
        revision.subjectIds !== undefined &&
        (revisedSubjectIds.length !== previousSubjectIds.length ||
          revisedSubjectIds.some((id, index) => id !== previousSubjectIds[index]))
      ) {
        // The revision insert acquires the authority-home lock before we lock the publication pointer.
        const catalogue = await hostedCatalogue(tx, value.itemId, true);
        if (
          catalogue &&
          (!isFirstPost ||
            catalogue.thread_id !== value.threadId ||
            catalogue.publication_id !== null ||
            expectedRevisionId === null ||
            previous.visibility !== 'draft' ||
            container.current.thread.visibility !== 'draft' ||
            visibility !== 'draft')
        )
          throw new RevisionPreconditionError();
      }
      const changed = await updateHead.run(tx, {
        route: r,
        thread_id: value.threadId,
        post_id: value.itemId,
        author_id: author.accountId,
        revision_id: value.revisionId,
        previous_revision_id: previous.head_revision_id,
        visibility,
        previous_visibility: previous.visibility,
        security_revision: previous.security_revision,
      });
      if (!changed) throw new ContentNotFoundError();
      if (firstPublication && isFirstPost) {
        const published = await publishOpeningThread.run(tx, {
          route: r,
          thread_id: value.threadId,
          post_id: value.itemId,
          author_id: author.accountId,
          security_revision: threadSecurityRevision,
        });
        if (!published) throw new ContentNotFoundError();
      }
      if (mediaIds.length)
        await claimMedia(tx, {
          mediaIds,
          containerId: body.threadId,
          author,
          itemId: value.itemId,
          revisionId: value.revisionId,
        });
      if (revision.title !== undefined) {
        const title = await tx.query(
          `UPDATE content.thread SET title=$6,security_revision=security_revision+1
           WHERE route=$1 AND thread_id=$2 AND first_post_id=$3 AND author_account_id=$4
             AND security_revision=$5::bigint AND availability='available' AND kind IN ('discussion','review')
           RETURNING thread_id`,
          [
            r,
            value.threadId,
            value.itemId,
            author.accountId,
            (BigInt(threadSecurityRevision) + (firstPublication ? 1n : 0n)).toString(),
            revision.title,
          ],
        );
        if (title.rowCount !== 1) throw new ContentNotFoundError();
      }
      const indexSubjectIds = isFirstPost
        ? revisedSubjectIds
        : storedSubjectIds((await post(tx, container.current.thread.first_post_id!, value.threadId)).subject_ids);
      await container.slow.claim(tx, command.time, {
        targetPostId: value.itemId,
        revisionId: value.revisionId,
        transactionId: command.transactionId,
        postedAt: authoritativeTimeValue(command.time),
      });
      return result(
        value,
        actor,
        'revision',
        {
          placeId: container.placeId,
          kind: container.current.thread.kind,
          subjectIds: indexSubjectIds,
          activityAt: eventActivityAt(command.time),
          ...(isFirstPost ? { previousSubjectIds } : {}),
        },
        firstPublication,
      );
    });
    try {
      await container.slow.finish(outcome);
    } catch {
      // Registered Content recovery finalizes the committed ticket after transient board-home failure.
    }
    return outcome;
  } catch (error) {
    try {
      await container.slow.recoverLatest();
    } catch {
      throw new BoardSlowAdmissionUnavailableError();
    }
    throw error;
  }
}
