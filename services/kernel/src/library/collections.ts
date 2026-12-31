import {
  createCollectionPublicationEpisodes,
  retireCollectionPublicationWork,
  type CollectionPublicationEpisodes,
} from './collection-publication-episodes.ts';
import {
  destinationOf,
  copiedDestination,
  parsePlan,
  requireDestinations,
  type PlanStop,
} from './collection-destinations.ts';
import {
  prepareContinuation,
  readingOwner,
  setReadingChoice,
  startPlan,
  type ReadingUpdate,
} from './collection-reading.ts';
import {
  collectionTargetIdentity,
  isCatalogueTarget,
  isCollectionTarget,
  type CollectionTarget,
  type ReadingDestination,
} from '@rezics/operations/resource';
import {
  introductionPatch,
  readIntroduction,
  type CollectionPostCheck,
  type IntroductionPatch,
} from './collection-introduction.ts';
import { readableMemberTargets, sameMemberTarget } from './member-target.ts';
import { isDeepStrictEqual } from 'node:util';
import { writeCollectionMemberApplication } from './collection-member-applications.ts';
import { createBuiltinRuntime } from './builtin-runtime.ts';
import { isForeignReadNext, isReadNextCollection, readNextCollectionId } from './read-next.ts';
import { prepareBuiltinMaterialization } from './builtin-materialization.ts';
import { initializeCollectionMetadataHistory } from './collection-metadata-history.ts';
import { enterShelfWrite } from './shelf-counter-owner.ts';
import { createShelfCounters } from './shelf-counters.ts';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import pg, { type Pool, type PoolConfig } from 'pg';
import {
  readAccount,
  parentCreationAuthorization,
  initializeResourceGrants,
  resourceAuthorization,
  resourceAuthorizationPage,
  collectionMutationIsConcealed,
} from './access-port.ts';
import { shareAccount } from './access-port.ts';
import { deriveAccess } from './access-port.ts';
import { GrantDeniedError, LifecycleDeniedError } from '../access/contract/errors.ts';
import { installResourceRoleCatalogue, resourceRoleCatalogue } from './access-port.ts';
import type { KernelClock } from '../clock.ts';
import { configureReceiptKeys, receiptKeysFor } from '../command/receipt-key.ts';
import {
  authoritativeTimeValue,
  currentCommand,
  noEffect,
  principalCommandIdentity,
  runCommand,
  type CommandAttempt,
  type AuthoritativeTime,
  type CommandEvent,
  type CommandOutcome,
  type CommandTransaction,
} from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, AccessClient, AccountActor, Actor } from '../request/access.ts';
import type { ResourceReader } from '../resource/reader.ts';
import { deadlineFor } from '../request/deadline.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import type {
  Collection,
  CollectionMember,
  CollectionMemberEdit,
  CollectionVisibility,
  MemberPosition,
  MemberReordering,
} from './collection-model.ts';
import type { BulkReason, TerminalOutcome } from './bulk-contract.ts';
import {
  parseCollectionPrivateCopy,
  type CollectionCopyPreview,
  type CollectionCopySelection,
  type CollectionPrivateCopy,
} from './collection-private-copy-input.ts';
import {
  presentationSelection,
  preparePresentationSelection,
  type PresentationSelection,
} from './collection-presentation.ts';
import { CollectionOrderRepairRequired, planCollectionPlacement } from './collection-order-placement.ts';
import { assertCollectionOrderWritable, beginCollectionOrderRepair } from './collection-order.ts';
import { withCollectionOrderDeclaration } from './collection-order-bounds.ts';
import { withCollectionRetentionDeclaration } from './collection-retention-bounds.ts';
import { executeCollectionRetentionQuery } from './collection-retention-execution.ts';
import { consumeShelfMaintenance, shelfMaintenanceCommandPlan } from './shelf-maintenance-bounds.ts';
import { collectionMutationApplication } from './collection-mutation.ts';
import {
  deleteMember as deleteMemberRow,
  insertCollection,
  insertMember,
  readMember,
  moveMember as moveMemberRow,
  readCollection,
  readMemberDeletion,
  restoreMember as restoreMemberRow,
  respaceMembers,
  tombstoneCollection,
  restoreCollection as restoreCollectionRow,
  updateCollection as updateCollectionRow,
  updateMemberNote as updateMemberNoteRow,
} from './collection-store.ts';
import { createLibraryCommandRunner, libraryCommandReceiptDigestForActor } from './command-support.ts';
import { runLibraryCommand } from './library-command-execution.ts';
import { WORK_STEP_DEADLINE_MS } from './work-step-deadline.ts';
import { localOrderKeys } from './ordinal.ts';
import { sourceDestinationDigest } from './collection-copy-review.ts';
import { createCollectionBatchCommands } from './collection-batch.ts';
import { jsonParameter } from '../database/json.ts';
import copyAttribution from './collection-copy-attribution.sql';
import batchParents from './collection-batch-parents.sql';
import authorizationCollection from './collection-store-collection-authorization.sql';
import restoreWindow from './collection-store-collection-restore-window.sql';
import { resolveSubject } from './subject-anchor.ts';
import { recordPrivacyReduction } from '../semantic/public-filter-source.ts';
import {
  admitCollectionRule,
  authorizeCollectionRule,
  insertSavedCollection,
  parseCollectionRule,
  prepareCollectionRuleAuthority,
  prepareCollectionRuleWrite,
  readSavedCollectionRule,
  updateSavedCollectionRule,
  type AdmittedCollectionRule,
  type CollectionRule,
  type PreparedCollectionRuleWrite,
} from './collection-rules.ts';

const MAX_MEMBER_COUNT = 2_147_483_647;
const TITLE_LIMIT = 200;
const DESCRIPTION_LIMIT = 2_000;
const CURATED_SUMMARY_LIMIT = 250;
const NOTE_LIMIT = 1_000;
const COLLECTION_CREATE_KIND = 'library.collection.create';

type CollectionPatch = PresentationSelection & {
  introduction?: IntroductionPatch;
  revision: number;
  title?: string;
  description?: string | null;
  visibility?: CollectionVisibility;
};

type MemberDraft = {
  destination?: ReadingDestination;
  expectedVisibility?: CollectionVisibility;
  target: CollectionTarget;
  note?: string | null;
  after?: string | null;
  privateCollectionRevision?: number;
};

const writers = new WeakMap<Pool, Pool>();
const creationAccesses = new WeakMap<Access, Access>();

function digest(identity: unknown, kind: string, input: unknown): Buffer {
  const canonical = canonicalize([identity, kind, input]);
  if (typeof canonical !== 'string') throw new TypeError('Command input must be canonical JSON');
  return createHash('sha256').update(canonical).digest();
}

function notFound(): ProblemError {
  return new ProblemError('not_found');
}

function invalid(): ProblemError {
  return new ProblemError('invalid_request');
}

function codePoints(value: string): number {
  return Array.from(value).length;
}

function requiredText(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.includes('\0') || codePoints(value) < 1 || codePoints(value) > max) {
    throw invalid();
  }
  return value;
}

function optionalText(value: unknown, max: number): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || value.includes('\0') || codePoints(value) > max) throw invalid();
  return value;
}

function visibilityOf(value: unknown): CollectionVisibility {
  if (value !== 'private' && value !== 'unlisted' && value !== 'public') throw invalid();
  return value;
}

function revisionOf(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) throw invalid();
  return value;
}

function collectionRoute(id: unknown): number {
  if (typeof id !== 'string') throw notFound();
  const route = routeOf(id);
  if (route === null) throw notFound();
  return route;
}

function accountActor(actor: Actor): AccountActor {
  if (actor.kind !== 'account') throw notFound();
  return actor;
}

function listed(collection: { state: string; visibility: string }): boolean {
  return collection.state === 'active' && collection.visibility === 'public';
}

function positionOf(after: string | null | undefined): MemberPosition {
  if (after === undefined) return { kind: 'last' };
  if (after === null) return { kind: 'first' };
  collectionRoute(after);
  return { kind: 'after', memberId: after };
}

