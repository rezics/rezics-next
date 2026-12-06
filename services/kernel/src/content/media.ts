import type { Pool } from 'pg';
import { isZoneImagePurpose, type ZoneImagePurpose } from '@rezics/composition';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { checkMediaImportRequest, MediaImportRequestSchema } from '@rezics/definitions/media-import';
import { Value } from 'typebox/value';
import {
  authoritativeTimeValue,
  currentCommand,
  currentCommandReceipt,
  mintReadTime,
  principalCommandIdentity,
  runCommand,
  type AuthoritativeTime,
  type CommandAuthorization,
  type CommandOutcome,
  type CommandTransaction,
} from '../command/command.ts';
import { nativeReceiptKeyCandidates } from '../command/receipt-key.ts';
import {
  initializeResourceGrants,
  parentCreationAuthorization,
  commandAccessContext,
  readAccount as readAccountHome,
} from './access-port.ts';
import { GrantDeniedError } from '../access/contract/index.ts';
import { AccessUnavailableError, requireAccessDeadline, throwAccessUnavailable } from '../access/unavailable.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck, accessCommandAuthorization } from './access-port.ts';
import { AuthenticationError } from '../access/contract/authentication.ts';
import type { AccessCheck } from '../request/access.ts';
import { deadlineFor } from '../request/deadline.ts';
import { readPartition } from '../partition/partition.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import readThreadTarget from './read-new-thread-target.sql';
import readAccount from '../access/account-read.sql';
import readRealmHead from '../community/realm-read.sql';
import { allowRealmRead, realmReadEligibility } from '../community/realm-read.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import readGlobalContext from '../semantic/setup-read-global.sql';
import { preparePublicationAudienceRead, publicationPolicyParameters } from './publication-policy.ts';
import readPublicationPolicyRow from './read-publication-policy.sql';
import { prepareThreadSubjectReferences } from './thread-subject-references.ts';
import reserveStatement from './reserve-media.sql';
import completeStatement from './complete-media.sql';
import readStatement from './read-media.sql';
import claimStatement from './claim-media.sql';
import readLegacyOpeningMedia from './read-legacy-opening-media.sql';
import readOpeningMediaReservationReceipts from './read-opening-media-reservation-receipts.sql';
import { claimCoverMedia } from './cover-reference.ts';
import {
  mediaParentBoard,
  mediaParentChain,
  mediaParentSnapshot,
  prepareRealmParticipation,
  realmParticipationMatches,
  type MediaParent,
  type RealmParticipationProof,
} from './media-parent.ts';
import type { Access, Actor, Resource } from '../request/access.ts';
import type { ImportedSource, Rights } from './imported-contract.ts';
import type { MediaId, PostId, ReadContext, RequestContext, RevisionId, ThreadId } from './model.ts';
import { downloadMedia, type DownloadContext } from './media-download.ts';
import type { RealmParticipationCheck } from '../community/participation.ts';
import { knowledgeMediaReservationParent } from './knowledge-media.ts';
import type { ZoneImageAccess } from './zone-presentation-media.ts';

type BrowserImagePurpose =
  | 'post-image'
  | 'knowledge-image'
  | 'avatar'
  | 'realm-icon'
  | 'realm-banner'
  | ZoneImagePurpose;
export type MediaPurpose = BrowserImagePurpose | 'cover';
export type MediaState = 'reserved' | 'uploaded' | 'available' | 'rejected';
export type MediaVariant = Readonly<{
  format: 'webp' | 'avif';
  width: number;
  height: number;
  mediaType: string;
  byteCount: number;
  sha256: string;
  key: string;
}>;
type MediaMetadataBase = Readonly<{
  id: MediaId;
  key: string;
  containerId: ThreadId | PostId;
  uploaderId: string;
  route: number;
  reservationRequestId: string;
  declaredSha256?: string;
  sha256: string | null;
  state: MediaState;
  claimedAt: string | null;
  erased: boolean;
  takenDown: boolean;
  securityRevision: string;
  collectionPending: boolean;
  createdAt: string;
  decision: string | null;
  variants: readonly MediaVariant[];
}>;
/** Browser reservations describe post images and avatars with measured-size inputs. Imported covers
 * remain unmeasured until the trusted fetch and processing path observes the bytes. */
export type MediaMetadata =
  | (MediaMetadataBase &
      Readonly<{
        purpose: BrowserImagePurpose;
        mediaType: string;
        byteCount: number;
      }>)
  | (MediaMetadataBase &
      Readonly<{
        purpose: 'cover';
        mediaType: string | null;
        byteCount: number | null;
        rights: Rights;
        source: ImportedSource;
      }>);
type MediaReservationFields = Readonly<{
  purpose: BrowserImagePurpose;
  mediaType: string;
  byteCount: number;
  sha256?: string;
}>;
export type MediaReservationInput = MediaReservationFields &
  (
    | Readonly<{ containerId: ThreadId | PostId; newThread?: never }>
    | Readonly<{
        purpose: 'post-image';
        newThread: Readonly<{ idempotencyKey: string } & (
          | { boardId: string }
          | { placeId: string; subjectId?: string; audienceId?: string }
        )>;
        containerId?: never;
      }>
  );
