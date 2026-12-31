import type { InteractivePresentation } from '@rezics/operations/interactive-post';
import { authorGates, readGates, prepareInteractiveGates, requireInteractiveGates } from './interactive/gates.ts';
import { claimPresentation } from './interactive/publication.ts';
import { declareContentHistory } from './erasure-history.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import {
  ContentNotFoundError,
  ContentUndisclosedError,
  ContentForbiddenError,
  RevisionPreconditionError,
  ReviewConflictError,
} from './command-errors.ts';
import { prepareRealmDiscoverySource, type RealmDiscoveryBinding } from '../community/discovery-qualification.ts';
import { appendDiscoveryStart } from './discovery.ts';
import { ficTitle, type FicAttachment } from '@rezics/operations/fic-post';
import { admitFicPost, ficSourceAvailable } from './fic-post.ts';
import readDiscoveryBoard from './discovery-board.sql';
import { createHash, createHmac } from 'node:crypto';
import canonicalize from 'canonicalize';
import { documentPhotoAlts, documentTextWithoutSpoilers, parseStoredDocument } from '@rezics/document';
import type { Pool } from 'pg';
import { GrantDeniedError } from '../access/contract/index.ts';
import { ProblemError } from '../http/problem-error.ts';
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
import { readActiveRealmHead } from '../community/active-realm-head.ts';
import membershipHistory from '../community/membership-history.sql';
import { readPartition } from '../partition/partition.ts';
import { withConnection } from '../database/pool.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { anchorRoute, newId, partitionOf, routeOf } from '../route/route.ts';
import { isStoredRatingUnit } from '../rating/question-scale.ts';
import { automaticReviewTags, requireReviewTags } from './review-tags.ts';
import { MAX_REVIEW_CITATIONS, type StoredReviewCitations } from './review-citations.ts';
import { readVisibleRatingQuestion } from '../rating/index.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import { checkReviewCitationScale } from '../rating/review-citation.ts';
import {
  discoveryText,
  InvalidDocumentError,
  validateContentDocument,
  type ValidatedContentDocument,
} from './document.ts';
import {
  publicationSelector,
  publicDiscussionPlace,
  requirePublicDiscussionPlace,
  requireUnattachedDocument,
} from './delegated-publication.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import { readGlobalContext } from '../semantic/global-context-read.ts';
import { hostedCatalogue } from './hosted-chapters-store.ts';
import { insertCommunityPoll, type CommunityPollInput } from './community-poll-store.ts';
import { indexPostVideos } from './video/post-index.ts';
import { prepareThreadSubjectReferences } from './thread-subject-references.ts';
import { claimMedia, InvalidMediaClaimError, MediaUnavailableError } from './media.ts';
import { mediaParentSnapshot, realmParticipationMatches, type RealmParticipationProof } from './media-parent.ts';
import type {
  ContentCommandValue,
  PostBlockRevisionInput,
  PostInput,
  RequestContext,
  RevisionInput,
  ReviewVoteCitation,
  ThreadInput,
} from './model.ts';
import { enrollContribution } from './external-contribution.ts';
import {
  moveContributionOwner,
  resolveExternalContributionSource,
  requireLinkedContributionSource,
} from './access-port.ts';
import contributionSource from './external-contribution-source.sql';
import claimSource from './external-contribution-claim.sql';
import claimPost from './external-contribution-post.sql';
import claimThread from './external-contribution-thread.sql';
import readBoard from './read-board.sql';
import readPublicationPolicyRow from './read-publication-policy.sql';
import {
  classificationEvent,
  prepareOpeningClassification,
  requireUnclassifiedOpening,
} from './classification-publication.ts';
import { classificationRealm } from './classification-evidence.ts';
import { publicationPolicyParameters, readPublicationPolicy } from './publication-policy.ts';
import { requireOpeningReview, requireReplyReview } from './publication-precondition.ts';
import readThread from './read-thread.sql';
import { publishTranslation, reviseOriginal, type PostLanguages, type PostTranslation } from './post-languages.ts';
import readPost from './read-post.sql';
import readRevision from './read-revision.sql';
import insertThread from './create-thread.sql';
import insertPost from './create-post.sql';
import insertRevision from './create-revision.sql';
import updateHead from './update-head.sql';
import publishOpeningThread from './publish-opening-thread.sql';
import reviseOpeningTitle from './revise-opening-title.sql';
import readReviewVote from './read-review-vote.sql';
import { BoardSlowAdmissionUnavailableError, boardSlowAdmission } from './board-slow.ts';

export type { ReviewVoteCitation } from './model.ts';