/** createPool refuses a second checkout while a command holds its connection.
 * Creation proof reads through the caller's pool; the insert uses another pool on the same database.
 */
function writerPool(pool: Pool): Pool {
  const existing = writers.get(pool);
  if (existing) return existing;
  const connectionString = pool.options.connectionString;
  if (!connectionString) throw new Error('Collection commands need a database connection string');
  const writer = new pg.Pool({
    connectionString,
    max: 4,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 1_000,
    allowExitOnIdle: true,
  } as PoolConfig);
  writer.on('error', () => {});
  configureReceiptKeys(writer, receiptKeysFor(pool));
  writers.set(pool, writer);
  return writer;
}

function collectionCreationAccess(access: Access): Access {
  const existing = creationAccesses.get(access);
  if (existing) return existing;
  const wrapped = deriveAccess(access, {
    async authorize(client, actor, action, resource, evidence, time) {
      if (
        action === 'collection:create' &&
        actor.kind === 'account' &&
        actor.scopes.includes('collection:create') &&
        resource.id === actor.accountId &&
        routeOf(actor.accountId) === resource.route
      ) {
        return true;
      }
      return access.authorize(client, actor, action, resource, evidence, time);
    },
  });
  const catalogue = resourceRoleCatalogue(access);
  if (catalogue) installResourceRoleCatalogue(wrapped, catalogue);
  creationAccesses.set(access, wrapped);
  return wrapped;
}

function collectionEvents(kind: 'updated' | 'deleted', collectionId: string, listingChanged: boolean): CommandEvent[] {
  const events: CommandEvent[] = [
    {
      type: `com.rezics.library.collection.${kind}.v1`,
      subject: collectionId,
      data: { collectionId },
    },
  ];
  if (listingChanged) {
    events.push({
      type: 'com.rezics.library.collection.listing.changed.v1',
      subject: collectionId,
      data: { collectionId },
    });
  }
  return events;
}

export async function recordPublicCollectionReduction(
  tx: CommandTransaction,
  route: number,
  collectionId: string,
  transactionId: string,
): Promise<void> {
  await recordPrivacyReduction(tx, {
    partition: partitionOf(route),
    transactionId,
    time: currentCommand(tx).time,
    cause: 'collection',
    affected: [{ kind: 'collection', route, collection: collectionId }],
    impacts: [{ kind: 'dependency', locator: { kind: 'collection', route, collection: collectionId } }],
  });
}

function memberEvent(collectionId: string, memberId: string, target: CollectionTarget): CommandEvent {
  return {
    type: 'com.rezics.library.collection.member.changed.v1',
    subject: collectionId,
    data: { collectionId, memberId, target },
  };
}

function accountAttempt(tx: CommandTransaction): CommandAttempt {
  const live = currentCommand(tx);
  const basis = live.basis;
  if (!basis || !('actorAccountId' in basis) || basis.actorAccountId === null) throw new GrantDeniedError();
  return Object.freeze({
    partition: live.partition,
    basis,
    time: live.time,
    ...(live.commandWork ? { commandWork: live.commandWork } : {}),
  });
}

async function touchCollection(
  tx: CommandTransaction,
  route: number,
  collectionId: string,
  time: string,
  transactionId: string,
  structural = false,
): Promise<number> {
  const updated = await tx.query<{ revision: number }>(
    `UPDATE library.collection
        SET updated_at = $1::timestamptz, transaction_id = $2::uuid,
            revision = revision + $5::integer, source_generation = source_generation + $5::integer
      WHERE route = $3 AND collection_id = $4 AND state = 'active'
      RETURNING revision`,
    [time, transactionId, route, collectionId, Number(structural)],
  );
  if (updated.rows.length !== 1) throw notFound();
  return updated.rows[0]!.revision;
}

async function activeCollection(
  tx: CommandTransaction,
  route: number,
  collectionId: string,
  expectedRevision?: number,
): Promise<Collection> {
  const current = await readCollection(tx, route, collectionId);
  if (!current || current.state !== 'active') throw notFound();
  if (expectedRevision !== undefined && current.revision !== expectedRevision) throw new ProblemError('conflict');
  return current;
}

export type CollectionBulkAddEffect = Readonly<{
  state: TerminalOutcome;
  reason: BulkReason | null;
  resultingMemberId: string | null;
  events: readonly CommandEvent[];
}>;

/** Apply the bulk skip-present variant inside its owning native Collection command. */
export async function addCollectionMemberIfAbsentNative(
  tx: CommandTransaction,
  actor: AccountActor,
  collectionId: string,
  subjectId: string,
  command: { transactionId: string; time: string },
): Promise<CollectionBulkAddEffect> {
  const route = collectionRoute(collectionId);
  const first = await activeCollection(tx, route, collectionId);
  if (first.curatorAccountId === null || isForeignReadNext(first, actor.accountId)) throw new GrantDeniedError();
  try {
    await shareAccount(tx, first.curatorAccountId);
  } catch (error) {
    if (error instanceof LifecycleDeniedError) throw new GrantDeniedError();
    throw error;
  }
  await enterShelfWrite({ client: tx, route, accountId: first.curatorAccountId });

  const current = await activeCollection(tx, route, collectionId);
  if (current.curatorAccountId !== first.curatorAccountId) throw new GrantDeniedError();
  if (current.membershipKind !== 'curated' || current.builtinKind !== null)
    return { state: 'failed', reason: 'dependency_unavailable', resultingMemberId: null, events: [] };

  const represented = await tx.query(
    `SELECT 1 FROM library.collection_member
     WHERE route=$1 AND collection_id=$2 AND subject_id=$3 AND deletion_id IS NULL LIMIT 1`,
    [route, collectionId, subjectId],
  );
  if (represented.rows.length > 0) return { state: 'no_effect', reason: null, resultingMemberId: null, events: [] };
  if (current.memberCount >= MAX_MEMBER_COUNT)
    return { state: 'failed', reason: 'collection_full', resultingMemberId: null, events: [] };

  try {
    await assertCollectionOrderWritable(tx, route, collectionId);
  } catch (error) {
    if (error instanceof CollectionOrderRepairRequired)
      return { state: 'failed', reason: 'dependency_unavailable', resultingMemberId: null, events: [] };
    throw error;
  }
  const memberId = newId(route);
  const placed = await placeInCollection(tx, route, collectionId, positionOf(undefined), memberId, false);
  if (placed.respace.length > 0) {
    await tx.query('SET CONSTRAINTS library.collection_member_ordinal_key DEFERRED');
    const epoch = await respaceMembers(tx, route, collectionId, placed.respace, command);
    if (epoch === null) return { state: 'conflict', reason: 'revision_mismatch', resultingMemberId: null, events: [] };
  }
  const value = await insertMember(
    tx,
    route,
    collectionId,
    { id: memberId, target: { family: 'subject', id: subjectId }, note: null, ordinalKey: placed.ordinalKey },
    command,
  );
  if (!value) {
    const latest = await readCollection(tx, route, collectionId);
    if (latest && latest.memberCount >= MAX_MEMBER_COUNT)
      return { state: 'failed', reason: 'collection_full', resultingMemberId: null, events: [] };
    throw notFound();
  }
  return {
    state: 'applied',
    reason: null,
    resultingMemberId: value.id,
    events: [memberEvent(collectionId, value.id, value.target)],
  };
}