export type NewThreadMediaTarget = Readonly<{ thread: Resource; boardId: string }>;
export type MediaCompletionInput = Readonly<{
  containerId: ThreadId | PostId;
  reservationRequestId: string;
  byteCount: number;
  sha256: string;
}>;
export type MediaDependencies = Readonly<{
  pool: Pool;
  access: Access;
  realmParticipation?: RealmParticipationCheck;
  zoneImages?: ZoneImageAccess;
  clock: () => Date;
  deadlineNow?: () => number;
  /** Trusted per-request host context; never supplied by request JSON. */
  downloadContext?: DownloadContext;
}>;

export type DownloadVariant = 'original' | `webp-${number}` | `avif-${number}`;
export type DownloadDecision =
  | Readonly<{
      allowed: true;
      key: string;
      sha256: string;
      mediaType: string;
      byteCount: number;
      publicCache: false;
      cacheControl: 'private, no-cache' | 'private, no-store';
    }>
  | Readonly<{ allowed: false }>;
type ClaimMediaBase = Readonly<{
  mediaIds: readonly MediaId[];
  containerId: ThreadId | PostId;
  author: Actor;
  boardId?: string;
  publication?: Readonly<{ placeId: string; subjectId?: string; audienceId?: string }>;
}>;
export type ClaimMediaInput = ClaimMediaBase &
  (
    | Readonly<{ itemId: PostId; revisionId: RevisionId; reference?: never }>
    | Readonly<{
        reference: Readonly<{
          kind: 'semantic_candidate';
          subjectId: string;
          candidateId: string;
          revision: number;
        }>;
        itemId?: never;
        revisionId?: never;
      }>
  );
export class NewThreadTargetExistsError extends Error {
  constructor() {
    super('The requested thread already exists');
    this.name = 'NewThreadTargetExistsError';
  }
}
export class InvalidMediaClaimError extends Error {
  constructor() {
    super('The media reference list is invalid');
    this.name = 'InvalidMediaClaimError';
  }
}
export class MediaUnavailableError extends Error {
  constructor() {
    super('The media references cannot be claimed');
    this.name = 'MediaUnavailableError';
  }
}
const imageTypes = new Set(['image/avif', 'image/gif', 'image/jpeg', 'image/png', 'image/webp']);
export const AVATAR_UPLOAD_MEDIA_TYPES = ['image/avif', 'image/gif', 'image/jpeg', 'image/png', 'image/webp'] as [
  'image/avif',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
];
export const AVATAR_UPLOAD_MAX_BYTES = 20_971_520;
export type AvatarUploadAdvice = {
  viewerState: 'signed_in';
  viewer: { accountId: string };
  target: { containerId: string; purpose: 'avatar' };
  constraints: { mediaTypes: typeof AVATAR_UPLOAD_MEDIA_TYPES; maxByteCount: 20_971_520 };
  allowedActions: ['upload'] | [];
};
const digestPattern = /^[0-9a-f]{64}(?![\s\S])/;
function account(actor: Actor) {
  if (actor.kind !== 'account') throw new GrantDeniedError();
  return actor;
}
function route(id: string): number {
  const result = routeOf(id);
  if (result === null) throw new GrantDeniedError();
  return result;
}
function length(value: number): void {
  if (!Number.isSafeInteger(value) || value < 1 || value > 20 * 1024 * 1024)
    throw new TypeError('Invalid media byte count');
}
function digest(value: string): void {
  if (typeof value !== 'string' || !digestPattern.test(value)) throw new TypeError('Invalid media SHA256');
}
function requestKey(value: string): void {
  if (typeof value !== 'string' || value.length < 1 || value.length > 255)
    throw new TypeError('Invalid media request identifier');
}
function options(actor: Actor, r: number, kind: string, input: unknown, context: RequestContext) {
  requestKey(context.idempotencyKey);
  const identity = principalCommandIdentity(account(actor));
  return {
    ...identity,
    partition: partitionOf(r),
    deadline: context.deadline,
    receipt: {
      kind,
      key: context.idempotencyKey,
      digest: mediaCommandDigest(identity, kind, input),
    },
  };
}
function mediaCommandDigest(identity: ReturnType<typeof principalCommandIdentity>, kind: string, input: unknown) {
  return createHash('sha256')
    .update(canonicalize([identity, kind, input])!)
    .digest();
}
type Row = Awaited<ReturnType<typeof readStatement.run>>[number];
async function read(client: CommandTransaction, id: string, kind = 'media'): Promise<Row | null> {
  const rows = await readStatement.run(client, { route: route(id), id, kind });
  if (rows.length > 1) throw new GrantDeniedError();
  return rows[0] ?? null;
}