export { DocumentTooLargeError, InvalidDocumentError } from './document.ts';
export type ContentCommandDependencies = Readonly<{
  tokens?: import('../tokens/seal.ts').KeyRing;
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
type ThreadCreationInput = (ThreadInput & Readonly<{ mediaIds?: readonly string[] }>) | RealmRulesOpening;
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

export {
  ContentNotFoundError,
  ContentUndisclosedError,
  ContentForbiddenError,
  RevisionPreconditionError,
  ReviewConflictError,
} from './command-errors.ts';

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
  const scale = await checkReviewCitationScale(tx, citation.questionId, citation.units);
  if (scale === 'unavailable') throw new InvalidDocumentError('Vote citation question is unavailable');
  if (scale === 'outside') throw new InvalidDocumentError('Vote citation is outside its question scale');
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
  concealDepartedMember = false,
  delegatedPlaceId?: string,
  claiming = false,
  interactiveWrite = false,
) {
  const r = route(threadId);
  const resource = { route: r, id: revising ? itemId! : threadId };
  let prepared: Chain;
  let current: Chain;
  let checks: Awaited<ReturnType<typeof accessCheck>>[] = [];
  let realmRead: Awaited<ReturnType<typeof accessCheck>> | undefined;
  let videoRead: Awaited<ReturnType<typeof prepareThreadSubjectReferences>> | undefined;
  const participation = new WeakMap<AuthoritativeTime, RealmParticipationProof>();
  const pilot = new WeakMap<AuthoritativeTime, Awaited<ReturnType<typeof prepareInteractiveGates>>>();
  let currentPlaceId = GLOBAL_CONTEXT;
  const limit = revising || claiming ? 33 : 32;
  // A non-author never held a revise receipt. Keep today's not_found ahead of
  // the authorship denial. The author's fresh key is refused in the body so an
  // exact replay can pass authorization and return its receipt.
  function concealUnavailableRevise(value: Chain): void {
    if (!revising || value.posts[0]?.author_account_id === account(actor).accountId) return;
    if (value.thread.visibility === 'draft' || value.posts.some((row) => erasedRow(row) || row.visibility === 'draft'))
      throw new ContentNotFoundError();
  }
  async function validate(client: AccessClient, time: AuthoritativeTime) {
    current = await chain(client, threadId, itemId, limit);
    if (!sameChain(prepared, current)) throw new ContentNotFoundError();
    if (current.thread.interactive_pilot) {
      if (delegatedPlaceId !== undefined || claiming) throw new ContentNotFoundError();
      const gate = pilot.get(time);
      if (!gate) throw new ContentNotFoundError();
      await gate(client);
    } else if (interactiveWrite) throw new ContentNotFoundError();
    concealUnavailableRevise(current);
    if (current.thread.video_comment && !(await videoRead?.(client, time))) throw new ContentNotFoundError();
    currentPlaceId = current.thread.publication_place_id;
    if (delegatedPlaceId !== undefined) {
      const ancestors = current.posts.map((row) => row.post_id);
      if (
        currentPlaceId !== delegatedPlaceId ||
        (await publicDiscussionPlace(client, r, threadId, ancestors)) !== delegatedPlaceId
      )
        throw new ContentNotFoundError();
      await requirePublicDiscussionPlace(client, currentPlaceId, current.thread.board_id, time);
    }
    const realmId = currentPlaceId === GLOBAL_CONTEXT ? null : currentPlaceId;
    if (realmId && (!realmRead || !(await allowRealmRead(realmRead, client, time)))) throw new ContentNotFoundError();
    if (dependencies.realmParticipation && !realmParticipationMatches(participation.get(time), realmId))
      throw new ContentForbiddenError();
    if (revising && current.posts[0]?.author_account_id !== account(actor).accountId) throw new ContentForbiddenError();
    for (const check of checks) if (!(await check(client, time))) throw new ContentNotFoundError();
    return true;
  }
  return {
    resource,
    validate,
    get current() {
      return current;
    },
    get placeId() {
      return currentPlaceId;
    },
    wrap(
      base: CommandAuthorization,
      admission?: ReturnType<typeof boardSlowAdmission>,
      onPrepared?: (source: Chain, attempt: CommandAttempt) => Promise<void>,
      onAuthorized?: (tx: CommandTransaction, attempt: CommandAttempt) => Promise<void>,
    ): CommandAuthorization {
      const actionCheck = commandActionCheck(dependencies, actor, base, context.deadline);
      return {
        ...base,
        async prepare(attempt) {
          prepared = await mediaParentSnapshot(dependencies.pool, r, context.deadline, (client) =>
            chain(client, threadId, itemId, limit),
          );
          if (prepared.thread.interactive_pilot) {
            await requireInteractiveGates(
              dependencies,
              account(actor),
              readGates,
              context.deadline,
              attempt.time,
              undefined,
              true,
            );
            pilot.set(
              attempt.time,
              await prepareInteractiveGates(
                dependencies,
                account(actor),
                interactiveWrite || (revising && prepared.posts[0]?.has_presentation) ? authorGates : readGates,
                context.deadline,
                attempt.time,
                true,
              ),
            );
          }
          concealUnavailableRevise(prepared);
          if (revising && prepared.posts[0]?.author_account_id !== account(actor).accountId)
            throw new ContentForbiddenError();
          checks = [];
          videoRead = prepared.thread.video_comment
            ? await prepareThreadSubjectReferences(
                dependencies,
                actor,
                [prepared.thread.discussion_subject_id!],
                context.deadline,
                attempt,
                'rezics:VideoWork',
              )
            : undefined;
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
          if (admission)
            await admission.prepare(prepared.thread.board_id, prepared.thread.publication_place_id!, attempt.time);
          await onPrepared?.(prepared, attempt);
          return evidence;
        },
        async authorize(tx, attempt, evidence) {
          await actionCheck.authorize(tx, attempt);
          const mode = await base.authorize(tx, attempt, evidence);
          // Recheck the sole mutation partition in its serializable transaction,
          // before the receipt seam, including for replay.
          await validate(tx, attempt.time);
          await onAuthorized?.(tx, attempt);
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
): CommandAuthorization {
  account(actor);
  const container = containerAuthorization(dependencies, actor, threadId, postId, context, true);
  const base = container.wrap(
    resourceAuthorization({
      access: dependencies.access,
      actor,
      action: 'post:revise',
      anchor: { resource: container.resource, validate: container.validate },
      context: { pool: dependencies.pool, deadline: context.deadline, partition: partitionOf(route(postId)) },
    }),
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
  authorId: string,
  publishedByDelegate: boolean,
  resources: readonly { resource: Resource; type: 'content.thread' | 'content.post' }[],
  inserted: WeakMap<CommandTransaction, string>,
): ResourceCreationEntry[] {
  return resources.map(({ resource, type }) => ({
    resource,
    type,
    creator: authorId,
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
          row.author_account_id === authorId &&
          row.published_by_delegate === publishedByDelegate &&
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
  fic: FicAttachment | undefined,
  presentation: InteractivePresentation | null,
  voteCitation: StoredReviewCitations = null,
  reviewTagIds: string[] = [],
  platformReviewTagIds: string[] = [],
  translations: PostLanguages | null = null,
  translation?: PostTranslation,
) {
  await insertRevision.run(tx, {
    route: route(value.threadId),
    thread_id: value.threadId,
    post_id: value.itemId,
    revision_id: value.revisionId,
    body: Buffer.from(validated.canonicalBytes),
    body_sha256: Buffer.from(validated.sha256, 'hex'),
    search_text: discoveryText(documentTextWithoutSpoilers(validated.snapshot)),
    licence: validated.licence,
    subject_ids: validated.subjectIds,
    board_id: boardId,
    media_ids: [...mediaIds],
    vote_citation: voteCitation,
    review_tag_ids: reviewTagIds,
    platform_review_tag_ids: platformReviewTagIds,
    translations,
    translation_body: translation ? Buffer.from(JSON.stringify(translation)) : null,
    fic: fic ?? null,
    interactive_presentation: presentation,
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
  threadPublishedAt?: string;
  question?: true;
  comment?: true;
  previousSubjectIds?: readonly string[];
  draftReply?: true;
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
  authorId: string,
  noun: Noun,
  index: ThreadIndexEventFields,
  firstPublication = false,
) {
  // Publication events key the author index, watches and erasure. The command retains the executor.
  const { previousSubjectIds: _previous, draftReply: _draftReply, ...publicationIndex } = index;
  return {
    value,
    events: [
      {
        type: CREATED_EVENT[noun],
        subject: value.itemId,
        data: { ...value, actorId: authorId, ...index },
      },
      ...(firstPublication
        ? [
            {
              type: 'com.rezics.content.post.published.v1',
              subject: value.itemId,
              data: { ...value, actorId: authorId, ...publicationIndex },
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
  const executor = account(actor);
  const original = request(input);
  if ('rules' in original && ('publishingAs' in original || 'externalContribution' in original))
    throw new InvalidDocumentError();
  const rules = 'rules' in original ? original.rules : undefined;
  const publication = 'placeId' in original ? original : undefined;
  const publishingAs = publication && publicationSelector(executor.accountId, publication);
  const authorId = publishingAs?.accountId ?? executor.accountId;
  const external = publication?.externalContribution;
  const threadKind = publication?.kind ?? 'discussion';
  const placeId = 'rules' in original ? original.rules.realmId : original.placeId;
  const realmId = placeId === GLOBAL_CONTEXT ? null : placeId;
  if ((publishingAs || external) && realmId && !dependencies.realmParticipation) throw new ContentForbiddenError();
  const selection = publication?.classification;
  const classifiedOpening =
    !!realmId && !rules && threadKind === 'discussion' && (publication?.visibility ?? 'published') === 'published';
  if ('classification' in original && !classifiedOpening) throw new InvalidDocumentError();
  const primarySubject = publication?.subjectId;
  const question = publication?.question === true;
  const comment = publication?.comment === true;
  if (
    comment &&
    (threadKind !== 'discussion' ||
      !primarySubject ||
      question ||
      original.title !== null ||
      publication?.visibility !== 'published' ||
      publication.subjectIds !== undefined ||
      publication.poll ||
      publication.fic)
  )
    throw new InvalidDocumentError();
  if (question && (threadKind !== 'discussion' || !primarySubject))
    throw new InvalidDocumentError('A question must be a discussion with a subject');
  if (threadKind === 'review' && !primarySubject) throw new InvalidDocumentError('A review must name a subject');

  if (
    'presentation' in original &&
    (!publication?.presentation ||
      comment ||
      threadKind !== 'discussion' ||
      question ||
      publishingAs ||
      external ||
      publication.poll ||
      publication.fic ||
      publication.visibility === 'protected')
  )
    throw new InvalidDocumentError('Interactive Posts require an original discussion');
  const policy = { placeId, kind: threadKind };
  const parameters = publicationPolicyParameters(policy);
  if (!parameters) throw new ContentNotFoundError();
  const boardId = await readPublicationPolicy(dependencies.pool, policy, context.deadline);
  if (!boardId) throw new ContentNotFoundError();

  const references = publication?.subjectIds ?? [];
  const body = {
    title: original.title,
    body: original.body,
    licence: publication?.licence ?? 'LicenseRef-rezics-terms',
    visibility: publication?.visibility ?? 'published',
    subjectIds: primarySubject ? withPrimarySubject(primarySubject, references) : references,
    ...(publication?.voteCitation ? { voteCitation: publication.voteCitation } : {}),
    ...(publication?.voteCitations ? { voteCitations: publication.voteCitations } : {}),
    poll: publication?.poll,
    mediaIds: publication?.mediaIds ?? [],
  };
  const board = { route: route(boardId), id: boardId };
  const parent = { route: route(placeId), id: placeId };
  const target = threadTargetAtRoute(
    dependencies.routeKey,
    executor.accountId,
    context.idempotencyKey,
    threadKind === 'review' ? route(executor.accountId) : undefined,
  );
  const postTarget = { route: target.route, id: newId(target.route) };
  const value = { threadId: target.id, itemId: postTarget.id, revisionId: newId(target.route) };
  const commandOptions = options(dependencies, actor, target.route, CREATE_THREAD, original, context);
  const inserted = new WeakMap<CommandTransaction, string>();
  const entries = creationEntries(
    authorId,
    !!publishingAs,
    [
      { resource: target, type: 'content.thread' },
      { resource: postTarget, type: 'content.post' },
    ],
    inserted,
  );
  const slow = boardSlowAdmission(
    dependencies,
    actor,
    context,
    target.route,
    commandOptions.receipt,
    publishingAs?.accountId,
  );
  const discovery = new WeakMap<AuthoritativeTime, { boardVersion: string; binding: RealmDiscoveryBinding }>();
  const participation = new WeakMap<AuthoritativeTime, RealmParticipationProof>();
  const pilot = new WeakMap<AuthoritativeTime, Awaited<ReturnType<typeof prepareInteractiveGates>>>();
  const scopeChecks = new WeakMap<
    AuthoritativeTime,
    {
      realm?: Awaited<ReturnType<typeof accessCheck>>;
      manageRealm?: Awaited<ReturnType<typeof accessCheck>>;
      classification?: Awaited<ReturnType<typeof prepareOpeningClassification>>;
      subject?: Awaited<ReturnType<typeof prepareThreadSubjectReferences>>;
    }
  >();
  let poll: CommunityPollInput | undefined;
  const pollSubjects = new WeakMap<AuthoritativeTime, Awaited<ReturnType<typeof prepareThreadSubjectReferences>>>();
  const base = parentCreationAuthorization({
    access: dependencies.access,
    actor,
    action: 'thread:create',
    ...(publishingAs ? { publishingAs: { ...publishingAs, placeId } } : {}),
    parent: {
      resource: parent,
      async validate(client, time) {
        const partition = await readPartition(client, partitionOf(board.route));
        if (!partition || partition.writeState === 'moved') throw new ContentNotFoundError();
        const checks = scopeChecks.get(time);
        const policyRow = await readPublicationPolicyRow.run(client, parameters);
        if (
          !checks ||
          policyRow?.board_id !== boardId ||
          (realmId && (!checks.realm || !(await allowRealmRead(checks.realm, client, time)))) ||
          (!realmId && !(await readGlobalContext(client, GLOBAL_CONTEXT)))
        )
          throw new ContentNotFoundError();
        if (rules && (!checks.manageRealm || !(await checks.manageRealm(client, time))))
          throw new ContentForbiddenError();

        const qualified = discovery.get(time);
        if (qualified) {
          const current = await readDiscoveryBoard.run(client, {
            route: board.route,
            board_id: boardId,
            at: authoritativeTimeValue(time),
          });
          if (!current || current.security_revision !== qualified.boardVersion) discovery.delete(time);
        }
        if (dependencies.realmParticipation && !realmParticipationMatches(participation.get(time), realmId))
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
        if (publication?.presentation)
          pilot.set(
            attempt.time,
            await prepareInteractiveGates(dependencies, executor, authorGates, context.deadline, attempt.time),
          );
        const accessContext = commandAccessContext({ pool: dependencies.pool, deadline: context.deadline }, attempt);
        const realm = realmId
          ? await accessCheck(
              dependencies.access,
              actor,
              'realm:read',
              { ...parent, eligibility: realmReadEligibility(parent) },
              accessContext,
            )
          : undefined;
        const manageRealm = rules
          ? await accessCheck(dependencies.access, actor, 'realm:manage', parent, accessContext)
          : undefined;
        const subject = primarySubject
          ? await prepareThreadSubjectReferences(
              dependencies,
              actor,
              [primarySubject],
              context.deadline,
              attempt,
              comment ? 'rezics:VideoWork' : undefined,
            )
          : undefined;
        const classification = selection
          ? await prepareOpeningClassification(dependencies, actor, parent, selection, context.deadline, attempt)
          : undefined;
        scopeChecks.set(attempt.time, {
          ...(classification ? { classification } : {}),
          ...(realm ? { realm } : {}),
          ...(manageRealm ? { manageRealm } : {}),
          ...(subject ? { subject } : {}),
        });
        if (dependencies.realmParticipation) {
          const proof = await prepareContentParticipation(dependencies, actor, realmId, attempt.time, context.deadline);
          if (!proof.allowed) throw new ContentForbiddenError();
          participation.set(attempt.time, proof);
        }
        if (!comment && !publication?.presentation && threadKind === 'discussion' && body.visibility === 'published') {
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
          await slow.prepare(boardId, placeId, attempt.time);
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
        if (publication?.presentation) await pilot.get(attempt.time)!(tx);
        const decision = await base.authorize(tx, attempt, evidence);
        if (publishingAs || external) await requirePublicDiscussionPlace(tx, placeId, boardId, attempt.time);
        if (external) await resolveExternalContributionSource(tx, actor, external);
        if (selection && !(await scopeChecks.get(attempt.time)?.classification?.verify(tx, boardId)))
          throw new ContentNotFoundError();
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
    if (
      publication?.fic &&
      !(await ficSourceAvailable(dependencies, { actor, deadline: context.deadline }, publication.fic))
    )
      throw new InvalidDocumentError();
    if (body.poll !== undefined) {
      if (threadKind !== 'discussion' || body.visibility === 'draft') throw new InvalidDocumentError();
      poll = normalizeCommunityPoll(body.poll);
    }
    if (publication?.reviewTagIds !== undefined && threadKind !== 'review') throw new InvalidDocumentError();
    const reviewReader = { ...dependencies, actor, deadline: context.deadline };
    await requireReviewTags(reviewReader, publication?.reviewTagIds);
    const automaticTags =
      threadKind === 'review' && body.visibility === 'published'
        ? await automaticReviewTags(reviewReader, body.body, primarySubject)
        : [];
    const citations = proposedReviewCitations(body);
    if (threadKind === 'review') await requireReviewQuestions(dependencies, executor, citations, context.deadline);
    const outcome = await runCommand(dependencies.pool, { ...commandOptions, authorization }, async (tx, command) => {
      slow.assertAllowed(command.time);
      if (publication?.precondition !== undefined)
        await requireOpeningReview(tx, command.time, executor, publication, target.route, boardId);
      if (classifiedOpening && !selection?.choices.length)
        await requireUnclassifiedOpening(tx, parent, boardId, command.time, selection?.policyRevision);
      if (
        (!comment && (typeof body.title !== 'string' || body.title.trim().length === 0)) ||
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
      if (publication?.fic) {
        if (
          !realmId ||
          isReview ||
          publishingAs ||
          body.title !== ficTitle ||
          body.visibility !== 'published' ||
          body.mediaIds.length ||
          poll ||
          selection ||
          question
        )
          throw new InvalidDocumentError();
        await admitFicPost(tx, authoritativeTimeValue(command.time), publication.fic, validated, realmId);
      }
      if (publishingAs || external) requireUnattachedDocument(validated.snapshot);
      if (rules) {
        const realmRoute = route(rules.realmId);
        const current = await readActiveRealmHead(await partitionReadClient(tx, partitionOf(realmRoute)), {
          route: realmRoute,
          id: rules.realmId,
          at: authoritativeTimeValue(command.time),
        });
        if (current?.head_revision_id !== rules.expectedHead) throw new RevisionPreconditionError();
        if (validated.snapshot.profile !== 'text' || validated.canonicalBytes.byteLength > 64 * 1024)
          throw new InvalidDocumentError('Community rules require a text document of at most 64 KiB');
      }
      const citation = isReview ? await currentReviewCitations(tx, authorId, body.subjectIds[0]!, citations) : null;
      const mediaIds = mediaReferences(body.mediaIds, target.route);
      const at = authoritativeTimeValue(command.time);
      if (poll) {
        const verify = pollSubjects.get(command.time);
        if (
          (poll.closesAt && Date.parse(poll.closesAt) <= Date.parse(at)) ||
          (verify && !(await verify(tx, command.time)))
        )
          throw new InvalidDocumentError();
      }
      const presentation = publication?.presentation
        ? await claimPresentation(tx, publication.presentation, {
            owner: authorId,
            value,
            place: placeId,
            target: { kind: 'opening', placeId, idempotencyKey: context.idempotencyKey },
            title: body.title,
            subject: primarySubject ?? null,
            media: mediaIds,
            document: validated,
            draft: false,
            visibility: body.visibility,
            at,
          })
        : null;
      await insertThread.run(tx, {
        interactive_pilot: presentation !== null,
        route: target.route,
        thread_id: value.threadId,
        author_id: authorId,
        published_by_delegate: !!publishingAs,
        board_id: boardId,
        publication_place_id: placeId,
        kind: threadKind,
        question,
        video_comment: comment,
        review_subject_id: isReview ? body.subjectIds[0]! : null,
        discussion_subject_id: isReview ? null : (primarySubject ?? null),
        choices: selection?.choices ?? [],
        publication_revision: body.visibility === 'published' ? value.revisionId : null,
        lineage: scopeChecks.get(command.time)?.classification?.lineage ?? {},
        title: body.title,
        visibility: body.visibility,
        transaction_id: command.transactionId,
        first_post_id: value.itemId,
        at,
        published_at: body.visibility === 'draft' ? null : at,
      });
      await insertPost.run(tx, {
        route: target.route,
        thread_id: value.threadId,
        post_id: value.itemId,
        parent_id: null,
        author_id: authorId,
        published_by_delegate: !!publishingAs,
        revision_id: value.revisionId,
        visibility: body.visibility,
        transaction_id: command.transactionId,
        at,
      });
      const subjectIds = await appendRevision(
        tx,
        value,
        validated,
        boardId,
        mediaIds,
        command.transactionId,
        command.time,
        publication?.fic,
        presentation,
        citation,
        publication?.reviewTagIds,
        automaticTags,
      );
      if (body.visibility === 'published') await indexPostVideos(tx, value, validated.snapshot);
      if (poll) await insertCommunityPoll(tx, target.route, value.threadId, poll);
      inserted.set(tx, command.transactionId);
      for (const entry of entries) await initializeResourceGrants(tx, entry);
      if (mediaIds.length)
        await claimMedia(tx, {
          mediaIds,
          containerId: value.threadId,
          author: executor,
          itemId: value.itemId,
          revisionId: value.revisionId,
          publication: { placeId, ...(primarySubject ? { subjectId: primarySubject } : {}) },
        });
      await slow.claim(tx, command.time, {
        targetPostId: value.itemId,
        revisionId: value.revisionId,
        transactionId: command.transactionId,
        postedAt: at,
      });
      const created = result(
        value,
        authorId,
        'thread',
        {
          placeId,
          kind: threadKind,
          subjectIds,
          activityAt: eventActivityAt(command.time),
          ...(body.visibility !== 'draft' ? { threadPublishedAt: eventActivityAt(command.time) } : {}),
          ...(question ? { question: true } : {}),
          ...(comment ? { comment: true } : {}),
        },
        body.visibility === 'published',
      );
      const qualified = discovery.get(command.time);
      const deltas = qualified
        ? await appendDiscoveryStart(tx, {
            threadId: value.threadId,
            boardId,
            binding: qualified.binding,
            time: command.time,
          })
        : [];
      const classifications =
        selection?.choices.length && realmId
          ? [
              classificationEvent(
                value,
                realmId,
                executor.accountId,
                selection.policyRevision,
                1,
                [],
                selection.choices,
              ),
            ]
          : [];
      const enrolled = await enrollContribution(tx, actor, external, value, command.transactionId);
      const events = [...created.events, ...enrolled, ...classifications, ...deltas];
      await declareContentHistory(tx, CREATE_THREAD, authorId, events.length);
      return { value: created.value, events };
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
      throw new ReviewConflictError(placeId, body.subjectIds[0]);
    throw error;
  }
}

/** Lock admission is an effect check. An otherwise authorized replay has already returned.
 * Existing public replies can still be edited. Publishing a stored draft for the first time
 * takes the same shared row lock as a fresh reply, including replies to another reply.
 */
async function requireOpenReplies(tx: CommandTransaction, route: number, threadId: string) {
  const { rows } = await tx.query<{ locked: boolean }>(
    'SELECT reply_lock_reason IS NOT NULL AS locked FROM content.thread WHERE route=$1 AND thread_id=$2 FOR SHARE',
    [route, threadId],
  );
  if (!rows[0]) throw new ContentNotFoundError();
  if (rows[0].locked) throw new ProblemError('thread_locked');
}

export async function createPost(
  dependencies: ContentCommandDependencies,
  actor: Actor,
  input: PostInput,
  context: RequestContext,
): Promise<CommandOutcome<ContentCommandValue>> {
  ensureContentGrantTemplates(dependencies.access);
  const executor = account(actor);
  const body = request(input);
  const r = route(body.threadId);
  const selector = publicationSelector(executor.accountId, body);
  const external = body.externalContribution;
  const publicPlace =
    selector || external
      ? await mediaParentSnapshot(dependencies.pool, r, context.deadline, (client) =>
          publicDiscussionPlace(client, r, body.threadId, []),
        )
      : undefined;
  const publishingAs = selector && { ...selector, placeId: publicPlace! };
  if (publicPlace && publicPlace !== GLOBAL_CONTEXT && !dependencies.realmParticipation)
    throw new ContentForbiddenError();
  const authorId = publishingAs?.accountId ?? executor.accountId;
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
    true,
    publicPlace,
    false,
    body.presentation !== undefined,
  );
  const inserted = new WeakMap<CommandTransaction, string>();
  const entries = creationEntries(authorId, !!publishingAs, [{ resource: target, type: 'content.post' }], inserted);
  const baseAuthorization = parentCreationAuthorization({
    access: dependencies.access,
    actor,
    action: 'post:create',
    ...(publishingAs ? { publishingAs } : {}),
    parent: { resource: container.resource, validate: container.validate },
    context: {
      pool: dependencies.pool,
      deadline: context.deadline,
      resource: target,
      creation: entries[0]!.creation,
      manifest: createResourceCreationManifest(entries),
    },
  });
  const slow = boardSlowAdmission(dependencies, actor, context, r, commandOptions.receipt, publishingAs?.accountId);
  const checkExternal = external
    ? async (tx: CommandTransaction) => {
        await resolveExternalContributionSource(tx, actor, external);
      }
    : undefined;
  const preflightAuthorization = container.wrap(baseAuthorization, undefined, undefined, checkExternal);
  const authorization = container.wrap(baseAuthorization, slow, undefined, checkExternal);
  try {
    const replay = await probeSlowModeReplay(dependencies.pool, commandOptions, preflightAuthorization);
    if (replay) return replay;
    if (body.fic && !(await ficSourceAvailable(dependencies, { actor, deadline: context.deadline }, body.fic)))
      throw new InvalidDocumentError();
    const outcome = await runCommand(dependencies.pool, { ...commandOptions, authorization }, async (tx, command) => {
      slow.assertAllowed(command.time);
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
      if (
        body.presentation !== undefined &&
        (!body.presentation ||
          publishingAs ||
          external ||
          body.fic ||
          root.kind !== 'discussion' ||
          !root.interactive_pilot)
      )
        throw new InvalidDocumentError();
      await requireOpenReplies(tx, r, body.threadId);
      if (body.precondition !== undefined) await requireReplyReview(tx, command.time, executor, body, r, root);
      if (body.boardId !== undefined && body.boardId !== root.board_id)
        throw new InvalidDocumentError('Board mismatch');
      const firstPost = await post(tx, root.first_post_id!, body.threadId);
      const mediaIds = mediaReferences(body.mediaIds === undefined ? [] : body.mediaIds, r);
      const validated = document(
        body.body,
        body.licence,
        publishingAs || external || body.subjectIds === undefined ? firstPost.subject_ids : body.subjectIds,
      );
      if (publishingAs || external) requireUnattachedDocument(validated.snapshot);
      if (body.fic) {
        const parent = container.current.posts[0];
        if (
          !parent?.has_fic ||
          !body.parentId ||
          parent.post_id !== body.parentId ||
          root.kind !== 'discussion' ||
          publishingAs ||
          visibility !== 'published' ||
          mediaIds.length
        )
          throw new InvalidDocumentError();
        await admitFicPost(tx, authoritativeTimeValue(command.time), body.fic, validated, container.placeId, {
          threadId: body.threadId,
          postId: body.parentId,
          revisionId: parent.head_revision_id,
        });
      }
      await insertPost.run(tx, {
        route: r,
        thread_id: value.threadId,
        post_id: value.itemId,
        parent_id: body.parentId ?? null,
        author_id: authorId,
        published_by_delegate: !!publishingAs,
        revision_id: value.revisionId,
        visibility,
        transaction_id: command.transactionId,
        at: authoritativeTimeValue(command.time),
      });
      await appendRevision(
        tx,
        value,
        validated,
        root.board_id,
        mediaIds,
        command.transactionId,
        command.time,
        body.fic,
        body.presentation
          ? await claimPresentation(tx, body.presentation, {
              owner: authorId,
              value,
              place: container.placeId,
              target: { kind: 'reply', threadId: body.threadId, parentId: body.parentId ?? null },
              title: null,
              subject: null,
              media: mediaIds,
              document: validated,
              draft: false,
              visibility,
              at: authoritativeTimeValue(command.time),
            })
          : null,
      );
      if (visibility === 'published') await indexPostVideos(tx, value, validated.snapshot);
      inserted.set(tx, command.transactionId);
      await initializeResourceGrants(tx, entries[0]!);
      if (mediaIds.length)
        await claimMedia(tx, {
          mediaIds,
          containerId: body.threadId,
          author: executor,
          itemId: value.itemId,
          revisionId: value.revisionId,
        });
      await slow.claim(tx, command.time, {
        targetPostId: value.itemId,
        revisionId: value.revisionId,
        transactionId: command.transactionId,
        postedAt: authoritativeTimeValue(command.time),
      });
      const created = result(
        value,
        authorId,
        'post',
        {
          placeId: container.placeId,
          kind: container.current.thread.kind,
          subjectIds: storedSubjectIds(firstPost.subject_ids),
          activityAt: eventActivityAt(command.time),
          ...(visibility === 'draft' ? { draftReply: true as const } : {}),
          ...(root.published_at ? { threadPublishedAt: root.published_at } : {}),
          ...(root.question ? { question: true } : {}),
          ...(root.video_comment ? { comment: true } : {}),
        },
        visibility === 'published',
      );
      const enrolled = await enrollContribution(tx, actor, external, value, command.transactionId);
      const events = [...created.events, ...enrolled];
      await declareContentHistory(tx, CREATE_POST, authorId, events.length);
      return { value: created.value, events };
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
    false,
    undefined,
    false,
    revision.presentation !== undefined,
  );
  const baseAuthorization = resourceAuthorization({
    access: dependencies.access,
    actor,
    action: 'post:revise',
    anchor: { resource: container.resource, validate: container.validate },
    context: { pool: dependencies.pool, deadline: context.deadline, partition: partitionOf(r) },
  });
  const slow = boardSlowAdmission(dependencies, actor, context, r, commandOptions.receipt);
  const classifications = new WeakMap<AuthoritativeTime, Awaited<ReturnType<typeof prepareOpeningClassification>>>();
  const prepareSelection = async ({ thread }: Chain, attempt: CommandAttempt) => {
    if (revision.classification === undefined) return;
    if (
      revision.visibility !== 'published' ||
      thread.first_post_id !== value.itemId ||
      thread.kind !== 'discussion' ||
      !thread.publication_place_id ||
      thread.publication_place_id === GLOBAL_CONTEXT
    )
      throw new InvalidDocumentError();
    classifications.set(
      attempt.time,
      await prepareOpeningClassification(
        dependencies,
        actor,
        classificationRealm(thread.publication_place_id),
        revision.classification,
        context.deadline,
        attempt,
      ),
    );
  };
  const checkSelection = async (tx: CommandTransaction, attempt: CommandAttempt) => {
    if (
      revision.classification &&
      !(await classifications.get(attempt.time)?.verify(tx, container.current.thread.board_id))
    )
      throw new ContentNotFoundError();
  };
  const preflightAuthorization = container.wrap(baseAuthorization, undefined, prepareSelection, checkSelection);
  let automaticTags: string[] = [];
  const authorization = container.wrap(
    baseAuthorization,
    slow,
    async ({ thread, posts }, attempt) => {
      await prepareSelection({ thread, posts }, attempt);
      automaticTags = [];
      if (
        'block' in body ||
        revision.translation !== undefined ||
        thread.kind !== 'review' ||
        thread.first_post_id !== body.itemId ||
        (revision.visibility ?? posts[0]?.visibility) !== 'published'
      )
        return;
      automaticTags = await automaticReviewTags(
        { ...dependencies, actor, deadline: context.deadline },
        body.body,
        thread.review_subject_id,
      );
    },
    checkSelection,
  );
  try {
    const replay = await probeSlowModeReplay(dependencies.pool, commandOptions, preflightAuthorization);
    if (replay) return replay;
    if (revision.fic && !(await ficSourceAvailable(dependencies, { actor, deadline: context.deadline }, revision.fic)))
      throw new InvalidDocumentError();
    await requireReviewTags({ ...dependencies, actor, deadline: context.deadline }, revision.reviewTagIds);
    const citations = proposedReviewCitations(revision);
    await requireReviewQuestions(dependencies, author, citations, context.deadline);
    const outcome = await runCommand(dependencies.pool, { ...commandOptions, authorization }, async (tx, command) => {
      slow.assertAllowed(command.time);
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
      if (previous.has_presentation && revision.presentation === undefined)
        throw new ProblemError('conflict', {
          detail: 'Explicitly keep, replace or detach the interactive presentation',
        });
      if (revision.presentation !== undefined) {
        if (!expectedRevisionId) throw new RevisionPreconditionError();
        if (
          revision.translation ||
          previous.has_fic ||
          revision.fic ||
          previous.published_by_delegate ||
          !container.current.thread.interactive_pilot
        )
          throw new InvalidDocumentError();
      }
      if (expectedRevisionId !== null && expectedRevisionId !== previous.head_revision_id)
        throw new RevisionPreconditionError();
      if (revision.boardId !== undefined && revision.boardId !== container.current.thread.board_id)
        throw new InvalidDocumentError('Board mismatch');
      const mediaIds = mediaReferences(revision.mediaIds === undefined ? previous.media_ids : revision.mediaIds, r);
      const isFirstPost = value.itemId === container.current.thread.first_post_id;
      if (
        isFirstPost &&
        container.current.thread.video_comment &&
        (revision.title !== undefined ||
          revision.translation?.title !== undefined ||
          revision.subjectIds?.some((id) => id !== container.current.thread.discussion_subject_id))
      )
        throw new InvalidDocumentError();
      if (firstPublication && !isFirstPost) await requireOpenReplies(tx, r, value.threadId);
      const classification = revision.classification;
      if (classification && (!isFirstPost || !firstPublication)) throw new InvalidDocumentError();
      if (
        !classification?.choices.length &&
        firstPublication &&
        isFirstPost &&
        container.current.thread.kind === 'discussion' &&
        container.placeId !== GLOBAL_CONTEXT
      ) {
        await requireUnclassifiedOpening(
          tx,
          classificationRealm(container.placeId),
          container.current.thread.board_id,
          command.time,
          classification?.policyRevision,
        );
      }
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
      if (
        revision.reviewTagIds !== undefined &&
        (container.current.thread.kind !== 'review' ||
          !isFirstPost ||
          previous.author_account_id !== author.accountId ||
          !expectedRevisionId)
      )
        throw new InvalidDocumentError('Only the author may replace tags on the observed review opening');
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
      let validated = document(
        revisedBody,
        revision.licence === undefined ? previous.licence : revision.licence,
        revisedSubjectIdsInput,
      );
      const priorLanguages = previous.translations as PostLanguages | null;
      if (previous.has_fic || revision.fic) {
        if (
          !previous.has_fic ||
          !revision.fic ||
          !expectedRevisionId ||
          revision.translation ||
          mediaIds.length ||
          revision.title !== undefined ||
          revision.classification ||
          visibility !== 'published'
        )
          throw new InvalidDocumentError();
        await admitFicPost(
          tx,
          authoritativeTimeValue(command.time),
          revision.fic,
          validated,
          container.placeId,
          undefined,
          { threadId: body.threadId, postId: body.itemId, revisionId: expectedRevisionId },
        );
      }
      let translations = reviseOriginal(priorLanguages, value.revisionId, validated.snapshot);
      let translation: PostTranslation | undefined;
      if (revision.translation !== undefined) {
        if (!expectedRevisionId) throw new RevisionPreconditionError();
        if (
          previous.visibility !== 'published' ||
          container.current.thread.visibility !== 'published' ||
          revision.title !== undefined ||
          revision.visibility !== undefined ||
          revision.licence !== undefined ||
          revision.subjectIds !== undefined ||
          revision.boardId !== undefined ||
          revision.mediaIds !== undefined ||
          revision.reviewTagIds !== undefined ||
          revision.voteCitation !== undefined ||
          revision.voteCitations !== undefined
        )
          throw new InvalidDocumentError('Translate a published Post separately from editing the original');
        const [row] = await readRevision.run(tx, {
          route: r,
          thread_id: value.threadId,
          post_id: value.itemId,
          revision_id: expectedRevisionId,
        });
        if (row?.availability !== 'available' || !row.body || row.revision_restriction !== null)
          throw new ContentNotFoundError();
        const original = parseStoredDocument(Buffer.from(row.body).toString('utf8'));
        if (!original) throw new ContentNotFoundError();
        ({ translations, translation } = publishTranslation(
          priorLanguages,
          expectedRevisionId,
          value.revisionId,
          original,
          revision.translation,
          validated.snapshot,
          isFirstPost,
        ));
        validated = document(original, previous.licence, revisedSubjectIdsInput);
      }
      const replacingReferences =
        revision.subjectIds !== undefined &&
        (validated.subjectIds.length !== previousSubjectIds.length ||
          validated.subjectIds.some((id, index) => id !== previousSubjectIds[index]));
      if (
        replacingReferences &&
        isFirstPost &&
        container.current.thread.kind === 'discussion' &&
        previous.visibility === 'published' &&
        expectedRevisionId === null
      )
        throw new RevisionPreconditionError();
      const revisedSubjectIds = await appendRevision(
        tx,
        value,
        validated,
        revision.boardId === undefined ? previous.board_id : revision.boardId,
        mediaIds,
        command.transactionId,
        command.time,
        revision.fic,
        revision.presentation
          ? await claimPresentation(tx, revision.presentation, {
              owner: author.accountId,
              value,
              place: container.placeId,
              target: {
                kind: 'edit',
                threadId: body.threadId,
                postId: body.itemId,
                baseRevisionId: previous.head_revision_id,
              },
              title: isFirstPost ? (revision.title ?? container.current.thread.title) : null,
              subject: primarySubject,
              media: mediaIds,
              document: validated,
              draft: previous.visibility === 'draft',
              visibility,
              at: authoritativeTimeValue(command.time),
            })
          : null,
        currentCitation,
        revision.reviewTagIds ?? storedSubjectIds(previous.review_tag_ids),
        translation ? storedSubjectIds(previous.platform_review_tag_ids) : automaticTags,
        translations,
        translation,
      );
      if (replacingReferences) {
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
        at: authoritativeTimeValue(command.time),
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
      if (visibility === 'published') await indexPostVideos(tx, value, validated.snapshot);
      if (firstPublication && isFirstPost) {
        const published = await publishOpeningThread.run(tx, {
          route: r,
          choices: classification?.choices ?? [],
          publication_revision: value.revisionId,
          lineage: classifications.get(command.time)?.lineage ?? {},
          thread_id: value.threadId,
          post_id: value.itemId,
          author_id: author.accountId,
          security_revision: threadSecurityRevision,
          at: authoritativeTimeValue(command.time),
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
        const title = await reviseOpeningTitle.run(tx, {
          route: r,
          thread_id: value.threadId,
          post_id: value.itemId,
          author_id: author.accountId,
          security_revision: BigInt(threadSecurityRevision) + (firstPublication ? 1n : 0n),
          title: revision.title,
          draft: previous.visibility === 'draft',
        });
        if (!title) throw new ContentNotFoundError();
      }
      const indexSubjectIds = isFirstPost
        ? revisedSubjectIds
        : storedSubjectIds((await post(tx, container.current.thread.first_post_id!, value.threadId)).subject_ids);
      await slow.claim(tx, command.time, {
        targetPostId: value.itemId,
        revisionId: value.revisionId,
        transactionId: command.transactionId,
        postedAt: authoritativeTimeValue(command.time),
      });
      const revised = result(
        value,
        author.accountId,
        'revision',
        {
          placeId: container.placeId,
          kind: container.current.thread.kind,
          subjectIds: indexSubjectIds,
          activityAt: eventActivityAt(command.time),
          ...(firstPublication && isFirstPost
            ? { threadPublishedAt: eventActivityAt(command.time) }
            : container.current.thread.published_at
              ? { threadPublishedAt: container.current.thread.published_at }
              : {}),
          ...(container.current.thread.question ? { question: true } : {}),
          ...(container.current.thread.video_comment ? { comment: true } : {}),
          ...(isFirstPost ? { previousSubjectIds } : {}),
          ...(!isFirstPost && visibility === 'draft' ? { draftReply: true as const } : {}),
        },
        firstPublication,
      );
      await declareContentHistory(
        tx,
        REVISE_POST,
        author.accountId,
        revised.events.length + (classification?.choices.length ? 1 : 0),
      );
      if (!classification?.choices.length) return revised;
      return {
        value: revised.value,
        events: [
          ...revised.events,
          classificationEvent(
            value,
            container.placeId,
            author.accountId,
            classification.policyRevision,
            1,
            [],
            classification.choices,
          ),
        ],
      };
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
    throw error;
  }
}

/** Accept exactly the enrolled revision. The ordinary current-author readers
 * and edit/erase commands must agree with the native owner roles after commit.
 */
export async function claimContribution(
  dependencies: ContentCommandDependencies,
  actor: Actor,
  input: { accountId: string; linkId: string; postId: string; threadId: string; revisionId: string },
  context: RequestContext,
) {
  const { accountId, linkId, postId, threadId, revisionId } = input;
  if (account(actor).accountId !== accountId || actor.kind !== 'account' || actor.requestedBy !== null)
    throw new ContentForbiddenError();
  const r = route(postId);
  if (route(threadId) !== r || route(revisionId) !== r) throw new ContentNotFoundError();
  const key = { route: r, post_id: postId };
  const proof = await mediaParentSnapshot(dependencies.pool, r, context.deadline, async (client) => {
    const source = await requireLinkedContributionSource(client, actor, accountId, linkId);
    const row = await contributionSource.run(client, key);
    if (
      !row ||
      row.thread_id !== threadId ||
      row.revision_id !== revisionId ||
      (row.source_id !== source && row.claimant_id !== accountId)
    )
      throw new ContentNotFoundError();
    return {
      source,
      placeId: row.publication_place_id,
      opening: row.opening === true,
      publisherId: row.publisher_id,
      createdAt: row.created_at!,
    };
  });
  if (proof.placeId !== GLOBAL_CONTEXT && !dependencies.realmParticipation) throw new ContentForbiddenError();
  const resource = { id: accountId, route: route(accountId) };
  const container = containerAuthorization(
    dependencies,
    actor,
    threadId,
    postId,
    context,
    false,
    true,
    proof.placeId,
    true,
  );
  const base = resourceAuthorization({
    access: dependencies.access,
    actor,
    action: 'account:update',
    context: { pool: dependencies.pool, deadline: context.deadline, partition: partitionOf(r) },
    anchor: {
      resource,
      async validate(client) {
        return (await requireLinkedContributionSource(client, actor, accountId, linkId)) === proof.source;
      },
    },
  });
  const posting = new WeakMap<CommandAttempt, Awaited<ReturnType<typeof accessCheck>>>();
  const authorization = container.wrap(
    base,
    undefined,
    async (_, attempt) => {
      const target = proof.opening ? proof.placeId : threadId;
      posting.set(
        attempt,
        await accessCheck(
          dependencies.access,
          actor,
          proof.opening ? 'thread:create' : 'post:create',
          { id: target, route: route(target) },
          commandAccessContext({ pool: dependencies.pool, deadline: context.deadline }, attempt),
        ),
      );
    },
    async (tx, attempt) => {
      if (
        !(await posting.get(attempt)?.(tx, attempt.time)) ||
        (await requireLinkedContributionSource(tx, actor, accountId, linkId)) !== proof.source
      )
        throw new ContentForbiddenError();
    },
  );
  const kind = 'content.contribution.claim';
  return runCommand(
    dependencies.pool,
    { ...options(dependencies, actor, r, kind, input, context), authorization },
    async (tx, command) => {
      const source = await claimSource.run(tx, {
        ...key,
        thread_id: threadId,
        revision_id: revisionId,
        source_id: proof.source,
        account_id: accountId,
        transaction_id: command.transactionId,
      });
      if (!source || source.publisher_id !== proof.publisherId) throw new ContentNotFoundError();
      const change = { ...key, account_id: accountId, publisher_id: proof.publisherId };
      if (
        !(await claimPost.run(tx, { ...change, revision_id: revisionId })) ||
        (proof.opening && !(await claimThread.run(tx, { ...change, thread_id: threadId })))
      )
        throw new ContentNotFoundError();
      await moveContributionOwner(tx, {
        postId,
        ...(proof.opening ? { threadId } : {}),
        fromAccountId: proof.publisherId,
        toAccountId: accountId,
        transactionId: command.transactionId,
        time: command.time,
        originalTransactionId: source.original_transaction_id,
      });
      const accounts = [
        { accountRoute: route(proof.publisherId), accountId: proof.publisherId, roles: ACCOUNT_ROLE_BITS.author },
        { accountRoute: resource.route, accountId, roles: ACCOUNT_ROLE_BITS.subject },
      ];
      await declareCommandHistory(tx, kind, {
        response: { artifactType: 'command-receipt/v1', accounts },
        events: [{ artifactType: 'outbox-event/v1', accounts }],
      });
      return {
        value: { postId, threadId },
        events: [
          {
            type: 'com.rezics.content.contribution.claimed.v1',
            subject: postId,
            data: {
              threadId,
              itemId: postId,
              revisionId,
              actorId: accountId,
              originalActorId: proof.publisherId,
              opening: proof.opening,
              activityAt: proof.createdAt,
              placeId: proof.placeId,
              kind: 'discussion',
              subjectIds: storedSubjectIds(container.current.posts[0]!.subject_ids),
            },
          },
        ],
      };
    },
  );
}