export function createCollectionCommands(config: {
  checkCollectionPost?: CollectionPostCheck;
  readResources?: ResourceReader;
  pool: Pool;
  access: Access;
  clock?: KernelClock;
  routeKey?: Uint8Array;
  publication?: CollectionPublicationEpisodes;
  readPrivateCopySelection?: (
    owner: AccountActor,
    sourceCollectionId: string,
    input: CollectionCopySelection,
    deadline: number,
  ) => Promise<CollectionCopyPreview>;
}) {
  const { pool, access, clock } = config;
  const owned = createLibraryCommandRunner({ pool: writerPool(pool), ...(clock ? { clock } : {}) });
  const creation = collectionCreationAccess(access);

  return {
    createCollection,
    beginCollectionPublication: createCollectionPublicationEpisodes(config).begin,
    updateCollection,
    updateCollectionRule,
    deleteCollection,
    restoreCollection,
    addMember,
    moveMember,
    updateMemberNote,
    updateMemberReading,
    setMemberApplication,
    removeMember,
    restoreMember,
    ...createCollectionBatchCommands(config, mutate),
  };

  function creationAuthorization(
    actor: AccountActor,
    route: number,
    id: string,
    inserted: () => { transactionId: string; at: string } | null,
  ) {
    const resource = Object.freeze({ route, id });
    return parentCreationAuthorization({
      access: creation,
      actor,
      action: 'collection:create',
      parent: {
        resource: Object.freeze({ route, id: actor.accountId }),
        async validate(client, time) {
          authoritativeTimeValue(time);
          const account = await readAccount(client, route, actor.accountId);
          return account !== null && account.kind === 'actor' && account.state === 'active' && !account.fenced;
        },
      },
      context: {
        pool,
        deadline: deadlineFor(WORK_STEP_DEADLINE_MS),
        resource,
        creation: {
          async validate(inner, target, time) {
            const provenance = inserted();
            if (!provenance || target.route !== route || target.id !== id) return false;
            authoritativeTimeValue(time);
            const found = await inner.query(
              `SELECT 1
                     FROM library.collection
                    WHERE route = $1 AND collection_id = $2 AND curator_account_id = $3
                      AND revision = 1 AND state = 'active'
                      AND transaction_id = $4 AND created_at = $5::timestamptz
                      AND xmin = pg_current_xact_id()::xid`,
              [route, id, actor.accountId, provenance.transactionId, provenance.at],
            );
            return found.rows.length === 1;
          },
        },
      },
    });
  }

  async function createCollection(
    actor: Actor,
    draft: PresentationSelection & { title: string; description?: string | null; visibility: CollectionVisibility } & (
        | { membershipKind?: 'curated'; copy?: CollectionPrivateCopy; plan?: readonly PlanStop[]; readNextFor?: string }
        | { membershipKind: 'dynamic'; rule: unknown }
      ),
    requestKey: string,
    reviewedReleaseDigest?: string,
    deadline = deadlineFor(WORK_STEP_DEADLINE_MS),
  ): Promise<CommandOutcome<Collection>> {
    const title = requiredText(draft.title, TITLE_LIMIT);
    const description =
      draft.description === undefined
        ? null
        : optionalText(
            draft.description,
            draft.membershipKind === 'dynamic' ? DESCRIPTION_LIMIT : CURATED_SUMMARY_LIMIT,
          );
    const visibility = visibilityOf(draft.visibility);
    const selection = presentationSelection(draft);
    if (draft.membershipKind === 'dynamic' && selection.capabilities !== undefined) throw invalid();
    const rule = draft.membershipKind === 'dynamic' ? parseCollectionRule(draft.rule) : null;
    if (rule?.geo && visibility !== 'private') throw new ProblemError('unsupported_query');
    const copy =
      'copy' in draft && draft.copy !== undefined
        ? parseCollectionPrivateCopy(draft.copy, (note) => requiredText(note, NOTE_LIMIT))
        : null;
    const plan =
      'plan' in draft && draft.plan !== undefined
        ? parsePlan(draft.plan, (note) => optionalText(note, NOTE_LIMIT))
        : null;
    if ((copy || plan) && (visibility !== 'private' || rule || (copy && plan))) throw invalid();
    const readNextFor = 'readNextFor' in draft ? draft.readNextFor : undefined;
    if (readNextFor !== undefined) {
      if (readNextFor !== accountActor(actor).accountId) throw new GrantDeniedError();
      if (visibility !== 'private' || rule || copy || plan) throw invalid();
    }
    const input = {
      title,
      description,
      visibility,
      ...selection,
      ...(readNextFor === undefined ? {} : { readNextFor }),
      ...(reviewedReleaseDigest === undefined ? {} : { reviewedReleaseDigest }),
      ...(draft.membershipKind === 'dynamic' ? { membershipKind: 'dynamic', rule: draft.rule } : {}),
      ...(copy ? { copy } : {}),
      ...(plan ? { plan } : {}),
    };
    const route = actor.kind === 'account' ? routeOf(actor.accountId) : null;
    const id = readNextFor === undefined ? newId(route ?? 1) : readNextCollectionId(readNextFor);
    let provenance: { transactionId: string; at: string } | null = null;

    if (copy || plan) {
      const replay = await owned.ownAccountReceiptOnly<undefined, Collection>(actor, {
        action: 'collection:create',
        kind: COLLECTION_CREATE_KIND,
        requestKey,
        deadline,
        digest: libraryCommandReceiptDigestForActor(actor, COLLECTION_CREATE_KIND, input),
        async prepare() {},
        async authorize() {},
      });
      if (replay) return replay;
    }

    if (rule && visibility !== 'private') {
      if (!config.publication) throw new ProblemError('dependency_unavailable');
      if (actor.kind !== 'account' || route === null) throw new GrantDeniedError();
      const failure = await preparePresentationSelection(config, actor, selection, deadlineFor(WORK_STEP_DEADLINE_MS));
      if (failure) throw failure;
      const admitted = await admitCollectionRule(pool, rule);
      const result = await config.publication.begin(actor, { collectionId: id, revision: 1, visibility }, requestKey, {
        input,
        rule: { ...admitted, revision: 1, collectionRevision: 1, sourceGeneration: '1' },
        authorization: creationAuthorization(actor, route, id, () => provenance),
        async materialize(tx) {
          provenance = null;
          const command = currentCommand(tx);
          const at = authoritativeTimeValue(command.time);
          const shelf = { client: tx, route, accountId: actor.accountId };
          await enterShelfWrite(shelf);
          // The pending header advertises intent; only COMPLETE output can supply shared members.
          await insertSavedCollection(
            tx,
            route,
            {
              id,
              curatorAccountId: actor.accountId,
              title,
              description,
              visibility,
              ...selection,
            },
            admitted,
            { transactionId: command.transactionId, time: at },
          );
          await createShelfCounters().collection(shelf, 1);
          provenance = { transactionId: command.transactionId, at };
          await initializeResourceGrants(tx, {
            resource: { route, id },
            type: 'library.collection',
            creator: actor.accountId,
          });
          return activeCollection(tx, route, id);
        },
      });
      if (!result.value.collection) throw new ProblemError('dependency_unavailable');
      return { ...result, value: result.value.collection };
    }

    return owned.ownAccountPrepared(
      actor,
      {
        action: 'collection:create',
        kind: COLLECTION_CREATE_KIND,
        requestKey,
        input,
        ...(copy || plan ? { deadline } : {}),
        async prepare(attempt) {
          const failure = await preparePresentationSelection(
            config,
            actor,
            selection,
            deadlineFor(WORK_STEP_DEADLINE_MS),
            reviewedReleaseDigest,
          );
          const admitted = rule ? await admitCollectionRule(pool, rule) : null;
          const checks =
            admitted && actor.kind === 'account'
              ? await prepareCollectionRuleAuthority(
                  config,
                  actor,
                  admitted.filter,
                  attempt,
                  deadlineFor(WORK_STEP_DEADLINE_MS),
                  admitted.geo,
                )
              : [];
          let copied: CollectionCopyPreview | null = null;
          let copyFailure: { cause: unknown } | undefined;
          if (plan) {
            try {
              await requireDestinations(config, accountActor(actor), plan, deadline);
            } catch (cause) {
              copyFailure = { cause };
            }
          } else if (copy) {
            try {
              if (!config.readPrivateCopySelection) throw new ProblemError('dependency_unavailable');
              copied = await config.readPrivateCopySelection(
                accountActor(actor),
                copy.sourceCollectionId,
                { sourceRevision: copy.sourceRevision, memberIds: copy.memberIds },
                deadline,
              );
              if (copied.previewSha256 !== copy.previewSha256) throw new ProblemError('conflict');
            } catch (cause) {
              // A receipt may have completed after preflight. Source admission gates only a fresh effect.
              copyFailure = { cause };
            }
          }
          return { failure, admitted, checks, copied, copyFailure };
        },
      },
      async (tx, command, prepared) => {
        if (actor.kind !== 'account' || route === null) throw new GrantDeniedError();
        if (prepared.failure) throw prepared.failure;
        if (prepared.copyFailure) throw prepared.copyFailure.cause;
        provenance = null;
        const resource = Object.freeze({ route, id });
        const authorization = creationAuthorization(actor, route, id, () => provenance);
        const attempt = accountAttempt(tx);
        const proof = await authorization.prepare!(attempt);
        if ((await authorization.authorize(tx, attempt, proof)) !== 'execute') throw new GrantDeniedError();
        const shelfWrite = { client: tx, route, accountId: actor.accountId };
        await enterShelfWrite(shelfWrite);
        const at = authoritativeTimeValue(command.time);
        const collectionDraft = { id, curatorAccountId: actor.accountId, title, description, visibility, ...selection };
        const context = { transactionId: command.transactionId, time: at };
        let value: Collection;
        if (prepared.admitted) {
          await insertSavedCollection(tx, route, collectionDraft, prepared.admitted, context);
          value = await activeCollection(tx, route, id);
        } else {
          try {
            value = await insertCollection(tx, route, collectionDraft, context);
          } catch (error) {
            // Two first adds can race. Only the creator can append using its creation receipt.
            if (
              readNextFor !== undefined &&
              error !== null &&
              typeof error === 'object' &&
              'code' in error &&
              error.code === '23505' &&
              'constraint' in error &&
              error.constraint === 'collection_pkey'
            )
              throw new ProblemError('conflict');
            throw error;
          }
        }
        await createShelfCounters().collection(shelfWrite, 1);
        provenance = { transactionId: command.transactionId, at };
        await initializeResourceGrants(tx, { resource, type: 'library.collection', creator: actor.accountId });
        await authorization.finalize!(tx, attempt, proof);
        const events = [...collectionEvents('updated', id, visibility === 'public')];
        if (prepared.copied || plan) {
          const copied = prepared.copied;
          // The source read restores native order. Only the original occurrence identifies the student's note.
          const notes = new Map(copy?.notes?.map(({ memberId, note }) => [memberId, note] as const));
          const initial = copied
            ? copied.members.map((member) => ({
                target: member.target,
                destination: copiedDestination(member.destination),
                note: notes.get(member.id) ?? null,
              }))
            : plan!.map(({ subjectId, destination, note }) => ({
                target: { family: 'subject' as const, id: subjectId },
                destination,
                note,
              }));
          const keys = localOrderKeys(null, null, initial.length);
          if (!keys) throw new Error('Could not assign initial Collection member order');
          const ids = initial.map(() => newId(route));
          if (copied) {
            const pairs = copied.members.map((member, index) => ({
              original: member.id,
              copy: ids[index]!,
              digest: copied.noteDigests[index]!,
              destinationDigest: sourceDestinationDigest(member.id, member.destination),
            }));
            await copyAttribution.run(tx, {
              route,
              id,
              source_id: copied.source.id,
              selection: jsonParameter({ revision: copied.source.revision, pairs }),
            });
          }
          for (const [index, { target, destination, note }] of initial.entries()) {
            const memberId = ids[index]!;
            const added = await insertMember(
              tx,
              route,
              id,
              { id: memberId, target, note, ordinalKey: keys[index]!, ...(destination ? { destination } : {}) },
              context,
            );
            if (!added) throw new Error('Could not insert an initial Collection member');
            events.push(memberEvent(id, memberId, added.target));
          }
          if (plan) await startPlan(tx, { route, account_id: actor.accountId, collection_id: id }, ids[0]!);
          value = await activeCollection(tx, route, id);
        }
        return { value, events };
      },
      async (tx, attempt, prepared) => {
        if (!prepared.admitted) return;
        await authorizeCollectionRule(tx, attempt, prepared.checks);
      },
    );
  }

  async function mutate<T>(
    actor: Actor,
    collectionId: string,
    action: 'collection:update' | 'collection:delete',
    kind: string,
    requestKey: string,
    input: unknown,
    body: (
      tx: CommandTransaction,
      command: { transactionId: string; time: string; rule?: AdmittedCollectionRule },
      route: number,
    ) => Promise<{ value: T; events: readonly CommandEvent[] }>,
    destinationCollectionId?: string,
    prepareMembers?: (time: AuthoritativeTime) => Promise<void>,
    selection?: PresentationSelection,
    rule?: CollectionRule,
    allowDeleted = false,
  ): Promise<CommandOutcome<T>> {
    const route = collectionRoute(collectionId);
    const owner = accountActor(actor);
    if (
      owner.scopes.includes(action) &&
      (kind.startsWith('library.collection.member') ||
        kind === 'library.collection.delete' ||
        kind === 'library.collection.rule.update')
    ) {
      const builtins = createBuiltinRuntime({ pool });
      if (await builtins.read(owner, collectionId, action))
        throw new ProblemError(kind === 'library.collection.delete' ? 'conflict' : 'dynamic_membership_immutable');
      if (destinationCollectionId && (await builtins.read(owner, destinationCollectionId, action)))
        throw new ProblemError('dynamic_membership_immutable');
    }
    const identity = principalCommandIdentity(owner);
    const concealedAttempts = new WeakSet<AuthoritativeTime>();
    const normalAccess = destinationCollectionId
      ? resourceAuthorizationPage({
          access,
          actor: owner,
          action,
          anchor: {
            route,
            resourceType: 'library.collection',
            ids: Object.freeze([collectionId, destinationCollectionId].sort()),
            async validate(client, time) {
              authoritativeTimeValue(time);
              const rows = await batchParents.run(client, { route, ids: [collectionId, destinationCollectionId] });
              if (rows.length !== 2 || rows.some((row) => row.state !== 'active')) throw notFound();
              if (rows.some((row) => row.membershipKind !== 'curated'))
                throw new ProblemError('dynamic_membership_immutable');
              if (rows[0]!.curatorAccountId !== rows[1]!.curatorAccountId)
                throw new ProblemError('collection_move_unsupported');
              if (
                rows.some((collection) =>
                  collectionMutationIsConcealed({
                    actorAccountId: owner.accountId,
                    curatorAccountId: collection.curatorAccountId,
                    visibility: collection.visibility,
                  }),
                )
              )
                concealedAttempts.add(time);
              return true;
            },
          },
          context: { pool, deadline: deadlineFor(WORK_STEP_DEADLINE_MS), partition: partitionOf(route) },
        })
      : resourceAuthorization({
          access,
          actor: owner,
          action,
          anchor: {
            resource: { route, id: collectionId },
            async validate(client, time) {
              const collection = await authorizedCollection(client, route, collectionId, time, allowDeleted);
              if (
                collectionMutationIsConcealed({
                  actorAccountId: owner.accountId,
                  curatorAccountId: collection.curatorAccountId,
                  visibility: collection.visibility,
                })
              )
                concealedAttempts.add(time);
              return true;
            },
          },
          context: { pool, deadline: deadlineFor(WORK_STEP_DEADLINE_MS), partition: partitionOf(route) },
        });
    const failures = new WeakMap<object, ProblemError | null>();
    const rules = new WeakMap<AuthoritativeTime, PreparedCollectionRuleWrite>();
    const authorization: typeof normalAccess = {
      ...normalAccess,
      async prepare(attempt) {
        let proof: unknown;
        try {
          proof = await normalAccess.prepare!(attempt);
        } catch (error) {
          // Translate only after Access has evaluated current account and grant evidence.
          if (concealedAttempts.has(attempt.time) && error instanceof GrantDeniedError) throw notFound();
          throw error;
        }
        if (concealedAttempts.has(attempt.time)) throw notFound();
        if (selection)
          failures.set(
            attempt.time,
            await preparePresentationSelection(config, owner, selection, deadlineFor(WORK_STEP_DEADLINE_MS)),
          );
        try {
          await prepareMembers?.(attempt.time);
          if (rule) {
            rules.set(
              attempt.time,
              await prepareCollectionRuleWrite(config, owner, rule, attempt, deadlineFor(WORK_STEP_DEADLINE_MS)),
            );
          }
        } catch (error) {
          if (!(error instanceof ProblemError)) throw error;
          failures.set(attempt.time, error);
        }
        return proof;
      },
      async authorize(tx, attempt, proof) {
        const mode = await normalAccess.authorize(tx, attempt, proof);
        const collection = await authorizedCollection(tx, route, collectionId, attempt.time, allowDeleted);
        if (
          collectionMutationIsConcealed({
            actorAccountId: owner.accountId,
            curatorAccountId: collection.curatorAccountId,
            visibility: collection.visibility,
          })
        )
          throw notFound();
        if (
          (kind.startsWith('library.collection.member') || kind === 'library.collection.order.repair.begin') &&
          collection.membershipKind === 'dynamic'
        )
          throw new ProblemError('dynamic_membership_immutable');
        if (kind === 'library.collection.member.reading' && !readingOwner(owner, collection)) throw notFound();
        if (rule) {
          if (collection.membershipKind !== 'dynamic' || collection.builtinKind != null || !collection.hasSavedRule)
            throw new ProblemError('dynamic_membership_immutable');
          if (collection.curatorAccountId !== owner.accountId) throw new GrantDeniedError();
          const failure = failures.get(attempt.time);
          if (failure) throw failure;
          const prepared = rules.get(attempt.time);
          if (!prepared) throw new Error('Missing native Collection rule preparation');
          await authorizeCollectionRule(tx, attempt, prepared.checks);
        }
        try {
          // Keep the immutable curator live through commit, including receipt replay.
          if (collection.curatorAccountId === null) throw new GrantDeniedError();
          await shareAccount(tx, collection.curatorAccountId);
        } catch (error) {
          if (error instanceof LifecycleDeniedError) throw new GrantDeniedError();
          throw error;
        }
        return mode;
      },
    };
    try {
      const operationPath =
        kind === 'library.collection.delete'
          ? 'deleteCommand'
          : kind === 'library.collection.restore'
            ? 'restoreCommand'
            : null;
      const commandOptions = {
        ...identity,
        partition: partitionOf(route),
        deadline: deadlineFor(WORK_STEP_DEADLINE_MS),
        ...(clock ? { clock } : {}),
        receipt: { kind, key: requestKey, digest: digest(identity, kind, input) },
        authorization,
      };
      const dispatch = () =>
        runCommand(pool, commandOptions, async (tx, command) => {
          const current = await authorizedCollection(tx, route, collectionId, command.time, allowDeleted);
          if (current.curatorAccountId === null) throw new GrantDeniedError();
          await enterShelfWrite({ client: tx, route, accountId: current.curatorAccountId });
          const failure = failures.get(command.time);
          if (failure) throw failure;
          const preparedRule = rules.get(command.time);
          if (preparedRule?.failure) throw preparedRule.failure;
          if (kind !== 'library.collection.order.repair.begin' && kind !== 'library.collection.delete') {
            for (const id of [
              ...new Set([collectionId, ...(destinationCollectionId ? [destinationCollectionId] : [])]),
            ].sort())
              await assertCollectionOrderWritable(tx, route, id);
          }
          return body(
            tx,
            {
              transactionId: command.transactionId,
              time: authoritativeTimeValue(command.time),
              ...(preparedRule?.rule ? { rule: preparedRule.rule } : {}),
            },
            route,
          );
        });
      const bindCommonCommand = () =>
        consumeShelfMaintenance(
          'collection.command',
          shelfMaintenanceCommandPlan(pool, commandOptions).total,
          dispatch,
        );
      return await (operationPath ? withCollectionRetentionDeclaration(operationPath, bindCommonCommand) : dispatch());
    } catch (error) {
      if (!(error instanceof CollectionOrderRepairRequired)) throw error;
      const repairKind = 'library.collection.order.repair.begin';
      // Keep admission separate from the failed mutation, including its receipt
      // namespace and authoritative authorization time. No Actor is retained.
      const repairKey = digest(identity, repairKind, { requestKey, kind, input, fence: error.fence }).toString('hex');
      await runLibraryCommand(
        () =>
          mutate(
            actor,
            error.collectionId,
            'collection:update',
            repairKind,
            repairKey,
            { collectionId: error.collectionId, originalKind: kind, originalKey: requestKey, fence: error.fence },
            (tx, _command, repairRoute) => beginCollectionOrderRepair(tx, repairRoute, error.collectionId),
          ),
        (dispatch) => withCollectionOrderDeclaration('begin', dispatch),
      );
      throw new ProblemError('dependency_unavailable');
    }
  }

  async function updateCollectionRule(
    actor: Actor,
    id: string,
    input: { revision: number; filter?: unknown; geo?: unknown; sort?: string; source?: unknown },
    requestKey: string,
  ): Promise<CommandOutcome<Collection>> {
    const revision = input.revision === 0 ? 0 : revisionOf(input.revision);
    const rule = parseCollectionRule({
      ...(input.filter === undefined ? {} : { filter: input.filter }),
      ...(input.geo === undefined ? {} : { geo: input.geo }),
      ...(input.sort === undefined ? {} : { sort: input.sort }),
      ...(input.source === undefined ? {} : { source: input.source }),
    });
    return mutate(
      actor,
      id,
      'collection:update',
      'library.collection.rule.update',
      requestKey,
      {
        collectionId: id,
        revision,
        ...(input.filter === undefined ? {} : { filter: input.filter }),
        ...(input.geo === undefined ? {} : { geo: input.geo }),
        ...(input.sort === undefined ? {} : { sort: input.sort }),
        ...(input.source === undefined ? {} : { source: input.source }),
      },
      async (tx, command, route) => {
        if (!command.rule) throw new Error('Missing admitted Collection rule');
        const previous = await activeCollection(tx, route, id);
        if (command.rule.geo && previous.visibility !== 'private') throw new ProblemError('unsupported_query');
        const result = await collectionMutationApplication().updateRule(
          tx,
          { before: previous, revision },
          {
            conflict() {
              throw new ProblemError('conflict');
            },
            async unchanged() {
              const saved = await readSavedCollectionRule(tx, route, id);
              return (
                !!saved &&
                isDeepStrictEqual(saved.filter, command.rule!.filter) &&
                isDeepStrictEqual(saved.geo, command.rule!.geo) &&
                saved.sort === command.rule!.sort &&
                saved.source.kind === command.rule!.source.kind &&
                saved.releaseDigest === command.rule!.releaseDigest
              );
            },
            write: () => updateSavedCollectionRule(tx, route, id, revision, command.rule!, command),
            retirePublication: () => retireCollectionPublicationWork(tx, route, id),
            readCurrent: () => activeCollection(tx, route, id),
            reducePublicSource: () => recordPublicCollectionReduction(tx, route, id, command.transactionId),
          },
        );
        return { value: result.value, events: collectionEvents('updated', id, result.changed && listed(previous)) };
      },
      undefined,
      undefined,
      undefined,
      rule,
    );
  }

  async function updateCollection(
    actor: Actor,
    id: string,
    patch: CollectionPatch,
    requestKey: string,
  ): Promise<CommandOutcome<Collection>> {
    const selection = presentationSelection(patch);
    const introduction = patch.introduction === undefined ? undefined : introductionPatch(patch.introduction);
    const target = introduction?.target;
    const revision = patch.revision === 0 ? 0 : revisionOf(patch.revision);
    const title = patch.title === undefined ? undefined : requiredText(patch.title, TITLE_LIMIT);
    const description =
      patch.description === undefined ? undefined : optionalText(patch.description, DESCRIPTION_LIMIT);
    const visibility = patch.visibility === undefined ? undefined : visibilityOf(patch.visibility);
    const input = {
      id,
      revision,
      title: title ?? null,
      description: description ?? null,
      ...(introduction && { introduction: introduction.changes }),
      visibility: visibility ?? null,
      ...selection,
      present: {
        title: title !== undefined,
        description: description !== undefined,
        visibility: visibility !== undefined,
      },
    };
    if (revision === 0 && (selection.capabilities !== undefined || introduction)) throw invalid();
    if (revision === 0 && actor.kind === 'account' && actor.scopes.includes('collection:update')) {
      const route = routeOf(id);
      if (route !== null && routeOf(actor.accountId) === route) {
        const deadline = deadlineFor(WORK_STEP_DEADLINE_MS);
        const materialization = await prepareBuiltinMaterialization(
          config,
          actor,
          { collectionId: id, revision },
          deadline,
        );
        if (materialization) {
          if (title === undefined && description === undefined && Object.keys(selection).length === 0) throw invalid();
          if (visibility && visibility !== 'private') throw new ProblemError('unsupported_query');
          const failure = await preparePresentationSelection(config, actor, selection, deadline);
          if (failure) throw failure;
          const identity = principalCommandIdentity(actor);
          const kind = 'library.collection.update';
          try {
            return await runCommand(
              pool,
              {
                ...identity,
                partition: partitionOf(route),
                deadline,
                ...(clock ? { clock } : {}),
                receipt: { kind, key: requestKey, digest: digest(identity, kind, input) },
                authorization: materialization.authorization,
              },
              async (tx, command) => {
                await materialization.materialize(tx, {
                  ...(title === undefined ? {} : { title }),
                  ...(description === undefined ? {} : { description }),
                  ...selection,
                });
                await initializeCollectionMetadataHistory(tx, {
                  route,
                  collection: { id, curatorAccountId: actor.accountId },
                  transactionId: command.transactionId,
                  time: authoritativeTimeValue(command.time),
                });
                return { value: await activeCollection(tx, route, id), events: collectionEvents('updated', id, false) };
              },
            );
          } catch (error) {
            if (!(error instanceof GrantDeniedError)) throw error;
            // A concurrent first write may have materialized this identity before authorization. The
            // ordinary resource command reauthorizes and finds the same receipt, or rejects revision zero.
          }
        }
      }
    }
    return mutate(
      actor,
      id,
      'collection:update',
      'library.collection.update',
      requestKey,
      input,
      async (tx, command, route) => {
        const current = await activeCollection(tx, route, id);
        if (current.membershipKind !== 'curated' && (selection.capabilities !== undefined || introduction))
          throw invalid();
        if (current.membershipKind === 'curated' && description && codePoints(description) > CURATED_SUMMARY_LIMIT)
          throw invalid();
        let introductionChanged = false;
        if (introduction) {
          if (actor.kind !== 'account' || current.curatorAccountId !== actor.accountId) throw new GrantDeniedError();
          const previous = await readIntroduction(tx, current);
          const next = introduction.changes;
          introductionChanged =
            (next.description !== undefined && next.description !== previous.description) ||
            (next.about !== undefined && next.about !== previous.about);
        }
        // Built-in membership becomes shareable only through the explicit publication workflow.
        if (
          visibility &&
          visibility !== 'private' &&
          visibility !== current.visibility &&
          (current.builtinKind || isReadNextCollection(current.id, current.curatorAccountId))
        )
          throw new ProblemError('unsupported_query');
        const wasListed = listed(current);
        const changes = {
          title: title ?? current.title,
          description: description === undefined ? current.description : description,
          visibility: visibility ?? current.visibility,
          capabilities: selection.capabilities ?? current.capabilities ?? [],
          presentationKind:
            selection.presentationKind === undefined ? current.presentationKind : selection.presentationKind,
          coverMediaId: selection.coverMediaId === undefined ? current.coverMediaId : selection.coverMediaId,
        };
        const value = await collectionMutationApplication().updateMetadata(
          tx,
          { route, before: current, revision, changes, introductionChanged, ...command },
          {
            conflict() {
              throw new ProblemError('conflict');
            },
            write: () => updateCollectionRow(tx, route, id, revision, changes, command, current, introduction?.changes),
            retirePublication: () => retireCollectionPublicationWork(tx, route, id),
            reducePublicSource: () => recordPublicCollectionReduction(tx, route, id, command.transactionId),
            readCurrent: () => activeCollection(tx, route, id),
          },
        );
        return { value, events: collectionEvents('updated', id, wasListed !== listed(value)) };
      },
      undefined,
      target
        ? async () => {
            if (!config.checkCollectionPost) throw new ProblemError('dependency_unavailable');
            if (!(await config.checkCollectionPost(actor, target, deadlineFor(WORK_STEP_DEADLINE_MS))))
              throw notFound();
          }
        : undefined,
      selection,
    );
  }

  async function deleteCollection(
    actor: Actor,
    id: string,
    revision: number,
    requestKey: string,
  ): Promise<CommandOutcome<Collection & { deletionId: string }>> {
    const expected = revisionOf(revision);
    return mutate(
      actor,
      id,
      'collection:delete',
      'library.collection.delete',
      requestKey,
      { id, revision: expected },
      async (tx, command, route) => {
        const ownerRow = await readCollection(tx, route, id);
        if (!ownerRow?.curatorAccountId) throw notFound();
        const shelfWrite = { client: tx, route, accountId: ownerRow.curatorAccountId };
        await enterShelfWrite(shelfWrite);
        const current = await activeCollection(tx, route, id);
        if (
          current.builtinKind ||
          isReadNextCollection(current.id, current.curatorAccountId) ||
          current.revision !== expected
        )
          throw new ProblemError('conflict');
        const value = await tombstoneCollection(tx, route, id, command);
        if (!value) throw notFound();
        if (listed(current)) await recordPublicCollectionReduction(tx, route, id, command.transactionId);
        await createShelfCounters().collection(shelfWrite, -1);
        return {
          value: { ...value, deletionId: command.transactionId },
          events: collectionEvents('deleted', id, listed(current)),
        };
      },
      undefined,
      undefined,
      undefined,
      undefined,
      true,
    );
  }

  async function restoreCollection(
    actor: Actor,
    id: string,
    input: { deletionId: string; revision: number },
    requestKey: string,
  ): Promise<CommandOutcome<Collection>> {
    const expected = revisionOf(input.revision);
    if (
      typeof input.deletionId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.deletionId)
    )
      throw invalid();
    return mutate(
      actor,
      id,
      'collection:update',
      'library.collection.restore',
      requestKey,
      { id, deletionId: input.deletionId, revision: expected },
      async (tx, command, route) => {
        const current = await executeCollectionRetentionQuery('restoreWindow', restoreWindow, tx, {
          route,
          id,
          time: command.time,
        });
        if (!current) throw notFound();
        if (!current.deleted) throw new ProblemError('collection_restore_occupied');
        if (current.revision !== expected || current.deletionId !== input.deletionId)
          throw new ProblemError('collection_restore_stale');
        if (current.expired) throw new ProblemError('collection_restore_expired');
        const value = await restoreCollectionRow(tx, route, id, expected, input.deletionId, command);
        if (!value) throw new ProblemError('collection_restore_stale');
        await createShelfCounters().collection({ client: tx, route, accountId: value.curatorAccountId! }, 1);
        return { value, events: collectionEvents('updated', id, value.visibility === 'public') };
      },
      undefined,
      undefined,
      undefined,
      undefined,
      true,
    );
  }

  async function addMember(
    actor: Actor,
    collectionId: string,
    draft: MemberDraft,
    requestKey: string,
  ): Promise<CommandOutcome<CollectionMember & { collectionRevision?: number }>> {
    const note = draft.note === undefined ? null : optionalText(draft.note, NOTE_LIMIT);
    const destination = draft.destination === undefined ? undefined : destinationOf(draft.destination);
    if (destination && !isCatalogueTarget(draft.target)) throw invalid();
    const position = positionOf(draft.after);
    const route = collectionRoute(collectionId);
    const owner = accountActor(actor);
    if (!isCollectionTarget(draft.target)) throw invalid();
    const target = collectionTargetIdentity(draft.target);
    if (target.family === 'subject' && target.id === collectionId.toLowerCase()) throw invalid();
    let admitted = false;
    let exactSubject = false;
    const input = {
      collectionId,
      target,
      note,
      ...(destination ? { destination } : {}),
      after: draft.after ?? null,
      position: position.kind,
      ...(draft.expectedVisibility === undefined ? {} : { expectedVisibility: draft.expectedVisibility }),
      ...(draft.privateCollectionRevision === undefined
        ? {}
        : { privateCollectionRevision: draft.privateCollectionRevision }),
    };
    return runLibraryCommand(
      () =>
        mutate(
          owner,
          collectionId,
          'collection:update',
          'library.collection.member.add',
          requestKey,
          input,
          async (tx, command) => {
            const current = await activeCollection(tx, route, collectionId);
            if (draft.expectedVisibility !== undefined && current.visibility !== draft.expectedVisibility)
              throw new ProblemError('conflict');
            if (
              isCatalogueTarget(target) &&
              !exactSubject &&
              isReadNextCollection(current.id, current.curatorAccountId)
            )
              throw new ProblemError('conflict');
            if (
              draft.privateCollectionRevision !== undefined &&
              (current.revision !== draft.privateCollectionRevision ||
                current.curatorAccountId !== owner.accountId ||
                current.membershipKind !== 'curated' ||
                current.visibility !== 'private' ||
                !exactSubject)
            )
              throw new ProblemError('conflict');
            if (current.memberCount >= MAX_MEMBER_COUNT) throw new ProblemError('collection_full');
            const memberId = newId(route);
            const placed = await placeInCollection(tx, route, collectionId, position, memberId, false);
            if (!admitted) throw notFound();
            if (placed.respace.length > 0) {
              await tx.query('SET CONSTRAINTS library.collection_member_ordinal_key DEFERRED');
              const epoch = await respaceMembers(tx, route, collectionId, placed.respace, command);
              if (epoch === null) throw new ProblemError('conflict');
            }
            const value = await insertMember(
              tx,
              route,
              collectionId,
              { id: memberId, target, note, ordinalKey: placed.ordinalKey, ...(destination ? { destination } : {}) },
              command,
            );
            if (!value) {
              const again = await readCollection(tx, route, collectionId);
              if (again && again.memberCount >= MAX_MEMBER_COUNT) throw new ProblemError('collection_full');
              throw notFound();
            }
            // Capture the actual revision after placement, including any order repair.
            const collectionRevision =
              draft.privateCollectionRevision === undefined
                ? undefined
                : (await activeCollection(tx, route, collectionId)).revision;
            return {
              value: collectionRevision === undefined ? value : { ...value, collectionRevision },
              events: [memberEvent(collectionId, value.id, value.target)],
            };
          },
          undefined,
          async (time) => {
            if (isCatalogueTarget(target)) {
              const subject = await resolveSubject(config, owner, target.id, time);
              exactSubject = subject?.subjectId === target.id;
              admitted = exactSubject || subject?.requestedSubjectId === target.id;
              if (destination)
                await requireDestinations(
                  config,
                  owner,
                  [{ subjectId: target.id, destination }],
                  deadlineFor(WORK_STEP_DEADLINE_MS),
                );
            } else {
              [admitted = false] = await readableMemberTargets(
                config,
                owner,
                [target],
                deadlineFor(WORK_STEP_DEADLINE_MS),
              );
            }
          },
        ),
      (dispatch) => withCollectionOrderDeclaration('edit', dispatch),
    );
  }

  // An occurrence retains its original key throughout its lifetime. Check the target before
  // changing a caption, placing it elsewhere, or adding a catalogue association. Removal stays possible.
  async function requireEditableTarget(actor: Actor, collectionId: string, memberId: string) {
    const member = await readMember(pool, collectionRoute(collectionId), collectionId, memberId);
    if (!member) throw notFound();
    const [visible] = await readableMemberTargets(config, actor, [member.target], deadlineFor(WORK_STEP_DEADLINE_MS));
    if (!visible) throw notFound();
    return member;
  }

  async function moveMember(
    actor: Actor,
    collectionId: string,
    memberId: string,
    move: { after?: string | null },
    requestKey: string,
    expectedRevision?: number,
  ): Promise<CommandOutcome<CollectionMember & { collectionRevision?: number }>> {
    collectionRoute(memberId);
    const position = positionOf(move.after);
    const route = collectionRoute(collectionId);
    return runLibraryCommand(
      () =>
        mutate(
          actor,
          collectionId,
          'collection:update',
          'library.collection.member.move',
          requestKey,
          {
            collectionId,
            memberId,
            ...(move.after === undefined ? {} : { after: move.after }),
            ...(expectedRevision === undefined ? {} : { expectedRevision: revisionOf(expectedRevision) }),
          },
          async (tx, command) => {
            await activeCollection(tx, route, collectionId, expectedRevision);
            const placed = await placeInCollection(tx, route, collectionId, position, memberId, true);
            if (placed.respace.length > 0) {
              await tx.query('SET CONSTRAINTS library.collection_member_ordinal_key DEFERRED');
              const epoch = await respaceMembers(tx, route, collectionId, placed.respace, command);
              if (epoch === null) throw new ProblemError('conflict');
            }
            const value = await moveMemberRow(tx, route, collectionId, memberId, placed.ordinalKey, command);
            if (!value) throw notFound();
            const collectionRevision = await touchCollection(
              tx,
              route,
              collectionId,
              command.time,
              command.transactionId,
              true,
            );
            return {
              value: expectedRevision === undefined ? value : { ...value, collectionRevision },
              events: [memberEvent(collectionId, value.id, value.target)],
            };
          },
          undefined,
          async () => {
            await requireEditableTarget(actor, collectionId, memberId);
          },
        ),
      (dispatch) => withCollectionOrderDeclaration('edit', dispatch),
    );
  }

  async function updateMemberReading(
    actor: Actor,
    collectionId: string,
    memberId: string,
    change: ReadingUpdate,
    requestKey: string,
    expectedRevision: number,
  ) {
    const owner = accountActor(actor);
    const revision = revisionOf(expectedRevision);
    if (collectionRoute(memberId) !== collectionRoute(collectionId)) throw notFound();
    const target = change.continueAtMemberId;
    if (target !== undefined && collectionRoute(target) !== collectionRoute(collectionId)) throw notFound();
    if (
      (target !== undefined && (change.choice !== 'done' || target === memberId)) ||
      !Number.isSafeInteger(change.readingRevision) ||
      change.readingRevision < 0 ||
      !['current', 'done', 'skip', 'clear'].includes(change.choice)
    )
      throw invalid();
    return mutate(
      owner,
      collectionId,
      'collection:update',
      'library.collection.member.reading',
      requestKey,
      { collectionId, memberId, revision, ...change },
      async (tx, _command, route) =>
        setReadingChoice(
          tx,
          { route, collection_id: collectionId, account_id: owner.accountId },
          memberId,
          revision,
          change,
        ),
      undefined,
      target === undefined
        ? undefined
        : () => prepareContinuation(config, owner, collectionId, memberId, target, deadlineFor(WORK_STEP_DEADLINE_MS)),
    );
  }

  async function updateMemberNote(
    actor: Actor,
    collectionId: string,
    memberId: string,
    change: CollectionMemberEdit,
    requestKey: string,
    expectedRevision?: number,
  ): Promise<CommandOutcome<CollectionMember & { collectionRevision?: number }>> {
    collectionRoute(memberId);
    if (('note' in change) === ('destination' in change)) throw invalid();
    const patch: CollectionMemberEdit =
      'note' in change
        ? { note: optionalText(change.note, NOTE_LIMIT) }
        : { destination: change.destination === null ? null : destinationOf(change.destination) };
    const { destination } = patch;
    if (destination !== undefined && expectedRevision === undefined) throw invalid();
    const route = collectionRoute(collectionId);
    return mutate(
      actor,
      collectionId,
      'collection:update',
      'library.collection.member.note',
      requestKey,
      {
        collectionId,
        memberId,
        ...patch,
        ...(expectedRevision === undefined ? {} : { expectedRevision: revisionOf(expectedRevision) }),
      },
      async (tx, command) => {
        await activeCollection(tx, route, collectionId, expectedRevision);
        const value = await updateMemberNoteRow(tx, route, collectionId, memberId, patch, command);
        if (!value) throw notFound();
        const collectionRevision = await touchCollection(
          tx,
          route,
          collectionId,
          command.time,
          command.transactionId,
          destination !== undefined,
        );
        return {
          value: destination === undefined ? value : { ...value, collectionRevision },
          events: [memberEvent(collectionId, value.id, value.target)],
        };
      },
      undefined,
      async () => {
        const member = await requireEditableTarget(actor, collectionId, memberId);
        if (destination) {
          if (!member.subjectId) throw invalid();
          await requireDestinations(
            config,
            actor,
            [{ subjectId: member.subjectId, destination }],
            deadlineFor(WORK_STEP_DEADLINE_MS),
          );
        }
      },
    );
  }

  async function setMemberApplication(
    actor: Actor,
    collectionId: string,
    memberId: string,
    appliedSubjectId: string,
    present: boolean,
    requestKey: string,
  ) {
    collectionRoute(memberId);
    if (routeOf(appliedSubjectId) === null) throw invalid();
    const owner = accountActor(actor);
    return mutate(
      owner,
      collectionId,
      'collection:update',
      'library.collection.member.application',
      requestKey,
      { collectionId, memberId, appliedSubjectId, present },
      async (tx, command, route) => {
        const result = await writeCollectionMemberApplication(tx, {
          route,
          collectionId,
          memberId,
          appliedSubjectId,
          present,
        });
        const value = { appliedSubjectId, present };
        if (!result.changed) return noEffect(value);
        await touchCollection(tx, route, collectionId, command.time, command.transactionId, true);
        return { value, events: [memberEvent(collectionId, memberId, result.target)] };
      },
      undefined,
      present
        ? async (time) => {
            await requireEditableTarget(actor, collectionId, memberId);
            const subject = await resolveSubject(
              { pool, access, ...(clock ? { clock } : {}) },
              owner,
              appliedSubjectId,
              time,
            );
            if (!subject) throw notFound();
          }
        : undefined,
    );
  }

  async function removeMember(
    actor: Actor,
    collectionId: string,
    memberId: string,
    revisionOrKey: number | string,
    maybeRequestKey?: string,
  ): Promise<CommandOutcome<CollectionMember & { deletionId: string; revision: number }>> {
    collectionRoute(memberId);
    const route = collectionRoute(collectionId);
    const requestKey = typeof revisionOrKey === 'string' ? revisionOrKey : maybeRequestKey;
    if (!requestKey) throw invalid();
    const expectedRevision =
      typeof revisionOrKey === 'number'
        ? revisionOf(revisionOrKey)
        : (await readCollection(pool, route, collectionId))?.revision;
    if (!expectedRevision) throw notFound();
    const deletionId = newId(route);
    return mutate(
      actor,
      collectionId,
      'collection:update',
      'library.collection.member.remove',
      requestKey,
      { collectionId, memberId, revision: expectedRevision },
      async (tx, command) => {
        const current = await activeCollection(tx, route, collectionId);
        if (current.revision !== expectedRevision) throw new ProblemError('conflict');
        const value = await deleteMemberRow(tx, route, collectionId, memberId, expectedRevision, deletionId, command);
        if (!value) throw new ProblemError('conflict');
        if (listed(current)) await recordPublicCollectionReduction(tx, route, collectionId, command.transactionId);
        return { value, events: [memberEvent(collectionId, value.id, value.target)] };
      },
    );
  }

  async function restoreMember(
    actor: Actor,
    collectionId: string,
    memberId: string,
    deletion: { deletionId: string; revision: number },
    requestKey: string,
  ): Promise<CommandOutcome<CollectionMember>> {
    collectionRoute(memberId);
    const route = collectionRoute(collectionId);
    if (typeof deletion?.deletionId !== 'string') throw invalid();
    const expectedRevision = revisionOf(deletion.revision);
    let readableOriginal: CollectionTarget | null = null;
    return mutate(
      actor,
      collectionId,
      'collection:update',
      'library.collection.member.restore',
      requestKey,
      { collectionId, memberId, deletionId: deletion.deletionId, revision: expectedRevision },
      async (tx, command) => {
        const parent = await activeCollection(tx, route, collectionId);
        const saved = await readMemberDeletion(tx, route, collectionId, memberId);
        if (!saved || saved.deletionId !== deletion.deletionId) throw notFound();
        if (!saved.purgeAfter || Date.parse(saved.purgeAfter) <= Date.parse(command.time))
          throw new ProblemError('member_restore_expired');
        if (saved.deletionRevision !== BigInt(expectedRevision)) throw new ProblemError('member_restore_stale');
        if (!sameMemberTarget(readableOriginal, saved.target)) throw notFound();
        if (parent.memberCount >= MAX_MEMBER_COUNT) throw new ProblemError('collection_full');
        const collision = await tx.query(
          `SELECT 1 FROM library.collection_member
            WHERE route=$1 AND collection_id=$2 AND deletion_id IS NULL AND ordinal_key=$3 AND member_id<>$4 LIMIT 1`,
          [route, collectionId, saved.ordinalKey, memberId],
        );
        if (collision.rows.length) throw new ProblemError('member_restore_occupied');
        const value = await restoreMemberRow(
          tx,
          route,
          collectionId,
          memberId,
          deletion.deletionId,
          expectedRevision,
          command,
        );
        if (!value) throw new ProblemError('member_restore_stale');
        return { value, events: [memberEvent(collectionId, value.id, value.target)] };
      },
      undefined,
      async (time) => {
        const saved = await readMemberDeletion(pool, route, collectionId, memberId);
        if (!saved || saved.deletionId !== deletion.deletionId) return;
        if (isCatalogueTarget(saved.target)) {
          const subject = await resolveSubject(config, accountActor(actor), saved.target.id, time);
          readableOriginal =
            subject && (subject.subjectId === saved.target.id || subject.requestedSubjectId === saved.target.id)
              ? saved.target
              : null;
        } else {
          const [readable] = await readableMemberTargets(
            config,
            accountActor(actor),
            [saved.target],
            deadlineFor(WORK_STEP_DEADLINE_MS),
          );
          readableOriginal = readable ? saved.target : null;
        }
      },
    );
  }
}