export async function reserveMedia(
  dependencies: MediaDependencies,
  actor: Actor,
  input: MediaReservationInput,
  context: RequestContext,
  newThreadTarget?: NewThreadMediaTarget,
): Promise<CommandOutcome<Readonly<{ mediaId: MediaId }>>> {
  const owner = account(actor);
  const newThread = 'newThread' in input ? input.newThread : undefined;
  if (Boolean(newThread) !== Boolean(newThreadTarget)) throw new TypeError('Invalid new-thread media target');
  if (newThread) {
    if (!owner.scopes.includes('media:create')) throw new GrantDeniedError();
    requestKey(newThread.idempotencyKey);
    if ('boardId' in newThread && newThreadTarget!.boardId !== newThread.boardId)
      throw new TypeError('Invalid new-thread policy');
  }
  const publication = newThread && 'placeId' in newThread ? newThread : undefined;
  const policy = publication ? publicationPolicyParameters({ ...publication, kind: 'discussion' }) : undefined;
  if (publication && !policy) throw new GrantDeniedError();
  const direct = publication !== undefined && publication.audienceId === undefined;
  const containerId = newThreadTarget?.thread.id ?? ('containerId' in input ? input.containerId : undefined);
  if (!containerId) throw new TypeError('Missing media container');
  const r = route(containerId);
  if (newThreadTarget && newThreadTarget.thread.route !== r) throw new TypeError('Invalid media target route');
  const avatar = input.purpose === 'avatar';
  const knowledge = input.purpose === 'knowledge-image';
  const ownerResource = { route: route(owner.accountId), id: owner.accountId };
  if (knowledge && (newThreadTarget || partitionOf(ownerResource.route) !== partitionOf(r)))
    throw new GrantDeniedError();
  const realm = input.purpose === 'realm-icon' || input.purpose === 'realm-banner';
  const zone = isZoneImagePurpose(input.purpose);
  if (realm && newThreadTarget) throw new GrantDeniedError();
  if (zone && (newThreadTarget || !dependencies.zoneImages)) throw new GrantDeniedError();
  if (avatar && (containerId !== owner.accountId || owner.clientId !== 'rezics-website' || newThreadTarget))
    throw new GrantDeniedError();
  if ((input.purpose !== 'post-image' && !knowledge && !avatar && !realm && !zone) || !imageTypes.has(input.mediaType))
    throw new TypeError('Invalid media purpose or type');
  length(input.byteCount);
  if (input.sha256 !== undefined) digest(input.sha256);
  const body = newThread
    ? {
        newThread,
        purpose: input.purpose,
        mediaType: input.mediaType,
        byteCount: input.byteCount,
        ...(input.sha256 === undefined ? {} : { sha256: input.sha256 }),
      }
    : {
        containerId,
        purpose: input.purpose,
        mediaType: input.mediaType,
        byteCount: input.byteCount,
        ...(input.sha256 === undefined ? {} : { sha256: input.sha256 }),
      };
  const mediaId = newId(r);
  const resource = { route: r, id: mediaId };
  let insertedTransaction: string | undefined;
  let preparedChain: MediaParent[] = [];
  let disclosure: (AccessCheck | null)[] = [];
  let boardRealmId: string | null = null;
  const participation = new WeakMap<AuthoritativeTime, RealmParticipationProof>();
  let boardRead: AccessCheck | undefined;
  let placeRead: AccessCheck | undefined;
  let placeWrite: AccessCheck | undefined;
  let audienceRead: Awaited<ReturnType<typeof preparePublicationAudienceRead>> | undefined;
  let subjectCheck: Awaited<ReturnType<typeof prepareThreadSubjectReferences>> | undefined;
  let knowledgeUpdate: AccessCheck | undefined;
  const board = newThreadTarget ? { route: route(newThreadTarget.boardId), id: newThreadTarget.boardId } : undefined;
  const place = publication ? { route: route(publication.placeId), id: publication.placeId } : undefined;
  const base = parentCreationAuthorization({
    access: dependencies.access,
    actor,
    action: zone ? 'zone:configure' : board ? 'thread:create' : realm ? 'realm:manage' : 'media:create',
    parent: {
      resource: knowledge ? ownerResource : ((direct ? place : board) ?? { route: r, id: containerId }),
      async validate(client, time) {
        if (zone) return dependencies.zoneImages!.writable(client, { route: r, id: containerId });
        if (knowledge)
          return (
            (await knowledgeMediaReservationParent(client, containerId, owner.accountId)) &&
            !!knowledgeUpdate &&
            (await knowledgeUpdate(client, time))
          );
        if (realm)
          return (
            (await readRealmHead.run(client, { route: r, id: containerId, at: authoritativeTimeValue(time) })) !== null
          );
        if (avatar) {
          const current = await readAccount.run(client, { route: r, account_id: containerId });
          return current !== null && current.state === 'active';
        }
        if (board) {
          const partition = await readPartition(client, partitionOf(board.route));
          if (!partition || partition.writeState === 'moved') return false;
          const current = await mediaParentBoard(client, board.id);
          if (current.purpose !== 'discussion') return false;
          if (publication && (
            (current.realm_id ?? GLOBAL_CONTEXT) !== publication.placeId ||
            (await readPublicationPolicyRow.run(client, policy!))?.board_id !== board.id ||
            (placeRead && !(await allowRealmRead(placeRead, client, time))) ||
            (placeWrite && !(await placeWrite(client, time))) ||
            (publication.placeId === GLOBAL_CONTEXT && !(await readGlobalContext.run(client, { route: 0, context_id: GLOBAL_CONTEXT })))
          )) return false;
          if (dependencies.realmParticipation && !realmParticipationMatches(participation.get(time), current.realm_id))
            throw new GrantDeniedError();
          if (publication?.audienceId)
            return !!audienceRead && (await audienceRead(client, board.id, current.visibility === 'published'));
          return current.visibility === 'published' || (!direct && (await boardRead!(client, time)));
        }
        const current = await mediaParentChain(client, containerId);
        if (current.length !== preparedChain.length) return false;
        for (let i = 0; i < current.length; i++) {
          const row = current[i]!;
          const before = preparedChain[i]!;
          if (
            row.id !== before.id ||
            row.kind !== before.kind ||
            row.visibility !== before.visibility ||
            row.security_revision !== before.security_revision ||
            row.thread_id !== before.thread_id ||
            row.parent_id !== before.parent_id ||
            row.publication_place_id !== before.publication_place_id ||
            row.publication_audience_id !== before.publication_audience_id
          )
            return false;
          const check = disclosure[i];
          if (check && !(await check(client, time))) return false;
        }
        if (placeRead && !(await allowRealmRead(placeRead, client, time))) return false;
        if (dependencies.realmParticipation && !realmParticipationMatches(participation.get(time), boardRealmId))
          throw new GrantDeniedError();
        return true;
      },
    },
    context: {
      pool: dependencies.pool,
      deadline: context.deadline,
      resource,
      creation: {
        async validate(tx, target, time) {
          const row = await read(tx, target.id);
          return (
            row !== null &&
            row.inserted_here === true &&
            row.transaction_id === insertedTransaction &&
            row.uploader_id === owner.accountId &&
            row.container_id === containerId &&
            row.reservation_request_id === context.idempotencyKey &&
            Date.parse(row.created_at!) === Date.parse(authoritativeTimeValue(time))
          );
        },
      },
    },
  });
  const authorization: CommandAuthorization = {
    ...base,
    async prepare(attempt) {
      if (knowledge) {
        knowledgeUpdate = await accessCheck(
          dependencies.access,
          actor,
          'account:update',
          ownerResource,
          commandAccessContext({ pool: dependencies.pool, deadline: context.deadline }, attempt),
        );
        return base.prepare!(attempt);
      }
      if (avatar || realm || zone) return base.prepare!(attempt);
      if (board) {
        if (!direct)
          boardRead = await accessCheck(dependencies.access, actor, 'board:read', board, {
            pool: dependencies.pool,
            deadline: context.deadline,
          });
        if (publication && place) {
          const accessContext = commandAccessContext({ pool: dependencies.pool, deadline: context.deadline }, attempt);
          if (publication.placeId !== GLOBAL_CONTEXT)
            placeRead = await accessCheck(dependencies.access, actor, 'realm:read',
              { ...place, eligibility: realmReadEligibility(place) }, accessContext);
          if (!direct)
            placeWrite = await accessCheck(dependencies.access, actor, 'thread:create', place, accessContext);
          if (publication.audienceId)
            audienceRead = await preparePublicationAudienceRead(dependencies.access, actor, dependencies.pool, context.deadline);
          if (publication.subjectId)
            subjectCheck = await prepareThreadSubjectReferences(
              dependencies, actor, [publication.subjectId], context.deadline, attempt,
            );
        }
        if (dependencies.realmParticipation) {
          const current = await mediaParentSnapshot(dependencies.pool, board.route, context.deadline, (client) =>
            mediaParentBoard(client, board.id),
          );
          const proof = await prepareRealmParticipation(
            dependencies.pool,
            dependencies.realmParticipation,
            actor,
            current.realm_id,
            attempt.time,
            context.deadline,
          );
          if (!proof.allowed) throw new GrantDeniedError();
          participation.set(attempt.time, proof);
        }
        return base.prepare!(attempt);
      }
      // Prepare private-ancestor formula evidence before the parent checkout.
      // Every retry resolves the bounded chain again; no resource connection is retained.
      preparedChain = await mediaParentSnapshot(dependencies.pool, r, context.deadline, (client) =>
        mediaParentChain(client, containerId),
      );
      disclosure = [];
      for (const row of preparedChain) {
        disclosure.push(
          row.visibility === 'published'
            ? null
            : await accessCheck(
                dependencies.access,
                actor,
                `${row.kind}:read`,
                { route: route(row.id), id: row.id },
                { pool: dependencies.pool, deadline: context.deadline },
              ),
        );
      }
      const thread = preparedChain.at(-1)!;
      const placeId = thread.publication_place_id!;
      boardRealmId = placeId === GLOBAL_CONTEXT ? null : placeId;
      if (boardRealmId) {
        const resource = { route: route(boardRealmId), id: boardRealmId };
        placeRead = await accessCheck(
          dependencies.access,
          actor,
          'realm:read',
          { ...resource, eligibility: realmReadEligibility(resource) },
          commandAccessContext({ pool: dependencies.pool, deadline: context.deadline }, attempt),
        );
      }
      const audienceId = thread.publication_audience_id;
      if (audienceId) {
        const resource = { route: route(audienceId), id: audienceId };
        const containerAudienceRead = await accessCheck(
          dependencies.access, actor, 'board:read', resource, { pool: dependencies.pool, deadline: context.deadline },
        );
        await mediaParentSnapshot(dependencies.pool, resource.route, context.deadline, async (client) => {
          const audience = await mediaParentBoard(client, audienceId);
          if (audience.realm_id !== boardRealmId ||
            (audience.visibility !== 'published' && !(await containerAudienceRead(client, attempt.time))))
            throw new GrantDeniedError();
        });
      }
      if (dependencies.realmParticipation) {
        const proof = await prepareRealmParticipation(
          dependencies.pool,
          dependencies.realmParticipation,
          actor,
          boardRealmId,
          attempt.time,
          context.deadline,
        );
        if (!proof.allowed) throw new GrantDeniedError();
        participation.set(attempt.time, proof);
      }
      // Release the board checkout before parent-at-T authorization and the new
      // media-only write/initializer. These independent anchors are not atomic.
      return base.prepare!(attempt);
    },
    async authorize(tx, attempt, evidence) {
      const mode = await base.authorize(tx, attempt, evidence);
      if (
        knowledge &&
        (!knowledgeUpdate ||
          !(await knowledgeUpdate(tx, attempt.time)) ||
          !(await knowledgeMediaReservationParent(tx, containerId, owner.accountId, true)))
      )
        throw new GrantDeniedError();
      if (newThreadTarget) {
        if (publication?.subjectId && !(await subjectCheck?.(tx, attempt.time))) throw new GrantDeniedError();
        const target = await readThreadTarget.run(tx, { route: r, id: containerId });
        if (target) throw new NewThreadTargetExistsError();
      }
      return mode;
    },
  };
  return runCommand(
    dependencies.pool,
    { ...options(actor, r, 'content.media.reserve', body, context), clock: dependencies.clock, authorization },
    async (tx, command) => {
      await reserveStatement.run(tx, {
        route: r,
        media_id: mediaId,
        container_id: containerId,
        uploader_id: owner.accountId,
        reservation_request_id: context.idempotencyKey,
        reservation_board_id: board?.id ?? null,
        reservation_place_id: publication?.placeId ?? null,
        reservation_subject_id: publication?.subjectId ?? null,
        purpose: body.purpose,
        media_type: body.mediaType,
        byte_count: body.byteCount,
        declared_sha256: body.sha256 ?? null,
        key: `m/${mediaId}/original`,
        at: authoritativeTimeValue(command.time),
        transaction_id: command.transactionId,
      });
      insertedTransaction = command.transactionId;
      await initializeResourceGrants(tx, { resource, type: 'content.media', creator: owner.accountId });
      return {
        value: { mediaId },
        events: [
          {
            type: 'com.rezics.content.media.reserved.v1',
            subject: mediaId,
            data: { mediaId, containerId, actorId: owner.accountId },
          },
        ],
      };
    },
  );
}