async function authorizedCollection(
  client: AccessClient,
  route: number,
  collectionId: string,
  time: Parameters<typeof authoritativeTimeValue>[0],
  allowDeleted: boolean,
): Promise<NonNullable<Awaited<ReturnType<typeof authorizationCollection.run>>>> {
  authoritativeTimeValue(time);
  const current = await executeCollectionRetentionQuery('authorizedCollection', authorizationCollection, client, {
    route,
    collection_id: collectionId,
  });
  if (!current || (!allowDeleted && current.state === 'deleted')) throw notFound();
  return current;
}

async function readMemberOn(
  tx: CommandTransaction,
  route: number,
  collectionId: string,
  memberId: string,
): Promise<CollectionMember> {
  const member = await readMember(tx, route, collectionId, memberId);
  if (!member) throw notFound();
  return member;
}

async function placeInCollection(
  tx: CommandTransaction,
  route: number,
  collectionId: string,
  position: MemberPosition,
  memberId: string,
  moving: boolean,
): Promise<{ ordinalKey: string; respace: readonly MemberReordering[] }> {
  if (moving) {
    const current = await readMemberOn(tx, route, collectionId, memberId);
    if (position.kind === 'after' && position.memberId === memberId)
      return { ordinalKey: current.ordinalKey, respace: [] };
  }
  const plan = await planCollectionPlacement(tx, route, collectionId, position, [memberId], moving ? [memberId] : []);
  return { ordinalKey: plan.keys[0]!, respace: plan.members };
}