/** Observe current self-avatar upload admission. This is not a creation grant or receipt. */
export async function readAvatarUploadAdvice(
  dependencies: MediaDependencies,
  actor: Actor,
  deadline: number,
): Promise<AvatarUploadAdvice> {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const r = routeOf(actor.accountId);
  if (r === null) throw new ProblemError('not_found');
  const parent = { route: r, id: actor.accountId };
  let check: AccessCheck;
  try {
    // Prepare Access account/client/scope/epoch/requested-by evidence before the owner checkout.
    check = await accessCheck(dependencies.access, actor, 'media:create', parent, {
      pool: dependencies.pool,
      deadline,
    });
  } catch (error) {
    if (error instanceof AccessUnavailableError) throw new ProblemError('dependency_unavailable');
    throw error;
  }
  const observation: Omit<AvatarUploadAdvice, 'allowedActions'> = {
    viewerState: 'signed_in' as const,
    viewer: { accountId: actor.accountId },
    target: { containerId: actor.accountId, purpose: 'avatar' as const },
    constraints: { mediaTypes: AVATAR_UPLOAD_MEDIA_TYPES, maxByteCount: AVATAR_UPLOAD_MAX_BYTES },
  };
  try {
    const allowed = await withBoundedReadOnlyTransaction(
      dependencies.pool,
      deadline,
      async (client) => {
        const home = await readPartition(client, partitionOf(r));
        if (!home || home.writeState === 'moved') throw new ProblemError('partition_unavailable');
        const time = await mintReadTime(client, dependencies.clock);
        const current = await readAccountHome(client, r, actor.accountId);
        if (
          !current ||
          current.fenced ||
          !Number.isSafeInteger(actor.authnEpoch) ||
          actor.authnEpoch < 1 ||
          BigInt(actor.authnEpoch) < current.minimumAuthnEpoch
        )
          throw new ProblemError('not_found');
        return actor.clientId === 'rezics-website' && current.state === 'active' && (await check(client, time));
      },
      {
        deadlineError: () => new AccessUnavailableError('deadline'),
        mapError(error) {
          throwAccessUnavailable(error);
          return error;
        },
        isUncertainSettledQueryError: () => true,
      },
    );
    const allowedActions: AvatarUploadAdvice['allowedActions'] = allowed ? ['upload'] : [];
    return { ...observation, allowedActions };
  } catch (error) {
    if (error instanceof AccessUnavailableError) throw new ProblemError('dependency_unavailable');
    throw error;
  }
}

export async function completeMedia(
  dependencies: MediaDependencies,
  actor: Actor,
  mediaId: MediaId,
  input: MediaCompletionInput,
  context: RequestContext,
): Promise<CommandOutcome<Readonly<{ mediaId: MediaId; state: 'uploaded' }>>> {
  const owner = account(actor);
  const r = route(mediaId);
  if (owner.clientId !== 'rezics-website' || route(input.containerId) !== r) throw new GrantDeniedError();
  length(input.byteCount);
  digest(input.sha256);
  requestKey(input.reservationRequestId);
  const body = {
    containerId: input.containerId,
    reservationRequestId: input.reservationRequestId,
    byteCount: input.byteCount,
    sha256: input.sha256,
  };
  // Scope and current owner-role/grant authority are evaluated by the ONE Access formula.
  const base = await accessCommandAuthorization(
    dependencies.access,
    actor,
    'media:complete',
    { route: r, id: mediaId },
    { pool: dependencies.pool, deadline: context.deadline },
    () => new GrantDeniedError(),
  );
  let realmManagement: AccessCheck | null = null;
  let zoneConfiguration: AccessCheck | null = null;
  let knowledgeOwnerUpdate: AccessCheck | null = null;
  const authorization: CommandAuthorization = {
    ...base,
    async prepare(attempt) {
      const evidence = await base.prepare?.(attempt);
      const initial = await read(dependencies.pool, mediaId);
      knowledgeOwnerUpdate =
        initial?.purpose === 'knowledge-image'
          ? await accessCheck(
              dependencies.access,
              actor,
              'account:update',
              { route: route(owner.accountId), id: owner.accountId },
              commandAccessContext({ pool: dependencies.pool, deadline: context.deadline }, attempt),
            )
          : null;
      realmManagement =
        initial?.purpose === 'realm-icon' || initial?.purpose === 'realm-banner'
          ? await accessCheck(
              dependencies.access,
              actor,
              'realm:manage',
              { route: r, id: body.containerId },
              commandAccessContext({ pool: dependencies.pool, deadline: context.deadline }, attempt),
            )
          : null;
      zoneConfiguration =
        initial && isZoneImagePurpose(initial.purpose)
          ? await accessCheck(
              dependencies.access,
              actor,
              'zone:configure',
              { route: r, id: body.containerId },
              commandAccessContext({ pool: dependencies.pool, deadline: context.deadline }, attempt),
            )
          : null;
      return evidence;
    },
    async authorize(tx, attempt, evidence) {
      const mode = await base.authorize(tx, attempt, evidence);
      const row = await read(tx, mediaId);
      if (
        !row ||
        (row.purpose !== 'post-image' &&
          row.purpose !== 'knowledge-image' &&
          row.purpose !== 'avatar' &&
          row.purpose !== 'realm-icon' &&
          row.purpose !== 'realm-banner' &&
          !isZoneImagePurpose(row.purpose)) ||
        (row.purpose === 'avatar' && row.container_id !== owner.accountId) ||
        row.uploader_id !== owner.accountId ||
        row.container_id !== body.containerId ||
        row.reservation_request_id !== body.reservationRequestId ||
        Number(row.byte_count) !== body.byteCount ||
        (row.declared_sha256 !== null && row.declared_sha256 !== body.sha256) ||
        row.erased ||
        row.taken_down ||
        row.collection_pending
      )
        throw new GrantDeniedError();
      if (row.purpose === 'knowledge-image') {
        if (
          partitionOf(route(owner.accountId)) !== partitionOf(r) ||
          !knowledgeOwnerUpdate ||
          !(await knowledgeOwnerUpdate(tx, attempt.time)) ||
          !(await knowledgeMediaReservationParent(tx, body.containerId, owner.accountId, true))
        )
          throw new GrantDeniedError();
      }
      if (row.purpose === 'realm-icon' || row.purpose === 'realm-banner') {
        const current = await readRealmHead.run(tx, {
          route: r,
          id: body.containerId,
          at: authoritativeTimeValue(attempt.time),
        });
        if (!current || !realmManagement || !(await realmManagement(tx, attempt.time))) throw new GrantDeniedError();
      }
      if (
        isZoneImagePurpose(row.purpose) &&
        (!zoneConfiguration ||
          !dependencies.zoneImages ||
          !(await zoneConfiguration(tx, attempt.time)) ||
          !(await dependencies.zoneImages.writable(tx, { route: r, id: body.containerId })))
      )
        throw new GrantDeniedError();
      return mode;
    },
  };
  return runCommand(
    dependencies.pool,
    {
      ...options(actor, r, 'content.media.complete', [mediaId, body], context),
      clock: dependencies.clock,
      authorization,
    },
    async (tx, command) => {
      const rows = await completeStatement.run(tx, {
        route: r,
        media_id: mediaId,
        uploader_id: owner.accountId,
        container_id: body.containerId,
        reservation_request_id: body.reservationRequestId,
        byte_count: body.byteCount,
        sha256: body.sha256,
        transaction_id: command.transactionId,
      });
      if (rows.length !== 1) throw new GrantDeniedError();
      return {
        value: { mediaId, state: 'uploaded' as const },
        events: [
          {
            type: 'com.rezics.content.media.uploaded.v1',
            subject: mediaId,
            data: { mediaId, containerId: body.containerId, actorId: owner.accountId },
          },
        ],
      };
    },
  );
}
export async function readReservation(
  dependencies: MediaDependencies,
  mediaId: MediaId,
  context: ReadContext,
): Promise<MediaMetadata | null> {
  const actor = context.actor;
  const r = routeOf(mediaId);
  if (actor.kind !== 'account' || r === null) return null;
  if (!Number.isFinite(context.deadline)) throw new AccessUnavailableError('deadline');
  requireAccessDeadline(context.deadline);
  // Access preparation may read other homes; it must finish before either checkout.
  const check = await accessCheck(
    dependencies.access,
    actor,
    'media:read_reservation',
    { route: r, id: mediaId },
    { pool: dependencies.pool, deadline: context.deadline },
  );
  const observe = (expected?: Row) =>
    withBoundedReadOnlyTransaction(
      dependencies.pool,
      context.deadline,
      async (client) => {
        await partitionReadClient(client, partitionOf(r));
        const current = await read(client, mediaId);
        if (
          !current ||
          current.uploader_id !== actor.accountId ||
          (expected !== undefined && JSON.stringify(current) !== JSON.stringify(expected))
        )
          return null;
        return (await check(client)) ? current : null;
      },
      {
        deadlineError: () => new AccessUnavailableError('deadline'),
        mapError(error) {
          throwAccessUnavailable(error);
          return error;
        },
        isUncertainSettledQueryError: () => true,
      },
    );
  const initial = await observe();
  if (!initial) return null;
  // A fresh snapshot must admit the same reservation; a changed row is never substituted.
  const current = await observe(initial);
  const metadata = current ? reservationMetadata(mediaId, current) : null;
  requireAccessDeadline(context.deadline);
  return metadata;
}
function reservationMetadata(mediaId: MediaId, row: Row): MediaMetadata | null {
  if (
    row.container_id === null ||
    row.uploader_id === null ||
    row.key === null ||
    row.reservation_request_id === null ||
    row.state === null ||
    row.erased === null ||
    row.taken_down === null ||
    row.media_security_revision === null ||
    row.collection_pending === null ||
    row.created_at === null
  )
    return null;
  const variants: unknown = JSON.parse(row.variants_json);
  if (!Array.isArray(variants) || !variants.every(isVariant)) return null;
  const byteCount = row.byte_count === null ? null : Number(row.byte_count);
  if (byteCount !== null && (!Number.isSafeInteger(byteCount) || byteCount < 1 || byteCount > 20 * 1024 * 1024))
    return null;
  const metadata: MediaMetadataBase = {
    id: mediaId,
    route: route(mediaId),
    containerId: row.container_id,
    uploaderId: row.uploader_id,
    key: row.key,
    reservationRequestId: row.reservation_request_id,
    ...(row.declared_sha256 === null ? {} : { declaredSha256: row.declared_sha256 }),
    sha256: row.sha256,
    state: row.state,
    claimedAt: row.claimed_at,
    erased: row.erased,
    takenDown: row.taken_down,
    securityRevision: row.media_security_revision,
    collectionPending: row.collection_pending,
    createdAt: row.created_at,
    decision: row.decision,
    variants,
  };
  if (
    (row.purpose === 'post-image' ||
      row.purpose === 'knowledge-image' ||
      row.purpose === 'avatar' ||
      row.purpose === 'realm-icon' ||
      row.purpose === 'realm-banner' ||
      isZoneImagePurpose(row.purpose)) &&
    row.media_type !== null &&
    byteCount !== null
  )
    return { ...metadata, purpose: row.purpose, mediaType: row.media_type, byteCount };
  if (row.purpose !== 'cover') return null;
  const source = {
    containerId: row.container_id,
    sourceUrl: row.source_url,
    credit: row.credit,
    provenance: row.provenance,
  };
  if (!Value.Check(MediaImportRequestSchema, source) || checkMediaImportRequest(source).length > 0) return null;
  return {
    ...metadata,
    purpose: 'cover',
    mediaType: row.media_type,
    byteCount,
    rights: {
      license: source.credit.license,
      obligations: source.credit.obligations,
      attribution: `(c) ${source.credit.rightsHolder}; via [${source.credit.via.name}](${source.credit.via.url})`,
    },
    source: source.provenance,
  };
}
function isVariant(value: unknown): value is MediaVariant {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'format' in value &&
    (value.format === 'webp' || value.format === 'avif') &&
    'width' in value &&
    typeof value.width === 'number' &&
    Number.isSafeInteger(value.width) &&
    value.width > 0 &&
    'height' in value &&
    typeof value.height === 'number' &&
    Number.isSafeInteger(value.height) &&
    value.height > 0 &&
    'mediaType' in value &&
    value.mediaType === `image/${value.format}` &&
    'byteCount' in value &&
    typeof value.byteCount === 'number' &&
    Number.isSafeInteger(value.byteCount) &&
    value.byteCount > 0 &&
    'sha256' in value &&
    typeof value.sha256 === 'string' &&
    digestPattern.test(value.sha256) &&
    'key' in value &&
    typeof value.key === 'string'
  );
}
/** Legacy rows have no Board column. Reconstruct the exact opening reservation from its own receipt and write basis. */
async function legacyOpeningMedia(
  transaction: CommandTransaction,
  route: number,
  mediaIds: readonly string[],
  containerId: string,
  uploaderId: string,
  boardId: string,
): Promise<string[]> {
  const rows = await readLegacyOpeningMedia.run(transaction, {
    route,
    media_ids: [...mediaIds],
    container_id: containerId,
    uploader_id: uploaderId,
  });
  if (!rows.length) return [];
  const kind = 'content.media.reserve';
  const threadKey = currentCommandReceipt(transaction).key;
  const expected = new Map(
    rows.map((row) => [
      row.media_id,
      { row, keys: nativeReceiptKeyCandidates(transaction, kind, uploaderId, row.reservation_request_id) },
    ]),
  );
  const receipts = await readOpeningMediaReservationReceipts.run(transaction, {
    partition_no: partitionOf(route),
    uploader_id: uploaderId,
    receipt_keys: [...new Set([...expected.values()].flatMap(({ keys }) => keys))],
  });
  const proven = new Set<string>();
  for (const receipt of receipts) {
    const match = receipt.media_id === null ? undefined : expected.get(receipt.media_id);
    if (!match?.keys.includes(receipt.idempotency_key) || receipt.client_id === null) continue;
    const { row } = match;
    const digest = mediaCommandDigest(
      {
        principal: { kind: 'account', id: uploaderId },
        basis: { clientId: receipt.client_id, requestedBy: receipt.requested_by },
      },
      kind,
      {
        newThread: { boardId, idempotencyKey: threadKey },
        purpose: 'post-image',
        mediaType: row.media_type,
        byteCount: Number(row.byte_count),
        ...(row.declared_sha256 === null ? {} : { sha256: row.declared_sha256 }),
      },
    );
    if (digest.equals(receipt.request_digest)) proven.add(row.media_id);
  }
  return [...proven];
}

export async function claimMedia(transaction: CommandTransaction, input: ClaimMediaInput): Promise<void> {
  const command = currentCommand(transaction);
  const owner = account(input.author);
  const r = route(input.containerId);
  if (new Set(input.mediaIds).size !== input.mediaIds.length) throw new InvalidMediaClaimError();
  if (
    command.partition !== partitionOf(r) ||
    command.basis?.actorAccountId !== owner.accountId ||
    command.basis.clientId !== owner.clientId ||
    command.basis.requestedBy !== owner.requestedBy ||
    command.authorization?.mode !== 'execute' ||
    input.mediaIds.length > 32
  )
    throw new GrantDeniedError();
  if (input.reference?.kind === 'semantic_candidate') {
    if (
      input.itemId !== undefined ||
      input.revisionId !== undefined ||
      input.reference.subjectId !== input.containerId ||
      routeOf(input.reference.subjectId) !== r ||
      routeOf(input.reference.candidateId) !== r
    )
      throw new GrantDeniedError();
    // The cover port admits subject authority or the documented Global Context
    // statement:propose/subject:create authority. The latter can live on another
    // route; media, container and candidate still share this command's route.
    await claimCoverMedia(transaction, input);
    return;
  }
  if (
    input.reference !== undefined ||
    (command.authorization.action !== 'thread:create' && command.authorization.resource.route !== r) ||
    (command.authorization.action !== 'thread:create' &&
      command.authorization.action !== 'post:create' &&
      command.authorization.action !== 'post:revise') ||
    (command.authorization.action === 'thread:create' &&
      (input.boardId === undefined ||
        command.authorization.resource.id !== (input.publication?.audienceId ?? input.publication?.placeId ?? input.boardId) ||
        routeOf(command.authorization.resource.id) !== command.authorization.resource.route)) ||
    (command.authorization.action !== 'thread:create' && (input.boardId !== undefined || input.publication !== undefined)) ||
    (command.authorization.action === 'post:revise' && command.authorization.resource.id !== input.itemId) ||
    routeOf(input.itemId) !== r ||
    routeOf(input.revisionId) !== r
  )
    throw new GrantDeniedError();
  const ids = [...new Set(input.mediaIds)];
  if (ids.some((id) => routeOf(id) !== r)) throw new MediaUnavailableError();
  if (ids.length === 0) return;
  const newThread = command.authorization.action === 'thread:create';
  const legacyIds = newThread && !input.publication
    ? await legacyOpeningMedia(transaction, r, ids, input.containerId, owner.accountId, input.boardId!)
    : [];
  const rows = await claimStatement.run(transaction, {
    route: r,
    media_ids: ids,
    legacy_media_ids: legacyIds,
    container_id: input.containerId,
    uploader_id: owner.accountId,
    item_id: input.itemId,
    revision_id: input.revisionId,
    authorization_resource_id: command.authorization.resource.id,
    publication_place_id: input.publication?.placeId ?? null,
    publication_subject_id: input.publication?.subjectId ?? null,
    new_thread: newThread,
    at: authoritativeTimeValue(command.time),
  });
  if (rows.length !== ids.length) throw new MediaUnavailableError();
}
export function decideDownload(
  dependencies: MediaDependencies,
  mediaId: MediaId,
  actor: Actor,
  variant: DownloadVariant,
): Promise<DownloadDecision> {
  return downloadMedia(
    dependencies,
    mediaId,
    actor,
    variant,
    dependencies.downloadContext ?? { deadline: deadlineFor(2000) },
  );
}
export async function readMediaState(pool: Pool, mediaId: MediaId): Promise<MediaState | null> {
  if (routeOf(mediaId) === null) return null;
  return (await read(pool, mediaId))?.state ?? null;
}
export async function readCollectionFence(pool: Pool, mediaId: MediaId): Promise<boolean | null> {
  if (routeOf(mediaId) === null) return null;
  return (await read(pool, mediaId))?.collection_pending ?? null;
}
export type { MediaStorage } from './media-storage.ts';
