import { COLLECTION_TYPE, type CollectionCapability } from '@rezics/definitions';
import {
  readIntroduction,
  disclosedIntroduction,
  type CollectionIntroduction,
  type CollectionPostCheck,
} from './collection-introduction.ts';
import { collectionCapabilities } from './collection-capabilities.ts';
import { createHmac } from 'node:crypto';
import { GrantDeniedError } from '../access/contract/errors.ts';
import type { AccessWorkAccounting } from '../access/work.ts';
import outputHeadForRetention from './collection-source-output-head.sql';
import type { ReadMemberViewerFacts } from './contract/presentation.ts';
import { readLogicalEverythingMembers } from './logical-everything-members.ts';
import { admitPersonalPopulation } from './collection-private-reads.ts';
import { ownerQueryWork } from './builtin-runtime-query.ts';
import { createBuiltinRuntime, type BuiltinCollectionView } from './builtin-runtime.ts';
import { collectionMemberEpoch, isForeignReadNext, isReadNextCollection, readNextCollectionId } from './read-next.ts';
import type { Pool, PoolClient } from 'pg';
import { commandAccessContext, readAccount, readAccountCommandState } from './access-port.ts';
import {
  mintReadTime,
  releaseOperationalTime,
  type AuthoritativeTime,
  type CommandAttempt,
} from '../command/command.ts';
import type { Account } from '../access/account-data.ts';
import type { ContributionAttribution } from '../access/public-identity.ts';
import { contributionDeleted, readContributionAttributions } from './access-port.ts';
import { readPublicViews } from './access-port.ts';
import publicGeneration from './collection-public-generation.sql';
import { collectionReadEligibility, type CollectionReadObservation } from './collection-read-eligibility.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import { accessCheck } from '../request/access-check.ts';
import type { AccountActor, Actor } from '../request/access.ts';
import type { ResourceReader } from '../resource/reader.ts';
import { deadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor, type CursorBinding, type CursorKey } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import {
  collectionPresentation,
  readablePresentationCover,
  type CollectionPresentation,
} from './collection-presentation.ts';
import {
  COLLECTION_METADATA_HISTORY_MAX_PAGE_SIZE,
  COLLECTION_METADATA_HISTORY_PAGE_SIZE,
  collectionMetadataHistoryFields,
  collectionMetadataHistoryEntry,
  pageCollectionMetadataHistory,
  readCollectionMetadataHistoryEntry,
  readCollectionMetadataHistoryState,
  type CollectionMetadataHistoryBasis,
  type CollectionMetadataHistoryDetail,
  type CollectionMetadataHistoryPage,
  type CollectionMetadataHistorySnapshot,
} from './collection-metadata-history.ts';
import {
  executeSubjectCollectionPairs,
  subjectCollectionCountPlan,
  subjectCollectionPairPlan,
} from './subject-collection-read-bounds.ts';
import { nativeMemberPage } from './member-viewer-currentness.ts';
import { isOrdinalKey } from './ordinal.ts';
import { WORK_STEP_DEADLINE_MS } from './work-step-deadline.ts';
import { resolveSubject } from './subject-anchor.ts';
import { requireLibraryPresentation } from './domain-binding.ts';
import collectionRead from './collection-reads-collection.sql';
import {
  collectionTitlePagePlan,
  collectionDestinationPagePlan,
  collectionDirectoryPagePlan,
  collectionDirectoryRowPlan,
  readNextMembershipPlan,
} from './collection-directory-bounds.ts';
import memberContext from './collection-reads-member-context.sql';
import { isCatalogueTarget, readingDay, readingTarget, type CollectionReading } from '@rezics/operations/resource';
import calendarPage from './collection-reads-calendar.sql';
import memberPage from './collection-reads-members.sql';
import { collectionReview, type CollectionReview } from './collection-review-position.ts';
import copySelectionMembers from './collection-private-copy-selection.sql';
import {
  compareSelection,
  savedSelection,
  sourceNoteDigest,
  sourceDestinationDigest,
  type CopyReview,
  type CopySelectionRecord,
} from './collection-copy-review.ts';
import copiedFromCollection from './collection-copied-from.sql';
import {
  COLLECTION_COPY_LIMIT,
  parseCollectionCopySelection,
  type CollectionCopyPreview,
  type CollectionCopySelection,
} from './collection-private-copy-input.ts';
import { COLLECTION_MEMBER_APPLICATION_LIMIT } from './collection-member-applications.ts';
import {
  authorizeCollectionRule,
  prepareCollectionRuleAuthority,
  readSavedCollectionRule,
} from './collection-rules.ts';
import {
  admitCollectionMemberQuery,
  admitSavedCollectionMemberQuery,
  type CollectionMemberQuery,
} from './owner-filter.ts';
import type { SearchService } from '../search/service-scope.ts';
import { ordinaryCollectionPagePlan } from './ordinary-read-bounds.ts';
import { releaseNativeOwnerFilterRead } from './owner-filter-native-binding.ts';
import { bindOwnerFilterRead, readBoundOwnerFilterPage, readOwnerFilterPage } from './owner-filter-plan.ts';

import { publicReadingWork } from './reading-work.ts';
import { readPublicCollectionMembers } from './public-collection-members.ts';
import { grantCapable } from './account-grant.ts';
import { readCollectionPreviews, type CollectionPreview } from './collection-preview.ts';
import { createCollectionPreviewPreparation, type PreviewPreparationDependencies } from './collection-preview-work.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import type { ViewerPersonalActionsReader, ViewerPersonalActionsPage } from './viewer-personal-actions.ts';
import { readSubjectSummaryObservation } from '../semantic/summaries.ts';
import { MAX_VIEWER_FACTS_ROWS } from './viewer-facts-schema.ts';
import { specializeCollectionListPolicy } from './collection-list-policy.ts';
import { withCollectionReadConnection, withCollectionReadSnapshot } from './collection-read-connection.ts';
import { canManageUnavailable, discloseOccurrences, type PresentedMember } from './member-presentation.ts';
import { memberTarget, memberResources, readableMemberTargets } from './member-target.ts';
import { readCollectionReading, readingOwner } from './collection-reading.ts';
import { discloseDestinations } from './collection-destinations.ts';
import readingMember from './collection-reading-member.sql';

type CuratorPageOptions = {
  curatorAccountId: string | null;
  readNext?: boolean;
  readNextSubjectId?: string;
  cursor?: string | null;
  limit?: number;
  ownerManagement?: boolean;
  title?: string;
  destinationType?: string;
};

type QueryClient = Pick<PoolClient, 'query'>;
type StoredCollection = NonNullable<Awaited<ReturnType<typeof collectionRead.run>>>;
type MemberRow = Awaited<ReturnType<typeof memberPage.run>>[number];
type Sink = CollectionReadObservation;
export type CollectionView = CollectionPresentation &
  Partial<CollectionPreview> & {
    type: typeof COLLECTION_TYPE;
    subjectOwner: 'library';
    capabilities: CollectionCapability[];
    membershipKind: 'curated';
    orderEpoch: number;
    id: string;
    curatorAccountId: string | null;
    title: string;
    description: string | null;
    visibility: 'private' | 'unlisted' | 'public';
    revision: number;
    /** Present for the curator and derived from the same native update authority as the writer. */
    allowedVisibilityActions?: ('private' | 'unlisted' | 'public')[];
    memberCount: number | null;
    createdAt: string;
    updatedAt: string;
    attribution?: ContributionAttribution;
    generation?: string;
    subjectIds?: string[];
    introduction?: CollectionIntroduction;
    /** The queue detail always remains private, including outside owner-management reads. */
    readNext?: true;
    reading?: CollectionReading;
    copiedFrom?: { id: string; title: string; canReview?: boolean; review?: CopyReview };
  };

export type SavedDynamicCollectionView = Omit<
  CollectionView,
  | 'type'
  | 'subjectOwner'
  | 'capabilities'
  | 'membershipKind'
  | 'memberCount'
  | 'orderEpoch'
  | 'createdAt'
  | 'updatedAt'
  | 'copiedFrom'
  | 'introduction'
  | 'reading'
  | 'readNext'
> & {
  membershipKind: 'dynamic';
  builtinKind?: BuiltinCollectionView['builtinKind'];
};
export type CollectionResourceView =
  | CollectionView
  | SavedDynamicCollectionView
  | (BuiltinCollectionView & {
      allowedVisibilityActions?: ('private' | 'unlisted' | 'public')[];
    });

/** Keep the two native page shapes explicit at the wire boundary. */
export function collectionReadView(value: CollectionResourceView) {
  if ('membershipKind' in value && value.membershipKind === 'dynamic') {
    const { allowedVisibilityActions, ...view } = value;
    return {
      ...view,
      ...(allowedVisibilityActions === undefined ? {} : { allowedVisibilityActions: [...allowedVisibilityActions] }),
    };
  }
  if (
    value.membershipKind !== 'curated' ||
    typeof value.orderEpoch !== 'number' ||
    !Number.isSafeInteger(value.orderEpoch) ||
    value.orderEpoch < 0
  )
    throw new ProblemError('dependency_unavailable');
  const { allowedVisibilityActions, ...view } = value;
  return {
    ...view,
    ...(allowedVisibilityActions === undefined ? {} : { allowedVisibilityActions: [...allowedVisibilityActions] }),
    membershipKind: 'curated' as const,
    orderEpoch: value.orderEpoch,
  };
}

export type MemberView = PresentedMember;

export type PublicCollectionView = {
  id: string;
  curatorAccountId: string | null;
  title: string;
  multiplicity: number;
};

export type PublicCollectionPage = {
  collections: PublicCollectionView[];
  count: { value: number; exact: true };
  next: string | null;
};

type CollectionDirectoryPage = {
  collections: CollectionResourceView[];
  next: string | null;
  readNext?: true;
  readNextMembership?: { subjectId: string; present: boolean };
  ownerManagement?: 'owner';
  ownerAccountId?: string;
};

/** The mounted presentation finishes before the reader's terminal observations. */
type PagePresentation<Page, Result = Page> = {
  deadline: number;
  present(page: Page): Promise<Result>;
};

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const MAX_CURSOR_LENGTH = 4096;
const ABSENT_UPDATED_AT = '9999-12-31T23:59:59.999999Z';
const ABSENT_ID = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const UPDATED_AT_EXACT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

function notFound(): ProblemError {
  return new ProblemError('not_found');
}

function invalidCursor(): ProblemError {
  return new ProblemError('invalid_cursor');
}

/** Reuse the directory owner's exact immutable point declaration in the shared reader. */
function readCollectionRow(client: QueryClient, input: Parameters<typeof collectionRead.run>[1]) {
  return collectionDirectoryRowPlan(input).run(client);
}

function iso(value: string): string {
  return new Date(value).toISOString();
}

function collectionView(row: {
  id: string;
  curatorAccountId: string | null;
  title: string;
  description: string | null;
  visibility: string;
  capabilities: readonly (string | null)[];
  presentationKind: string | null;
  membershipKind?: string;
  builtinKind?: string | null;
  revision: number;
  memberCount: number;
  orderEpoch: number;
  createdAt: string;
  updatedAt: string;
}): CollectionView | SavedDynamicCollectionView {
  if (row.visibility !== 'private' && row.visibility !== 'unlisted' && row.visibility !== 'public') throw notFound();
  if (row.membershipKind === 'dynamic')
    return {
      ...collectionPresentation(row),
      id: row.id,
      curatorAccountId: row.curatorAccountId,
      title: row.title,
      description: row.description,
      visibility: row.visibility,
      revision: row.revision,
      membershipKind: 'dynamic',
      ...(row.builtinKind === 'everything' || row.builtinKind === 'state' || row.builtinKind === 'liked'
        ? { builtinKind: row.builtinKind }
        : {}),
    };
  return {
    ...collectionPresentation(row),
    type: COLLECTION_TYPE,
    subjectOwner: 'library',
    capabilities: collectionCapabilities(row.capabilities),
    membershipKind: 'curated',
    id: row.id,
    curatorAccountId: row.curatorAccountId,
    title: row.title,
    description: row.description,
    visibility: row.visibility,
    revision: row.revision,
    memberCount: row.memberCount,
    orderEpoch: row.orderEpoch,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function actor(viewer: Actor): viewer is AccountActor {
  return viewer.kind === 'account';
}

type ReadAccount = Pick<Account, 'route' | 'accountId' | 'kind' | 'state' | 'fenced' | 'minimumAuthnEpoch'>;

const ANONYMOUS = { kind: 'anonymous' } as const;
const MEMBER_CONTEXT_SIDE_LIMIT = 4;
export const SHARED_MEMBER_CONTEXT_LIMIT = 2 * MEMBER_CONTEXT_SIDE_LIMIT + 1;

function isPublicCuratedCopySource(row: StoredCollection): boolean {
  return row.visibility === 'public' && row.membershipKind === 'curated' && row.builtinKind === null;
}

async function collectionReadAccount(
  client: QueryClient,
  route: number,
  accountId: string,
  work?: AccessWorkAccounting,
): Promise<ReadAccount | null> {
  if (!work) return readAccount(client, route, accountId);
  const current = await readAccountCommandState(client, route, accountId, work);
  return current && { ...current, route, accountId };
}

function disclose(
  row: StoredCollection | null,
  allowed: boolean,
  account: ReadAccount | null,
  viewer: Actor,
): StoredCollection | null {
  if (!row || row.state !== 'active') return null;
  if (row.visibility === 'public' || row.visibility === 'unlisted') return allowed ? row : null;
  if (!allowed || !actor(viewer) || account === null || !grantCapable(account, viewer)) return null;
  if (isForeignReadNext(row, viewer.accountId)) return null;
  return row;
}

function pageRequest(options: unknown, allowed: readonly string[]): { limit: number; cursor: unknown } {
  if (typeof options !== 'object' || options === null || Array.isArray(options))
    throw new TypeError('Page options must be an object');
  const record = options as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) throw new TypeError('Page options contain an unknown field');
  }
  const limit = record.limit === undefined ? DEFAULT_PAGE_SIZE : record.limit;
  if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE)
    throw new RangeError(`Page limit must be an integer from 1 to ${MAX_PAGE_SIZE}`);
  return { limit, cursor: record.cursor };
}

function cursorToken(cursor: unknown): string | null {
  if (cursor === undefined || cursor === null) return null;
  if (typeof cursor !== 'string' || cursor.length === 0 || cursor.length > MAX_CURSOR_LENGTH) throw invalidCursor();
  return cursor;
}

function readOnly<T>(pool: Pool, deadline: number, work: (client: QueryClient) => Promise<T>): Promise<T> {
  return withCollectionReadSnapshot(pool, deadline, (client) => work(client));
}

export function createCollectionReads(
  dependencies: PreviewPreparationDependencies & {
    checkCollectionPost?: CollectionPostCheck;
    readResources?: ResourceReader;
    tokens: KeyRing;
    search?: SearchService;
  } & (
      | { viewerPersonalActions?: undefined }
      | { viewerPersonalActions: ViewerPersonalActionsReader; routeKey: Uint8Array }
    ),
) {
  const retainPreview = createCollectionPreviewPreparation(dependencies);
  const { pool, access, tokens } = dependencies;
  const anchors = { pool, access };
  const builtins = createBuiltinRuntime(dependencies);

  return {
    readCollection,
    readStoredHeader: loadCollection,
    readCollectionSubject,
    readCollectionSummary,
    readPrivateCopySelection,
    readCollectionMetadataHistory,
    readCollectionMetadataHistoryChange,
    requireCollectionStructureHistoryAuthority,
    readRule,
    listCollections,
    listAccountCollections,
    listMembers,
    listReadings,
    readSharedMember,
    readSharedMemberContext,
    listMemberApplications,
    listAppliedMembers,
    readMembers,
    withViewerFacts,
    observeMemberSource,
    readSitemapCollection,
    listSubjectCollections,
  };

  /** Private definition read, independent of new meaning/execution admission and public metadata. */
  async function readRule(viewer: Actor, id: string, deadline = deadlineFor(WORK_STEP_DEADLINE_MS)) {
    if (!actor(viewer)) throw new ProblemError('authentication_required');
    const accountViewer = viewer;
    const route = routeOf(id);
    const accountRoute = routeOf(viewer.accountId);
    if (route === null || accountRoute === null) throw notFound();
    const update = await accessCheck(access, viewer, 'collection:update', { route, id }, { pool, deadline });
    async function capture(checks: readonly import('../request/access.ts').AccessCheck[] = [], at?: AuthoritativeTime) {
      return readOnly(pool, deadline, async (client) => {
        const time = at ?? (await mintReadTime(client, dependencies.clock));
        try {
          const account = await readAccount(client, accountRoute!, accountViewer.accountId);
          if (
            !account ||
            account.kind !== 'actor' ||
            account.state !== 'active' ||
            account.fenced ||
            !Number.isSafeInteger(accountViewer.authnEpoch) ||
            accountViewer.authnEpoch < 1 ||
            account.minimumAuthnEpoch > BigInt(accountViewer.authnEpoch)
          )
            throw notFound();
          const row = await readCollectionRow(client, { route: route!, id });
          // A broad management grant never grants another curator's personal predicates.
          if (
            !row ||
            row.state !== 'active' ||
            row.curatorAccountId !== accountViewer.accountId ||
            row.membershipKind !== 'dynamic' ||
            !accountViewer.scopes.includes('collection:update') ||
            !(await update(client, time))
          )
            throw notFound();
          const rule = await readSavedCollectionRule(client, route!, id);
          if (!rule) throw notFound();
          await authorizeCollectionRule(client, { time }, checks);
          const partition = await readPartition(client, partitionOf(route!));
          if (!partition || partition.writeState !== 'active') throw new ProblemError('dependency_unavailable');
          return {
            rule,
            time,
            epoch: partition.epoch,
            node: partition.node,
            floor: account.minimumAuthnEpoch,
            operator: account.operatorAccountId,
          };
        } finally {
          if (at === undefined) releaseOperationalTime(time);
        }
      });
    }
    const original = await capture();
    // Walk the stored expanded meaning; never re-admit it against a newer release.
    const finalTime = await withCollectionReadConnection(pool, deadline, (client) =>
      mintReadTime(client, dependencies.clock),
    );
    try {
      const checks = await prepareCollectionRuleAuthority(
        { pool, access },
        viewer,
        original.rule.filter,
        { time: finalTime, read: true },
        deadline,
        original.rule.geo,
      );
      const terminal = await capture(checks, finalTime);
      if (
        terminal.floor !== original.floor ||
        terminal.operator !== original.operator ||
        terminal.epoch !== original.epoch ||
        terminal.node !== original.node ||
        JSON.stringify(terminal.rule) !== JSON.stringify(original.rule)
      )
        throw new ProblemError('dependency_unavailable');
      return terminal.rule;
    } finally {
      releaseOperationalTime(finalTime);
    }
  }

  async function withReadableCollection<T>(
    viewer: Actor,
    id: string,
    deadline: number,
    read: (client: QueryClient, row: StoredCollection, account: ReadAccount | null) => Promise<T>,
    observation?: { time: AuthoritativeTime; attempt?: CommandAttempt },
    work?: AccessWorkAccounting,
  ): Promise<T | null> {
    if (typeof id !== 'string') return null;
    const route = routeOf(id);
    if (route === null) return null;
    const context = { pool, deadline, ...(work ? { work } : {}) };
    const sink: Sink = { seen: false, row: null };
    const check = await accessCheck(
      access,
      viewer,
      'collection:read',
      { route, id, eligibility: collectionReadEligibility({ route, id }, sink) },
      observation?.attempt ? commandAccessContext(context, observation.attempt) : context,
    );
    return readOnly(pool, deadline, async (client) => {
      const account =
        actor(viewer) && routeOf(viewer.accountId) !== null
          ? await collectionReadAccount(client, routeOf(viewer.accountId)!, viewer.accountId, work)
          : null;
      const allowed = await check(client, observation?.time);
      if (sink.failure) throw sink.failure.error;
      if (!sink.seen) sink.row = await readCollectionRow(client, { route, id });
      // Terminal owners cannot disclose private/unlisted payload or authorship, even before bounded work.
      if (sink.row?.curatorAccountId) {
        const curatorId = sink.row.curatorAccountId;
        const curatorRoute = routeOf(curatorId);
        const curator =
          curatorRoute === null ? null : await collectionReadAccount(client, curatorRoute, curatorId, work);
        if (!curator || curator.state === 'deleted') {
          if (sink.row.visibility !== 'public') return null;
          if (sink.row.membershipKind === 'dynamic') {
            const output = await client.query(outputHeadForRetention.sql, [route, id, sink.row.sourceGeneration]);
            if (!output.rows.length) return null;
          }
          // Keep the original curator id so presentation can distinguish
          // authoritative deletion from unavailable identity, then drop it on the wire.
        }
      }
      const row = disclose(sink.row, allowed, account, viewer);
      return row === null ? null : read(client, row, account);
    });
  }

  function loadCollection(
    viewer: Actor,
    id: string,
    deadline = deadlineFor(WORK_STEP_DEADLINE_MS),
    observation?: { time: AuthoritativeTime; attempt?: CommandAttempt },
    work?: AccessWorkAccounting,
  ): Promise<StoredCollection | null> {
    return withReadableCollection(viewer, id, deadline, async (_client, row) => row, observation, work);
  }

  // The Subject identity uses the same native record as the editor. No catalogue
  // stub, copied title, membership mirror or private count is published.
  async function readCollectionSubject(viewer: Actor, id: string, deadline: number) {
    const row = await loadCollection(viewer, id, deadline);
    if (!row || row.membershipKind !== 'curated') return null;
    return {
      id: row.id,
      type: COLLECTION_TYPE,
      title: row.title,
      description: row.description,
      revision: row.revision,
      capabilities: collectionCapabilities(row.capabilities),
    } as const;
  }

  /** Following needs the authorized title, without unrelated cover/editor presentation. */
  async function readCollectionSummary(viewer: Actor, id: string, deadline: number, work?: AccessWorkAccounting) {
    const logical = await builtins.read(viewer, id, 'collection:read', deadline);
    const row = logical ?? (await loadCollection(viewer, id, deadline, undefined, work));
    if (!row) throw notFound();
    return { id: row.id, title: row.title };
  }

  async function readCollection(
    viewer: Actor,
    id: string,
    deadline = deadlineFor(WORK_STEP_DEADLINE_MS),
    observation?: { time: AuthoritativeTime; attempt?: CommandAttempt },
    ownerManagement = false,
    includeDetail = false,
    reviewOptions?: { languages: readonly string[]; cursor: string | undefined },
  ): Promise<CollectionResourceView> {
    const logical = await builtins.read(viewer, id, 'collection:read', deadline);
    if (logical) {
      if (!ownerManagement) return logical;
      if (viewer.kind !== 'account' || viewer.accountId !== logical.curatorAccountId) throw notFound();
      return { ...logical, allowedVisibilityActions: [] };
    }
    const result = await withReadableCollection(
      viewer,
      id,
      deadline,
      async (client, row, account) => ({
        row,
        introduction: includeDetail && row.membershipKind === 'curated' ? await readIntroduction(client, row) : null,
        origin: includeDetail ? await readCopyOrigin(client, row, account, viewer) : null,
        reading:
          includeDetail && readingOwner(viewer, row) && account
            ? await readCollectionReading(client, row.id, account.accountId)
            : undefined,
      }),
      observation,
    );
    if (!result) throw notFound();
    const { row, origin } = result;
    if (ownerManagement && (viewer.kind !== 'account' || viewer.accountId !== row.curatorAccountId)) throw notFound();
    const value = await present(viewer, row, deadline, ownerManagement);
    if (
      value.membershipKind === 'curated' &&
      value.memberCount === null &&
      // Metadata-only consumers cannot certify a mixed page without its native readers.
      (dependencies.readResources !== undefined || row.memberCount === 0) &&
      row.memberCount <= MAX_PAGE_SIZE
    ) {
      // A total is public only when the full native range fits a single revalidated disclosure page.
      const page = await listMembers(viewer, id, { limit: MAX_PAGE_SIZE }, deadline);
      const current = await loadCollection(viewer, id, deadline);
      if (!current || current.revision !== row.revision || current.sourceGeneration !== row.sourceGeneration)
        throw new ProblemError('dependency_unavailable');
      if (page.next === null) value.memberCount = page.members.length;
    }
    if (includeDetail && value.membershipKind === 'curated' && isReadNextCollection(row.id, row.curatorAccountId))
      value.readNext = true;
    if (result.introduction && value.membershipKind === 'curated') {
      const introduction = await disclosedIntroduction(
        result.introduction,
        viewer,
        canManageUnavailable(viewer, row.curatorAccountId) && !!value.allowedVisibilityActions?.length,
        dependencies.checkCollectionPost,
        deadline,
      );
      if (result.introduction.about) {
        const current = await loadCollection(viewer, id, deadline);
        if (!current) throw notFound();
        if (current.revision !== row.revision) throw new ProblemError('dependency_unavailable');
      }
      if (introduction) value.introduction = introduction;
    }
    if (value.membershipKind === 'curated' && result.reading) value.reading = result.reading;
    if (!origin || !origin.id || value.membershipKind !== 'curated') return value;
    const sourceId = origin.id;
    try {
      const source = await loadCollection(viewer, sourceId, deadline);
      if (!source || !isPublicCuratedCopySource(source)) return value;
      const record =
        row.visibility === 'private' &&
        actor(viewer) &&
        (!viewer.requestedBy || viewer.requestedBy === viewer.accountId)
          ? savedSelection(origin.selection, sourceId, id)
          : null;
      const review =
        record && reviewOptions && actor(viewer)
          ? await reviewSelection(viewer, row, source, record, reviewOptions, deadline)
          : undefined;
      const checked = await withReadableCollection(viewer, id, deadline, (client, current, account) =>
        current.revision === row.revision && current.visibility === row.visibility
          ? readCopyOrigin(client, current, account, viewer)
          : Promise.resolve(null),
      );
      if (checked?.id !== sourceId) return value;
      const disclosed = await loadCollection(ANONYMOUS, sourceId, deadline);
      if (!disclosed || !isPublicCuratedCopySource(disclosed) || disclosed.revision !== source.revision) return value;
      return {
        ...value,
        copiedFrom: {
          id: disclosed.id,
          title: disclosed.title,
          ...(record ? { canReview: true } : {}),
          ...(review ? { review } : {}),
        },
      };
    } catch {
      // The source is optional disclosure. The independent Collection remains readable during a source failure.
      return value;
    }
  }

  async function reviewSelection(
    viewer: AccountActor,
    plan: StoredCollection,
    source: StoredCollection,
    record: CopySelectionRecord,
    options: { languages: readonly string[]; cursor: string | undefined },
    deadline: number,
  ) {
    const routeKey = dependencies.routeKey;
    if (!routeKey) throw new ProblemError('dependency_unavailable');
    const binding: CursorBinding = {
      operation: 'library.collection.members',
      parameters: { collectionId: source.id, plan: plan.id, revision: source.revision, planRevision: plan.revision },
    };
    const route = routeOf(source.id)!;
    const position = memberPosition(unseal(cursorToken(options.cursor), binding), route, source.orderEpoch);
    const capture = (collection: StoredCollection, original: boolean) =>
      withReadableCollection(original ? ANONYMOUS : viewer, collection.id, deadline, async (client, row, account) => {
        if (
          row.revision !== collection.revision ||
          (original
            ? !isPublicCuratedCopySource(row)
            : row.visibility !== 'private' || (await readCopyOrigin(client, row, account, viewer))?.id !== source.id)
        )
          throw notFound();
        const paired = await copySelectionMembers.run(client, {
          route: routeOf(row.id)!,
          collection_id: row.id,
          ids: record.pairs.map((pair) => (original ? pair.original : pair.copy)),
        });
        const page = original
          ? await memberPage.run(client, {
              route,
              collection_id: source.id,
              reading_account: null,
              after_ordinal_key: position?.ordinalKey ?? null,
              after_member_id: position?.memberId ?? null,
              limit: COLLECTION_COPY_LIMIT + 1,
            })
          : [];
        return { paired, page };
      });
    const personalRows = await capture(plan, false);
    const sourceRows = await capture(source, true);
    if (!personalRows || !sourceRows) throw notFound();
    // Release both Collection homes before native resource and catalogue disclosure.
    const personal = await discloseOccurrences(dependencies, viewer, personalRows.paired, deadline);
    const page = sourceRows.page.slice(0, COLLECTION_COPY_LIMIT);
    const rows = [
      ...sourceRows.paired,
      ...page.filter((row) => !record.pairs.some((pair) => pair.original === row.id)),
    ];
    const visible = await readableMemberTargets(dependencies, viewer, rows.map(memberTarget), deadline);
    const originals = await discloseOccurrences(
      dependencies,
      ANONYMOUS,
      rows.filter((_, i) => visible[i]),
      deadline,
      false,
      {
        routeKey,
        languages: options.languages,
        destinationReader: viewer,
        async revalidate() {
          const current = await loadCollection(viewer, source.id, deadline);
          if (
            !current ||
            !isPublicCuratedCopySource(current) ||
            current.revision !== source.revision ||
            JSON.stringify(await capture(source, true)) !== JSON.stringify(sourceRows)
          )
            throw notFound();
        },
      },
    );
    if (JSON.stringify(await capture(plan, false)) !== JSON.stringify(personalRows)) throw notFound();
    const last = page.at(-1);
    const next =
      last && sourceRows.page.length > page.length
        ? encodeCursor(tokens, binding, { epoch: source.orderEpoch + 1, after: [last.ordinalKey, last.id] })
        : null;
    return compareSelection(record, source.revision, originals, personal, next);
  }

  async function readCopyOrigin(
    client: QueryClient,
    row: StoredCollection,
    account: ReadAccount | null,
    viewer: Actor,
  ) {
    if (
      !actor(viewer) ||
      row.curatorAccountId !== viewer.accountId ||
      row.membershipKind !== 'curated' ||
      row.builtinKind !== null ||
      !viewer.scopes.includes('collection:read') ||
      !account ||
      !grantCapable(account, viewer)
    )
      return null;
    const source = await copiedFromCollection.run(client, {
      route: routeOf(row.id)!,
      id: row.id,
      curator_account_id: viewer.accountId,
    });
    return source ?? null;
  }

  async function readPrivateCopySelection(
    viewer: AccountActor,
    collectionId: string,
    input: CollectionCopySelection,
    deadline: number,
    languages?: readonly string[],
  ): Promise<CollectionCopyPreview> {
    const route = routeOf(collectionId);
    if (route === null || !actor(viewer) || !viewer.scopes.includes('collection:read')) throw notFound();
    const { sourceRevision, memberIds } = parseCollectionCopySelection(input);
    const ids = [...memberIds];
    const requireViewerRead = async () => {
      const allowed = await withReadableCollection(
        viewer,
        collectionId,
        deadline,
        async (_client, row, account) =>
          isPublicCuratedCopySource(row) && account !== null && grantCapable(account, viewer),
      );
      if (!allowed) throw notFound();
    };
    const capture = async () => {
      const selection = await withReadableCollection(ANONYMOUS, collectionId, deadline, async (client, row) => {
        if (!isPublicCuratedCopySource(row)) throw notFound();
        if (row.revision !== sourceRevision) throw new ProblemError('conflict');
        const members = await copySelectionMembers.run(client, { route, collection_id: collectionId, ids });
        if (members.length !== ids.length) throw notFound();
        return { source: { id: row.id, revision: row.revision, title: row.title }, members };
      });
      if (selection === null) throw notFound();
      return selection;
    };

    await requireViewerRead();
    const before = await capture();
    const targets = before.members.map(memberTarget);
    const readerVisibility = await readableMemberTargets(dependencies, viewer, targets, deadline);
    if (readerVisibility.some((value) => !value)) throw notFound();
    const publicVisibility = await readableMemberTargets(
      dependencies,
      ANONYMOUS,
      targets.filter(isCatalogueTarget),
      deadline,
    );
    if (publicVisibility.some((value) => !value)) throw notFound();
    const native = targets.filter((target) => !isCatalogueTarget(target));
    const summaries = await memberResources(dependencies, ANONYMOUS, native, deadline);
    if (summaries.some((value) => !value)) throw notFound();
    const available = await discloseDestinations(dependencies, ANONYMOUS, before.members, deadline, languages, viewer);
    // All source homes have been released. Recheck the exact ordered selection before sealing.
    await requireViewerRead();
    const current = await capture();
    const canonical = ({ source, members }: typeof current) =>
      JSON.stringify([
        viewer.accountId,
        [source.id, source.revision, source.title],
        members.map(({ id, targetFamily, targetId, destination }) => [
          id,
          targetFamily,
          targetId,
          destination,
          sourceDestinationDigest(id, available.get(id)),
        ]),
      ]);
    const sealed = canonical(current);
    if (sealed !== canonical(before)) throw new ProblemError('conflict');
    const key = tokens.keys.get(tokens.current);
    if (!key || key.byteLength < 32) throw new ProblemError('dependency_unavailable');
    const previewSha256 = createHmac('sha256', key)
      .update('library.collection.private-copy-preview.v1\0')
      .update(sealed)
      .digest('hex');
    let nativeIndex = 0;
    const members = current.members.map((row) => {
      const target = memberTarget(row);
      const destination = available.get(row.id);
      return {
        id: row.id,
        ...(destination ? { destination } : {}),
        target,
        subjectId: row.subjectId,
        ...(isCatalogueTarget(target) ? {} : { resource: summaries[nativeIndex++]! }),
      };
    });
    return {
      source: current.source,
      members,
      previewSha256,
      noteDigests: current.members.map(({ id, note }) => sourceNoteDigest(id, note)),
    };
  }

  async function requireCollectionStructureHistoryAuthority(viewer: AccountActor, id: string, deadline: number) {
    const route = routeOf(id);
    if (route === null || !viewer.scopes.includes('collection:update')) throw notFound();
    const check = await accessCheck(access, viewer, 'collection:update', { route, id }, { pool, deadline });
    const allowed = await withReadableCollection(
      viewer,
      id,
      deadline,
      async (client, row, account) =>
        row.membershipKind === 'curated' &&
        row.builtinKind === null &&
        row.curatorAccountId === viewer.accountId &&
        account !== null &&
        grantCapable(account, viewer) &&
        (await check(client)),
    );
    if (!allowed) throw notFound();
  }

  async function withCurrentMetadataOwner<T>(
    viewer: Actor,
    id: string,
    deadline: number,
    read: (client: QueryClient, row: StoredCollection, account: Account) => Promise<T>,
  ): Promise<T> {
    if (!actor(viewer) || !viewer.scopes.includes('collection:update')) throw notFound();
    const route = routeOf(id);
    const accountRoute = routeOf(viewer.accountId);
    if (route === null || accountRoute === null) throw notFound();
    const check = await accessCheck(access, viewer, 'collection:update', { route, id }, { pool, deadline });
    return readOnly(pool, deadline, async (client) => {
      const time = await mintReadTime(client, dependencies.clock);
      try {
        const account = await readAccount(client, accountRoute, viewer.accountId);
        const row = await readCollectionRow(client, { route, id });
        if (
          !account ||
          !grantCapable(account, viewer) ||
          !row ||
          row.state !== 'active' ||
          row.curatorAccountId !== viewer.accountId ||
          !(await check(client, time))
        )
          throw notFound();
        return read(client, row, account);
      } finally {
        releaseOperationalTime(time);
      }
    });
  }

  function metadataHistoryBinding(id: string, viewer: AccountActor, limit: number): CursorBinding {
    return {
      operation: 'library.collection.metadata-history',
      parameters: { collectionId: id, curatorAccountId: viewer.accountId, authnEpoch: viewer.authnEpoch, limit },
    };
  }

  function historyBasis(row: StoredCollection, viewer: AccountActor, account: Account): CollectionMetadataHistoryBasis {
    if (row.curatorAccountId === null) throw notFound();
    return {
      collectionRevision: row.revision,
      curatorAccountId: row.curatorAccountId,
      viewerAccountId: viewer.accountId,
      authnEpoch: viewer.authnEpoch,
      minimumAuthnEpoch: account.minimumAuthnEpoch.toString(),
    };
  }

  async function readCollectionMetadataHistory(
    viewer: Actor,
    id: string,
    options: { cursor?: string | null; limit?: number } = {},
    deadline = deadlineFor(WORK_STEP_DEADLINE_MS),
  ): Promise<CollectionMetadataHistoryPage> {
    if (!actor(viewer)) throw notFound();
    const limit = options.limit ?? COLLECTION_METADATA_HISTORY_PAGE_SIZE;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > COLLECTION_METADATA_HISTORY_MAX_PAGE_SIZE)
      throw new ProblemError('invalid_request');
    const cursor = options.cursor ?? null;
    const binding = metadataHistoryBinding(id, viewer, limit);
    let afterRevision: number | null = null;
    let cursorEpoch: number | null = null;
    let cursorLifetime: string | null = null;
    let cursorPartitionEpoch: number | null = null;
    let cursorPartitionNode: string | null = null;
    if (cursor !== null) {
      if (cursor.length > MAX_CURSOR_LENGTH) throw invalidCursor();
      const decoded = decodeCursor(tokens, binding, cursor);
      if (
        !decoded.ok ||
        decoded.after.length !== 4 ||
        typeof decoded.after[0] !== 'number' ||
        typeof decoded.after[1] !== 'string' ||
        typeof decoded.after[2] !== 'number' ||
        typeof decoded.after[3] !== 'string'
      )
        throw invalidCursor();
      cursorEpoch = decoded.epoch;
      afterRevision = decoded.after[0];
      cursorLifetime = decoded.after[1];
      cursorPartitionEpoch = decoded.after[2];
      cursorPartitionNode = decoded.after[3];
    }
    const capture = () =>
      withCurrentMetadataOwner(viewer, id, deadline, async (client, row, account) => {
        const route = routeOf(id)!;
        const partition = await readPartition(client, partitionOf(route));
        if (!partition || partition.writeState !== 'active') throw new ProblemError('dependency_unavailable');
        if (
          cursorEpoch !== null &&
          (cursorEpoch !== row.revision ||
            cursorLifetime !== account.minimumAuthnEpoch.toString() ||
            cursorPartitionEpoch !== partition.epoch ||
            cursorPartitionNode !== partition.node)
        )
          throw new ProblemError('stale_cursor');
        const coverage = await readCollectionMetadataHistoryState(client, {
          route,
          collectionId: id,
          curatorAccountId: viewer.accountId,
        });
        const rows = await pageCollectionMetadataHistory(client, {
          route,
          collectionId: id,
          curatorAccountId: viewer.accountId,
          afterRevision,
          limit: limit + 1,
        });
        return {
          basis: historyBasis(row, viewer, account),
          coverage,
          rows,
          partition: { epoch: partition.epoch, node: partition.node },
          operator: account.operatorAccountId,
        };
      });
    const first = await capture();
    const final = await capture();
    if (JSON.stringify(first) !== JSON.stringify(final)) throw new ProblemError('dependency_unavailable');
    const hasMore = first.rows.length > limit;
    const items = first.rows.slice(0, limit).map((change) => ({
      revision: change.revision,
      recordedAt: new Date(change.recordedAt).toISOString(),
      changedFields: collectionMetadataHistoryFields(change.changedFields),
    }));
    const last = items.at(-1);
    return {
      collectionId: id,
      basis: first.basis,
      coverage: first.coverage,
      items,
      next:
        hasMore && last
          ? encodeCursor(tokens, binding, {
              epoch: first.basis.collectionRevision,
              after: [last.revision, first.basis.minimumAuthnEpoch, first.partition.epoch, first.partition.node],
            })
          : null,
      actions: { review: true, reapply: false },
    };
  }

  async function readCollectionMetadataHistoryChange(
    viewer: Actor,
    id: string,
    revision: number,
    deadline = deadlineFor(WORK_STEP_DEADLINE_MS),
  ): Promise<CollectionMetadataHistoryDetail> {
    if (!Number.isSafeInteger(revision) || revision < 2) throw new ProblemError('invalid_request');
    if (!actor(viewer)) throw notFound();
    const route = routeOf(id);
    if (route === null) throw notFound();
    const first = await withCurrentMetadataOwner(viewer, id, deadline, async (client, row, account) => {
      const partition = await readPartition(client, partitionOf(route));
      if (!partition || partition.writeState !== 'active') throw new ProblemError('dependency_unavailable');
      const change = await readCollectionMetadataHistoryEntry(client, {
        route,
        collectionId: id,
        curatorAccountId: viewer.accountId,
        revision,
      });
      if (!change) throw notFound();
      return {
        basis: historyBasis(row, viewer, account),
        change: collectionMetadataHistoryEntry(change),
        partition: { epoch: partition.epoch, node: partition.node },
        operator: account.operatorAccountId,
      };
    });
    const mediaIds = [
      ...new Set(
        [first.change.before.coverMediaId, first.change.after.coverMediaId].filter(
          (value): value is string => value !== null,
        ),
      ),
    ];
    const covers = new Map<string, Awaited<ReturnType<typeof readablePresentationCover>>>();
    await Promise.all(
      mediaIds.map(async (mediaId) => {
        covers.set(mediaId, await readablePresentationCover(dependencies, viewer, mediaId, deadline));
      }),
    );
    const final = await withCurrentMetadataOwner(viewer, id, deadline, async (client, row, account) => {
      const partition = await readPartition(client, partitionOf(route));
      if (!partition || partition.writeState !== 'active') throw new ProblemError('dependency_unavailable');
      const change = await readCollectionMetadataHistoryEntry(client, {
        route,
        collectionId: id,
        curatorAccountId: viewer.accountId,
        revision,
      });
      if (!change) throw new ProblemError('dependency_unavailable');
      return {
        basis: historyBasis(row, viewer, account),
        change: collectionMetadataHistoryEntry(change),
        partition: { epoch: partition.epoch, node: partition.node },
        operator: account.operatorAccountId,
      };
    });
    if (JSON.stringify(first) !== JSON.stringify(final)) throw new ProblemError('dependency_unavailable');
    const present = (snapshot: typeof first.change.before): CollectionMetadataHistorySnapshot => {
      const summary = snapshot.coverMediaId === null ? null : (covers.get(snapshot.coverMediaId) ?? null);
      const cover =
        snapshot.coverMediaId === null
          ? { state: 'none' as const }
          : summary
            ? { state: 'available' as const, mediaId: snapshot.coverMediaId, summary }
            : { state: 'unavailable' as const };
      return {
        title: snapshot.title,
        description: snapshot.description,
        visibility: snapshot.visibility,
        capabilities: [...(snapshot.capabilities ?? [])],
        presentationKind: snapshot.presentationKind,
        cover,
      };
    };
    return {
      collectionId: id,
      revision,
      recordedAt: first.change.recordedAt,
      changedFields: first.change.changedFields,
      before: present(first.change.before),
      after: present(first.change.after),
      basis: first.basis,
      actions: { review: true, reapply: false },
    };
  }

  async function present(
    viewer: Actor,
    row: Parameters<typeof collectionView>[0] & {
      coverMediaId: string | null;
      sourceGeneration: string;
    },
    deadline = deadlineFor(WORK_STEP_DEADLINE_MS),
    ownerManagement = false,
  ): Promise<CollectionView | SavedDynamicCollectionView> {
    const owner = ownerManagement && viewer.kind === 'account' && viewer.accountId === row.curatorAccountId;
    const cover =
      row.coverMediaId === null
        ? null
        : await readablePresentationCover(dependencies, viewer, row.coverMediaId, deadline);
    let editor = false;
    if (owner && viewer.scopes.includes('collection:update')) {
      const check = await accessCheck(
        access,
        viewer,
        'collection:update',
        { route: routeOf(row.id)!, id: row.id },
        { pool, deadline },
      );
      editor = await withCollectionReadConnection(pool, deadline, (client) => check(client));
    }
    if (row.coverMediaId !== null || owner) {
      const final = await loadCollection(viewer, row.id, deadline);
      if (!final) throw notFound();
      if (
        final.revision !== row.revision ||
        final.sourceGeneration !== row.sourceGeneration ||
        final.coverMediaId !== row.coverMediaId ||
        final.presentationKind !== row.presentationKind
      )
        throw new ProblemError('dependency_unavailable');
    }
    const view = {
      ...collectionView(row),
      ...collectionPresentation(row, cover),
      ...(owner
        ? {
            allowedVisibilityActions:
              editor && !isReadNextCollection(row.id, row.curatorAccountId)
                ? (row.builtinKind ? (['private'] as const) : (['private', 'unlisted', 'public'] as const)).filter(
                    (value) => value !== row.visibility,
                  )
                : [],
          }
        : {}),
      ...(editor && row.coverMediaId !== null ? { coverMediaId: row.coverMediaId } : {}),
    };
    const contribution = await collectionContribution(row, deadline);
    const presented = { ...view, ...contribution };
    if (presented.membershipKind === 'curated' && !canManageUnavailable(viewer, row.curatorAccountId)) {
      // The raw count includes withheld targets. Directory pages have no all-members disclosure evidence.
      presented.memberCount = null;
      if (!cover) presented.coverSource = 'none';
    }
    if (!contributionDeleted(contribution.attribution)) return presented;
    return { ...presented, curatorAccountId: null };
  }

  async function collectionContribution(
    row: Parameters<typeof collectionView>[0] & { sourceGeneration: string },
    deadline: number,
  ) {
    const curatorId = row.curatorAccountId;
    const attribution = curatorId
      ? ((
          await withCollectionReadConnection(pool, deadline, (client) =>
            readContributionAttributions(client, [curatorId]),
          )
        ).get(curatorId) ?? null)
      : null;
    if (row.membershipKind !== 'dynamic' || (row.visibility !== 'public' && row.visibility !== 'unlisted'))
      return { attribution };
    const collectionRoute = routeOf(row.id);
    if (collectionRoute === null) return { attribution };
    const members = await withCollectionReadConnection(pool, deadline, (client) =>
      client.query<{ generation: string; subjectId: string | null }>(publicGeneration.sql, [collectionRoute, row.id]),
    );
    const generation = members.rows[0]?.generation;
    if (!generation) return { attribution };
    return {
      attribution,
      generation,
      subjectIds: members.rows.map((item) => item.subjectId).filter((id): id is string => typeof id === 'string'),
    };
  }

  async function seesAll(viewer: Actor, curatorAccountId: string, deadline: number): Promise<boolean> {
    if (!actor(viewer) || viewer.accountId !== curatorAccountId || !viewer.scopes.includes('collection:read'))
      return false;
    const route = routeOf(viewer.accountId);
    if (route === null) return false;
    const account = await withCollectionReadConnection(pool, deadline, (client) =>
      readAccount(client, route, viewer.accountId),
    );
    return account !== null && grantCapable(account, viewer);
  }

  function unseal(token: string | null, binding: CursorBinding): { epoch: number; after: CursorKey[] } | null {
    if (token === null) return null;
    const decoded = decodeCursor(tokens, binding, token);
    if (!decoded.ok) throw invalidCursor();
    return { epoch: decoded.epoch, after: decoded.after };
  }

  function listCollections(
    viewer: Actor,
    options: CuratorPageOptions,
    preview?: { deadline: number },
  ): Promise<CollectionDirectoryPage>;
  function listCollections<Result>(
    viewer: Actor,
    options: CuratorPageOptions,
    preview: { deadline: number } | undefined,
    presentation: PagePresentation<CollectionDirectoryPage, Result>,
  ): Promise<Result>;
  function listCollections<Result>(
    viewer: Actor,
    options: CuratorPageOptions,
    preview?: { deadline: number },
    presentation?: PagePresentation<CollectionDirectoryPage, Result>,
  ): Promise<CollectionDirectoryPage | Result> {
    if (preview && (options.limit ?? DEFAULT_PAGE_SIZE) > 20) throw new ProblemError('invalid_request');
    return listCuratorPage(viewer, options, false, preview, presentation);
  }

  /** The account's public face uses the public index even when the curator is the viewer. */
  function listAccountCollections(viewer: Actor, options: CuratorPageOptions): Promise<CollectionDirectoryPage>;
  function listAccountCollections<Result>(
    viewer: Actor,
    options: CuratorPageOptions,
    presentation: PagePresentation<CollectionDirectoryPage, Result>,
  ): Promise<Result>;
  function listAccountCollections<Result>(
    viewer: Actor,
    options: CuratorPageOptions,
    presentation?: PagePresentation<CollectionDirectoryPage, Result>,
  ): Promise<CollectionDirectoryPage | Result> {
    return listCuratorPage(viewer, options, true, undefined, presentation);
  }

  async function listCuratorPage<Result>(
    viewer: Actor,
    options: CuratorPageOptions,
    publicOnly: boolean,
    preview?: { deadline: number },
    presentation?: PagePresentation<CollectionDirectoryPage, Result>,
  ): Promise<CollectionDirectoryPage | Result> {
    const deadline = presentation?.deadline ?? preview?.deadline ?? deadlineFor(WORK_STEP_DEADLINE_MS);
    const page = pageRequest(options, [
      'curatorAccountId',
      'cursor',
      'limit',
      'ownerManagement',
      'readNext',
      'readNextSubjectId',
      'title',
      'destinationType',
    ]);
    const { destinationType, readNextSubjectId } = options;
    const readNext = options.readNext === true;
    if (readNextSubjectId !== undefined && (!readNext || routeOf(readNextSubjectId) === null))
      throw new ProblemError('invalid_request');
    if (
      readNext &&
      (publicOnly ||
        options.ownerManagement !== true ||
        page.cursor != null ||
        preview ||
        destinationType !== undefined ||
        options.title !== undefined)
    )
      throw new ProblemError('invalid_request');
    if (
      destinationType !== undefined &&
      (typeof destinationType !== 'string' ||
        !destinationType.trim() ||
        destinationType.length > 128 ||
        destinationType.includes('\0') ||
        options.ownerManagement !== true ||
        publicOnly)
    )
      throw new ProblemError('invalid_request');
    const title = options.title?.trim();
    if (
      options.title !== undefined &&
      (!title ||
        options.title.length > 200 ||
        title.includes('\0') ||
        Array.from(title.normalize('NFKC').toLowerCase()).length > 600 ||
        options.ownerManagement !== true ||
        publicOnly)
    )
      throw new ProblemError('invalid_request');
    const curatorAccountId = options.curatorAccountId;
    if (typeof curatorAccountId !== 'string') throw new TypeError('Collection list options need a curator account id');
    const route = routeOf(curatorAccountId);
    if (route === null) throw notFound();
    // Presentation visibility is read before opening the page transaction. A visible account path
    // needs no private account read; only a hidden view needs the existing curator exception.
    const publicViews = await withCollectionReadConnection(pool, deadline, (client) =>
      readPublicViews(client, [curatorAccountId]),
    );
    const visible = publicViews.get(curatorAccountId)?.collections === true;
    const curator = (!publicOnly || !visible) && (await seesAll(viewer, curatorAccountId, deadline));
    const fullView = !publicOnly && curator;
    const ownerManagement = options.ownerManagement === true;
    if (ownerManagement && !fullView) throw notFound();
    const binding: CursorBinding = {
      operation: publicOnly ? 'library.account.collections' : 'library.collection.list',
      parameters: {
        curatorAccountId,
        fullView,
        ...(fullView && !destinationType ? { builtinOrder: 'primary-first' } : {}),
        ...(title ? { title, order: 'prefix' } : {}),
        ...(destinationType ? { destinationType } : {}),
        ...(ownerManagement ? { ownerManagement: true } : {}),
      },
    };
    const cursor = unseal(cursorToken(page.cursor), binding);
    const builtinCursor = cursor?.after[0] === 'builtin';
    if (destinationType && (builtinCursor || cursor?.after[0] === 'curated')) throw invalidCursor();
    if (
      builtinCursor &&
      (cursor.after.length !== 2 || typeof cursor.after[1] !== 'string' || routeOf(cursor.after[1]) !== route)
    )
      throw invalidCursor();
    // The first destination window may bring older lists forward. Continue at its last
    // ordinary row, carrying only the promoted IDs to skip as we pass them again.
    const destinationCursor = destinationType && !title ? cursor : null;
    const excluded = (destinationCursor?.after.slice(2) ?? []).map((id) => {
      if (typeof id !== 'string' || routeOf(id) !== route) throw invalidCursor();
      return id;
    });
    if (excluded.length > 3 || new Set(excluded).size !== excluded.length) throw invalidCursor();
    const after =
      builtinCursor || title
        ? null
        : listPosition(
            destinationCursor ? { ...destinationCursor, after: destinationCursor.after.slice(0, 2) } : cursor,
            route,
          );
    const titleAfter =
      title && cursor && !builtinCursor && !(cursor.after.length === 1 && cursor.after[0] === 'curated')
        ? cursor.after
        : null;
    if (
      titleAfter &&
      (titleAfter.length !== 3 ||
        titleAfter[0] !== 'title' ||
        typeof titleAfter[1] !== 'string' ||
        typeof titleAfter[2] !== 'string' ||
        routeOf(titleAfter[2]) !== route)
    )
      throw invalidCursor();
    if (!visible && !curator) {
      const body = { collections: [], next: null };
      return presentation ? presentation.present(body) : body;
    }
    const listFilter = specializeCollectionListPolicy(access, fullView);
    if (listFilter.status !== 'ready' || ((readNext || destinationType) && listFilter.source !== 'curator'))
      throw new ProblemError('dependency_unavailable');
    const logical =
      !readNext && !destinationType && fullView && (cursor === null || builtinCursor)
        ? await builtins.discover(viewer, builtinCursor ? String(cursor.after[1]) : null, page.limit + 1, deadline)
        : [];
    const shownLogical = logical.slice(0, page.limit);
    const remaining = page.limit - shownLogical.length;
    const result = await readOnly(pool, deadline, async (client) => {
      const partition = await readPartition(client, partitionOf(route));
      if (!partition) throw new ProblemError('partition_unavailable');
      if (cursor && cursor.epoch !== partition.epoch) throw new ProblemError('stale_cursor');
      if (readNext) {
        const row = await readCollectionRow(client, { route, id: readNextCollectionId(curatorAccountId) });
        if (
          row &&
          (row.curatorAccountId !== curatorAccountId ||
            row.membershipKind !== 'curated' ||
            row.visibility !== 'private' ||
            row.state !== 'active')
        )
          throw notFound();
        // Only the owner may ask. Compare the exact stored identity in the header's snapshot.
        const match =
          row && readNextSubjectId
            ? await readNextMembershipPlan({ route, collection_id: row.id, subject_id: readNextSubjectId }).run(client)
            : null;
        return {
          partition,
          collections: row ? [row] : [],
          next: null,
          ...(readNextSubjectId && { readNextMembership: { subjectId: readNextSubjectId, present: !!match } }),
        };
      }
      const parameters = {
        route,
        curator_account_id: curatorAccountId,
        after_updated_at: after?.updatedAt ?? ABSENT_UPDATED_AT,
        after_id: after?.id ?? ABSENT_ID,
        has_cursor: after !== null,
        limit: remaining + 1,
      };
      const rows = title
        ? await collectionTitlePagePlan({
            route,
            curator_account_id: curatorAccountId,
            prefix: title,
            destinations: !!destinationType,
            has_cursor: !!titleAfter,
            after_title: String(titleAfter?.[1] ?? ''),
            after_id: String(titleAfter?.[2] ?? '00000000-0000-0000-0000-000000000000'),
            limit: remaining + 1,
          }).run(client)
        : destinationType
          ? await collectionDestinationPagePlan({
              ...parameters,
              preferred: destinationType,
              suggestions: cursor ? 0 : Math.min(3, remaining - 1),
              excluded,
            }).run(client)
          : await collectionDirectoryPagePlan(parameters, listFilter).run(client);
      const hasMore = rows.length > remaining;
      const shown = rows.slice(0, remaining);
      const last = shown.at(-1);
      const position: CursorKey[] = !last
        ? ['curated']
        : 'updatedAtExact' in last
          ? [String(last.updatedAtExact), last.id]
          : ['title', last.title!, last.id];
      if (destinationType && !title) {
        position.push(
          ...(cursor ? excluded : shown.flatMap((row) => ('promoted' in row && row.promoted ? [row.id] : []))),
        );
      }
      return {
        partition,
        collections: shown,
        next:
          logical.length > shownLogical.length
            ? encodeCursor(tokens, binding, {
                epoch: partition.epoch,
                after: ['builtin', shownLogical.at(-1)!.id],
              })
            : hasMore
              ? encodeCursor(tokens, binding, {
                  epoch: partition.epoch,
                  after: position,
                })
              : null,
      };
    });
    if (readNextSubjectId) {
      // Do not turn a withheld placement into a membership oracle. Require the same disclosure on a miss.
      const [visible] = await readableMemberTargets(
        dependencies,
        viewer,
        [{ family: 'subject', id: readNextSubjectId }],
        deadline,
      );
      if (!visible) throw notFound();
    }
    const collections: CollectionDirectoryPage['collections'] = [];
    for (const collection of shownLogical) {
      if (
        collection.visibility !== 'private' ||
        collection.presentationKind !== null ||
        collection.coverSource === 'pending'
      ) {
        const stored = await loadCollection(viewer, collection.id, deadline);
        if (!stored) throw notFound();
        if (stored.revision !== collection.revision || stored.visibility !== collection.visibility)
          throw new ProblemError('dependency_unavailable');
        collections.push(await present(viewer, stored, deadline, ownerManagement));
      } else {
        collections.push(ownerManagement ? { ...collection, allowedVisibilityActions: [] } : collection);
      }
    }
    for (const row of result.collections) collections.push(await present(viewer, row, deadline, ownerManagement));
    if (preview) {
      const previews = await readCollectionPreviews(
        dependencies,
        viewer,
        result.collections,
        preview.deadline,
        async (parent) => {
          const current = await loadCollection(viewer, parent.id, preview.deadline);
          if (!current) throw notFound();
          if (
            current.revision !== parent.revision ||
            current.sourceGeneration !== parent.sourceGeneration ||
            current.membershipKind !== parent.membershipKind
          )
            throw new ProblemError('dependency_unavailable');
        },
        (previews) => retainPreview(viewer, result.collections, previews, preview.deadline),
      );
      for (const collection of collections)
        Object.assign(
          collection,
          previews.get(collection.id) ?? {
            previewMembers: [],
            previewStatus: 'pending',
          },
        );
    }
    const body: CollectionDirectoryPage = {
      next: result.next,
      collections,
      ...(readNext ? { readNext: true as const } : {}),
      ...('readNextMembership' in result &&
        result.readNextMembership && { readNextMembership: result.readNextMembership }),
      ...(ownerManagement ? { ownerManagement: 'owner' as const, ownerAccountId: curatorAccountId } : {}),
    };
    const presented = presentation ? await presentation.present(body) : body;
    const currentViews = await withCollectionReadConnection(pool, deadline, (client) =>
      readPublicViews(client, [curatorAccountId]),
    );
    if (curator && !(await seesAll(viewer, curatorAccountId, deadline))) throw notFound();
    if (!curator && currentViews.get(curatorAccountId)?.collections !== true)
      throw new ProblemError('dependency_unavailable');
    // No owner checkout spans presentation. Reauthorize the original parents
    // after mounted FULL hydration, preserving their exact native incarnation.
    for (const original of result.collections) {
      const current = await loadCollection(viewer, original.id, deadline);
      if (!current) throw notFound();
      if (
        current.revision !== original.revision ||
        current.sourceGeneration !== original.sourceGeneration ||
        current.membershipKind !== original.membershipKind ||
        current.curatorAccountId !== original.curatorAccountId
      )
        throw new ProblemError('dependency_unavailable');
    }
    const current = await withCollectionReadConnection(pool, deadline, (client) =>
      readPartition(client, partitionOf(route)),
    );
    if (!current) throw new ProblemError('partition_unavailable');
    if (
      current.epoch !== result.partition.epoch ||
      current.node !== result.partition.node ||
      current.writeState !== result.partition.writeState
    )
      throw new ProblemError('dependency_unavailable');
    return presented;
  }

  async function readBuiltinMembers(
    viewer: Actor,
    id: string,
    options: CollectionMemberQuery,
    deadline: number,
    readViewerFacts?: ReadMemberViewerFacts,
    logical?: BuiltinCollectionView,
    beforeGeneralPage?: () => Promise<void>,
  ) {
    if (options.filter === undefined && options.sort === undefined) {
      return builtins.members(viewer, id, { ...options, deadline });
    }
    const admission = await admitCollectionMemberQuery(dependencies, viewer, options, deadline);
    let pageWork;
    if (
      viewer.kind === 'account' &&
      logical?.builtinKind === 'everything' &&
      logical.revision === 0 &&
      admission.filter
    ) {
      // This direct page can return before the ordinary built-in reader and its empty proof.
      await admitPersonalPopulation(dependencies, viewer, 'everything', deadline);
      pageWork = ownerQueryWork(options.limit ?? 20, options.view ?? 'BASIC', deadline);
      const prepared = await readLogicalEverythingMembers(
        dependencies,
        viewer,
        id,
        admission,
        { ...options, ...(readViewerFacts ? { readViewerFacts } : {}) },
        deadline,
        pageWork,
      );
      if (prepared) return prepared;
    }
    await beforeGeneralPage?.();
    return builtins.members(viewer, id, {
      ...options,
      deadline,
      ...(readViewerFacts ? { readViewerFacts } : {}),
      ...(admission.filter && admission.releaseDigest
        ? {
            query: {
              filter: admission.filter,
              releaseDigest: admission.releaseDigest,
              admission,
              ...(pageWork ? { pageWork } : {}),
            },
          }
        : {}),
    });
  }

  /** Common dynamic/curated reader; the native curated primitive retains its occurrence DTO. */
  async function readMembers(
    viewer: Actor,
    collectionId: string,
    options: CollectionMemberQuery & { reviewRevision?: number; reviewUntil?: number } = {},
    deadline: number = deadlineFor(WORK_STEP_DEADLINE_MS),
    readViewerFacts?: ReadMemberViewerFacts,
    beforeGeneralPage?: () => Promise<void>,
  ) {
    pageRequest(options, ['cursor', 'limit', 'filter', 'sort', 'view', 'languages', 'reviewRevision', 'reviewUntil']);
    if (options.reviewRevision !== undefined || options.reviewUntil !== undefined) {
      const { reviewRevision, reviewUntil, ...query } = options;
      if (reviewRevision === undefined || reviewUntil === undefined) throw new ProblemError('invalid_request');
      if (!actor(viewer) || (viewer.requestedBy !== null && viewer.requestedBy !== viewer.accountId)) throw notFound();
      const current = async () => {
        const source = await withReadableCollection(viewer, collectionId, deadline, async (_client, row, account) =>
          account && grantCapable(account, viewer) && row.curatorAccountId === viewer.accountId ? row : null,
        );
        if (!source) throw notFound();
        return source;
      };
      const review = collectionReview(dependencies, viewer, await current(), { ...query, reviewRevision, reviewUntil });
      if (query.filter === undefined)
        return listMembers(
          viewer,
          collectionId,
          { limit: MAX_PAGE_SIZE },
          deadline,
          'all',
          query.languages,
          undefined,
          review,
        );
      const page = await readOwnerFilterPage(dependencies, viewer, collectionId, { ...query, review }, deadline);
      review.check(await current());
      return page;
    }
    const logical = await builtins.read(viewer, collectionId, 'collection:read', deadline);
    if (logical)
      return readBuiltinMembers(viewer, collectionId, options, deadline, readViewerFacts, logical, beforeGeneralPage);
    await beforeGeneralPage?.();
    const collection = await loadCollection(viewer, collectionId, deadline);
    if (!collection) throw notFound();
    if (collection.membershipKind === 'dynamic') {
      if (collection.visibility === 'private' && collection.builtinKind)
        return readBuiltinMembers(viewer, collectionId, options, deadline, readViewerFacts);
      return readDynamicMembers(viewer, collection, options, deadline);
    }
    if (options.filter !== undefined || options.sort !== undefined)
      return readOwnerFilterPage(dependencies, viewer, collectionId, options, deadline);
    return listMembers(
      viewer,
      collectionId,
      {
        ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
        ...(options.limit === undefined ? {} : { limit: options.limit }),
      },
      deadline,
      'all',
      options.languages,
    );
  }

  /** Capture native source and reader lifetime with every home released before foreign work. */
  async function observeMemberSource(viewer: Actor, id: string, deadline: number) {
    const capture = async () => {
      const logical = await builtins.read(viewer, id, 'collection:read', deadline);
      const source = logical
        ? { logical, version: await builtins.sourceVersion(viewer, logical, deadline, true) }
        : await loadCollection(viewer, id, deadline);
      if (!source) throw notFound();
      const reader =
        viewer.kind === 'account'
          ? await withCollectionReadConnection(pool, deadline, (client) =>
              readAccount(client, routeOf(viewer.accountId)!, viewer.accountId),
            )
          : null;
      return JSON.stringify({ source, reader, viewer }, (_key, value) =>
        typeof value === 'bigint' ? value.toString() : value,
      );
    };
    const before = await capture();
    return async () => {
      if (before !== (await capture())) throw new ProblemError('stale_cursor');
    };
  }

  /** Attach the retained private projection only to exact native admitted occurrences. */
  async function withViewerFacts<T extends { members: readonly { subjectId: string | null; id?: string }[] }>(
    viewer: Actor,
    result: T,
    deadline: number = deadlineFor(WORK_STEP_DEADLINE_MS),
    revalidate?: () => Promise<void>,
  ): Promise<T & { viewerFacts?: ViewerPersonalActionsPage }> {
    if (viewer.kind !== 'account' || result.members.length === 0) return result;
    if (result.members.length > MAX_VIEWER_FACTS_ROWS)
      throw new RangeError('Collection personal actions accept at most 100 raw members');
    const catalogueRows = result.members.filter((member) => member.subjectId !== null);
    if (!catalogueRows.length) {
      await revalidate?.();
      return result;
    }
    let facts: ViewerPersonalActionsPage;
    let subjectsCurrent: (() => Promise<boolean>) | undefined;
    try {
      if (!dependencies.viewerPersonalActions) {
        facts = { state: 'unavailable', reason: 'currentness', retryable: true };
      } else {
        const subjects = await readSubjectSummaryObservation({ ...dependencies, actor: viewer, deadline }, [
          ...new Set(catalogueRows.map((member) => member.subjectId!)),
        ]);
        subjectsCurrent = () => subjects.current();
        // Missing native type evidence is unavailable, never a fabricated type or canonical sibling operand.
        const rows = result.members.flatMap((member, index) => {
          if (member.subjectId === null) return [];
          const subject = subjects.summaries.get(member.subjectId);
          return subject?.id === member.subjectId
            ? [{ rowKey: member.id ?? String(index), subjectId: member.subjectId, resourceType: subject.type }]
            : [];
        });
        facts =
          rows.length !== catalogueRows.length
            ? { state: 'unavailable', reason: 'identity', retryable: true }
            : await dependencies.viewerPersonalActions(viewer, rows, STANDARD_QUESTION_ID, deadline, true);
      }
      if (subjectsCurrent && !(await subjectsCurrent()))
        facts = { state: 'unavailable', reason: 'currentness', retryable: true };
    } catch (error) {
      // Operand/size violations are errors, never a truncated or successful private result.
      if (error instanceof RangeError) throw error;
      facts = { state: 'unavailable', reason: 'currentness', retryable: true };
    }
    // This must follow the last foreign action and Semantic finalization, even for unavailable facts.
    await revalidate?.();
    return { ...result, viewerFacts: facts };
  }

  async function readDynamicMembers(
    viewer: Actor,
    collection: StoredCollection,
    options: CollectionMemberQuery,
    deadline: number,
  ) {
    const collectionId = collection.id;
    const route = routeOf(collectionId)!;
    const revalidate = async () => {
      const current = await loadCollection(viewer, collectionId, deadline);
      if (!current) throw notFound();
      if (
        current.revision !== collection.revision ||
        current.sourceGeneration !== collection.sourceGeneration ||
        current.visibility !== collection.visibility ||
        current.curatorAccountId !== collection.curatorAccountId
      )
        throw new ProblemError('stale_cursor');
    };
    if (
      collection.visibility !== 'private' &&
      !(options.filter !== undefined && viewer.kind === 'account' && viewer.accountId === collection.curatorAccountId)
    ) {
      // Explicit COMPLETE output is the entire public read authority. Never load the curator's rule here.
      if (options.filter !== undefined || (options.sort !== undefined && options.sort !== 'id'))
        throw new ProblemError('unsupported_query');
      return readPublicCollectionMembers(dependencies, {
        actor: viewer,
        collectionId,
        sourceGeneration: collection.sourceGeneration,
        limit: options.limit ?? DEFAULT_PAGE_SIZE,
        ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
        ...(options.view === undefined ? {} : { view: options.view }),
        ...(options.languages === undefined ? {} : { languages: options.languages }),
        deadline,
        revalidate,
      });
    }
    // An explicit admitted owner query selects the private working graph even after public activation.
    // A management grant is insufficient to execute another curator's private predicates.
    if (
      viewer.kind !== 'account' ||
      viewer.accountId !== collection.curatorAccountId ||
      routeOf(viewer.accountId) !== route
    )
      throw notFound();
    const saved = await readOnly(pool, deadline, (client) => readSavedCollectionRule(client, route, collectionId));
    if (!saved) throw new ProblemError('dependency_unavailable');
    if (saved.collectionRevision !== collection.revision || saved.sourceGeneration !== collection.sourceGeneration)
      throw new ProblemError('stale_cursor');
    const admission = await admitSavedCollectionMemberQuery(dependencies, viewer, saved, options, deadline);
    if (admission.source === 'catalogue') {
      if (!dependencies.search || !dependencies.routeKey) throw new ProblemError('dependency_unavailable');
      const limit = options.limit ?? DEFAULT_PAGE_SIZE;
      const time = await withCollectionReadConnection(pool, deadline, (client) =>
        mintReadTime(client, dependencies.clock),
      );
      const lifetime = async () => {
        const account = await withCollectionReadConnection(pool, deadline, (client) =>
          readAccount(client, route, viewer.accountId),
        );
        if (!account || !grantCapable(account, viewer)) throw notFound();
        return {
          minimumAuthnEpoch: account.minimumAuthnEpoch.toString(),
          operator: account.operatorAccountId ?? '',
        };
      };
      try {
        const authorize = async (at: AuthoritativeTime) => {
          const checks = await prepareCollectionRuleAuthority(
            dependencies,
            viewer,
            admission.filter,
            { time: at, read: true },
            deadline,
            saved.geo,
          );
          await readOnly(pool, deadline, (client) => authorizeCollectionRule(client, { time: at }, checks));
          await revalidate();
        };
        const firstLifetime = await lifetime();
        await authorize(time);
        return await dependencies.search
          .savedCatalogueMembers({
            actor: viewer,
            collection: {
              id: collectionId,
              revision: collection.revision,
              ruleRevision: saved.revision,
              sourceGeneration: saved.sourceGeneration,
              reader: firstLifetime,
            },
            ...(admission.filter ? { filter: admission.filter } : {}),
            ...(saved.geo ? { geo: saved.geo, sort: saved.sort } : {}),
            release: { digest: saved.releaseDigest, release: admission.release! },
            limit,
            ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
            scope: { access, actor: viewer, routeKey: dependencies.routeKey, nativeT: time, deadline },
            async revalidate() {
              const finalTime = await withCollectionReadConnection(pool, deadline, (client) =>
                mintReadTime(client, dependencies.clock),
              );
              try {
                await authorize(finalTime);
                const finalLifetime = await lifetime();
                if (
                  finalLifetime.minimumAuthnEpoch !== firstLifetime.minimumAuthnEpoch ||
                  finalLifetime.operator !== firstLifetime.operator
                )
                  throw new ProblemError('stale_cursor');
              } finally {
                releaseOperationalTime(finalTime);
              }
            },
          })
          .catch((error: unknown) => {
            // Search's restart from a superseded saved cursor is this members cursor's stale response.
            if (options.cursor != null && error instanceof ProblemError && error.code === 'search_restart_required')
              throw new ProblemError('stale_cursor');
            throw error;
          });
      } catch (error) {
        if (saved.geo && error instanceof GrantDeniedError) throw notFound();
        throw error;
      } finally {
        releaseOperationalTime(time);
      }
    }
    await admitPersonalPopulation(
      dependencies,
      viewer,
      collection.builtinKind === 'state' || collection.builtinKind === 'liked' ? collection.builtinKind : null,
      deadline,
    );
    const pagePlan = ordinaryCollectionPagePlan(
      options.limit ?? DEFAULT_PAGE_SIZE,
      options.view === 'FULL' ? 'FULL' : 'BASIC',
    );
    const bound = await bindOwnerFilterRead(
      dependencies,
      viewer,
      collectionId,
      admission,
      deadline,
      undefined,
      pagePlan,
    );
    if (bound.status !== 'bound') throw new ProblemError('dependency_unavailable');
    const { binding } = bound;
    try {
      if (
        binding.input.actor !== viewer ||
        binding.input.collectionId !== collectionId ||
        binding.input.deadline > deadline ||
        binding.scope.key.source.kind !== 'library' ||
        binding.scope.key.source.identity.scope === 'public_output' ||
        binding.scope.key.source.identity.accountId !== viewer.accountId ||
        binding.scope.key.source.identity.route !== route ||
        binding.scope.key.source.identity.generation !== saved.sourceGeneration
      )
        throw new ProblemError('dependency_unavailable');
      const authorize = async (time: AuthoritativeTime) => {
        const checks = await prepareCollectionRuleAuthority(
          dependencies,
          viewer,
          admission.filter!,
          { time, read: true },
          deadline,
        );
        await readOnly(pool, deadline, (client) => authorizeCollectionRule(client, { time }, checks));
        await revalidate();
      };
      await authorize(binding.input.at);
      const result = await readBoundOwnerFilterPage(dependencies, admission, options, binding);
      const finalTime = await withCollectionReadConnection(pool, deadline, (client) =>
        mintReadTime(client, dependencies.clock),
      );
      try {
        await authorize(finalTime);
      } finally {
        releaseOperationalTime(finalTime);
      }
      return result;
    } finally {
      releaseNativeOwnerFilterRead(binding);
    }
  }

  /** Sitemap timestamps belong to stored metadata, never to the public dynamic Collection DTO. */
  async function readSitemapCollection(collectionId: string, deadline: number) {
    const viewer = { kind: 'anonymous' } as const;
    const collection = await loadCollection(viewer, collectionId, deadline);
    if (!collection || collection.visibility !== 'public') throw notFound();
    if (collection.membershipKind === 'dynamic') {
      // Prove an actual selected output through the ordinary Source reader, including genuine empty output.
      await readDynamicMembers(viewer, collection, { limit: 1 }, deadline);
    }
    return { id: collection.id, lastModified: iso(collection.updatedAt) };
  }

  /** Curated occurrence primitive. Dynamic callers use readMembers and its discriminated page/preparation result. */
  async function listMembers(
    viewer: Actor,
    collectionId: string,
    options: { cursor?: string | null; limit?: number } = {},
    deadline: number = deadlineFor(WORK_STEP_DEADLINE_MS),
    projection: 'all' | 'subjects' | 'disclosed' = 'all',
    languages?: readonly string[],
    subjectBinding?: { release: string; revision: number },
    review?: CollectionReview,
  ): Promise<{ members: MemberView[]; next: string | null }> {
    const page = pageRequest(options, ['cursor', 'limit']);
    const binding: CursorBinding = {
      operation: subjectBinding ? 'subject.members' : 'library.collection.members',
      parameters: { collectionId, ...subjectBinding },
    };
    const saved = review?.position();
    async function capture() {
      const result = await withReadableCollection(
        viewer,
        collectionId,
        deadline,
        async (client, collection, account) => {
          if (review) {
            if (!actor(viewer) || !account || !grantCapable(account, viewer)) throw notFound();
            review.check(collection);
          }
          if (collection.membershipKind === 'dynamic') throw new ProblemError('unsupported_query');
          const route = routeOf(collectionId)!;
          if (subjectBinding && collection.revision !== subjectBinding.revision) throw new ProblemError('stale_cursor');
          // (route, collection_id, ordinal_key) is unique. A maximal suffix seeks
          // strictly beyond that ordinal without putting any occurrence ID in the review.
          const position = saved
            ? saved.after === null
              ? null
              : { ordinalKey: saved.after, memberId: ABSENT_ID }
            : memberPosition(unseal(cursorToken(page.cursor), binding), route, collectionMemberEpoch(collection));
          const rows = await memberPage.run(client, {
            reading_account: projection === 'all' ? readingOwner(viewer, collection) : null,
            route,
            collection_id: collectionId,
            after_ordinal_key: position?.ordinalKey ?? null,
            after_member_id: position?.memberId ?? null,
            limit: page.limit + 1,
          });
          return { collection, rows };
        },
      );
      if (result === null) throw notFound();
      return result;
    }
    // The authorized parent, order epoch and raw prefix belong to one source snapshot.
    const original = await capture();
    const { collection, rows } = original;
    const considered = rows.slice(0, page.limit);
    const hasMore = rows.length > page.limit;
    let revalidated = false;
    const revalidate = async () => {
      // Check the entire admitted prefix including the lookahead after foreign reads.
      const current = await capture();
      if (JSON.stringify(current) !== JSON.stringify(original)) throw new ProblemError('stale_cursor');
      revalidated = true;
    };
    const { routeKey } = dependencies;
    if (projection === 'disclosed' && !routeKey) throw new ProblemError('dependency_unavailable');
    const members = await discloseOccurrences(
      dependencies,
      viewer,
      // Editorial previews keep the original positions without reading unrelated targets.
      projection === 'subjects' ? considered.filter((row) => row.targetFamily === 'subject') : considered,
      deadline,
      projection === 'all' && canManageUnavailable(viewer, collection.curatorAccountId),
      projection === 'disclosed' && routeKey
        ? { routeKey, revalidate, ...(languages ? { languages } : {}) }
        : undefined,
      languages,
    );
    if (!revalidated) await revalidate();
    const last = considered.at(-1);
    if (saved) return { members, next: hasMore && last ? saved.next(last.ordinalKey) : null };
    return nativeMemberPage(
      members,
      // Cursor epoch 0 is rejected by the seal, while a new Collection's order epoch is 0.
      hasMore && last ? { epoch: collectionMemberEpoch(collection) + 1, after: [last.ordinalKey, last.id] } : null,
      (position) => encodeCursor(tokens, binding, position),
      (cursor) => decodeCursor(tokens, binding, cursor),
    );
  }

  // The index selects candidate headers only. Charge malformed and withheld entries to the raw page.
  async function listReadings(
    viewer: Actor,
    collectionId: string,
    readingFrom: string,
    options: { cursor?: string | null; limit?: number } = {},
    deadline: number = deadlineFor(WORK_STEP_DEADLINE_MS),
    languages?: readonly string[],
    destinationLanguages = languages,
  ) {
    if (!readingDay(readingFrom)) throw new ProblemError('invalid_request');
    const { cursor, limit } = pageRequest(options, ['cursor', 'limit']);
    const binding = { operation: 'library.collection.members', parameters: { collectionId, readingFrom, limit } };
    const route = routeOf(collectionId);
    if (route === null) throw notFound();
    const capture = async () => {
      const source = await withReadableCollection(viewer, collectionId, deadline, async (client, collection) => {
        if (!isPublicCuratedCopySource(collection)) return null;
        const position = unseal(cursorToken(cursor), binding);
        // The empty ordinal sorts before every stored placement, including on the first day.
        const [day = readingFrom, ordinal = '', member = collectionId] = position?.after ?? [];
        if (position) {
          if (
            position.after.length !== 3 ||
            typeof day !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
            day < readingFrom ||
            typeof ordinal !== 'string' ||
            !isOrdinalKey(ordinal) ||
            typeof member !== 'string' ||
            routeOf(member) !== route
          )
            throw invalidCursor();
          if (position.epoch !== collection.revision) throw new ProblemError('stale_cursor');
        }
        const rows = await calendarPage.run(client, {
          route,
          collection_id: collectionId,
          after_day: String(day),
          after_ordinal_key: String(ordinal),
          after_member_id: String(member),
          limit: limit + 1,
        });
        return { collection, rows };
      });
      if (!source) throw notFound();
      return source;
    };
    const original = await capture();
    const revalidate = async () => {
      if (JSON.stringify(await capture()) !== JSON.stringify(original)) throw new ProblemError('stale_cursor');
    };
    const considered = original.rows.slice(0, limit);
    const routeKey = dependencies.routeKey;
    if (languages && !routeKey) throw new ProblemError('dependency_unavailable');
    const members = await discloseOccurrences(
      dependencies,
      viewer,
      considered.filter((row) => readingTarget(row.note)),
      deadline,
      false,
      languages && routeKey ? { routeKey, languages, revalidate } : undefined,
      destinationLanguages,
    );
    if (!languages) await revalidate();
    const last = considered.at(-1);
    return {
      members,
      next:
        last && original.rows.length > limit
          ? encodeCursor(tokens, binding, {
              epoch: original.collection.revision,
              after: [last.readingDay!, last.ordinalKey, last.id],
            })
          : null,
    };
  }

  async function readSharedMember(
    collectionId: string,
    memberId: string,
    languages: readonly string[],
    deadline: number,
    owner?: Actor,
  ) {
    const route = routeOf(collectionId);
    if (route === null || routeOf(memberId) !== route) throw notFound();
    const routeKey = dependencies.routeKey;
    if (!routeKey) throw new ProblemError('dependency_unavailable');

    const capture = async () => {
      const source = await withReadableCollection(
        owner ?? ANONYMOUS,
        collectionId,
        deadline,
        async (client, collection) => {
          const privateReader = owner ? readingOwner(owner, collection) : null;
          if (owner ? !privateReader : !isPublicCuratedCopySource(collection)) return null;
          const member = await readingMember.run(client, {
            route,
            collection_id: collectionId,
            member_id: memberId,
            reading_account: privateReader,
          });
          return member
            ? { collection: { id: collection.id, title: collection.title, revision: collection.revision }, member }
            : null;
        },
      );
      if (!source) throw notFound();
      return source;
    };
    const original = await capture();
    const revalidate = async () => {
      if (JSON.stringify(await capture()) !== JSON.stringify(original)) throw notFound();
    };
    const [member] = await discloseOccurrences(dependencies, owner ?? ANONYMOUS, [original.member], deadline, !!owner, {
      routeKey,
      languages,
      revalidate,
    });
    if (!member) throw notFound();
    const point = { collection: original.collection, member };
    if (owner || member.destination?.state !== 'available') return point;
    const readingWorkId = await publicReadingWork({ pool, access, actor: ANONYMOUS, routeKey, deadline }, member);
    await revalidate();
    return readingWorkId ? { ...point, readingWorkId } : point;
  }

  async function readSharedMemberContext(
    collectionId: string,
    memberId: string,
    languages: readonly string[],
    deadline: number,
  ) {
    const route = routeOf(collectionId);
    if (route === null || routeOf(memberId) !== route) throw notFound();
    const routeKey = dependencies.routeKey;
    if (!routeKey) throw new ProblemError('dependency_unavailable');

    const capture = async () => {
      const source = await withReadableCollection(ANONYMOUS, collectionId, deadline, async (client, collection) => {
        if (!isPublicCuratedCopySource(collection)) return null;
        const rows = await memberContext.run(client, {
          route,
          collection_id: collectionId,
          member_id: memberId,
          side_limit: MEMBER_CONTEXT_SIDE_LIMIT,
        });
        return rows.length
          ? {
              collection: { id: collection.id, title: collection.title, revision: collection.revision },
              orderEpoch: collection.orderEpoch,
              rows,
            }
          : null;
      });
      if (!source) throw notFound();
      return source;
    };

    const original = await capture();
    const members = await discloseOccurrences(dependencies, ANONYMOUS, original.rows, deadline, false, {
      routeKey,
      languages,
      async revalidate() {
        if (JSON.stringify(await capture()) !== JSON.stringify(original)) throw notFound();
      },
    });
    if (!members.some((member) => member.id === memberId)) throw notFound();
    return { collection: original.collection, anchorMemberId: memberId, members };
  }

  async function listMemberApplications(viewer: Actor, collectionId: string, memberId: string, deadline: number) {
    const route = routeOf(collectionId);
    if (route === null || routeOf(memberId) !== route) throw notFound();
    const capture = async () => {
      const source = await withReadableCollection(viewer, collectionId, deadline, async (client, collection) => {
        if (collection.membershipKind === 'dynamic') throw new ProblemError('unsupported_query');
        const member = await client.query<{ targetFamily: string; targetId: string; appliedSubjectIds: string[] }>(
          `SELECT m.target_family AS "targetFamily", m.target_id AS "targetId",
                  ARRAY(SELECT a.applied_subject_id FROM library.collection_member_application a
                    WHERE a.route=m.route AND a.collection_id=m.collection_id AND a.member_id=m.member_id
                    ORDER BY a.applied_subject_id LIMIT $4) AS "appliedSubjectIds"
           FROM library.collection_member m
           WHERE m.route=$1 AND m.collection_id=$2 AND m.member_id=$3 AND m.deletion_id IS NULL`,
          [route, collectionId, memberId, COLLECTION_MEMBER_APPLICATION_LIMIT],
        );
        return { revision: collection.revision, member: member.rows[0] ?? null };
      });
      if (!source?.member) throw notFound();
      return { revision: source.revision, member: source.member };
    };
    const admitted = await capture();
    const { appliedSubjectIds } = admitted.member;
    const [visible] = await readableMemberTargets(dependencies, viewer, [memberTarget(admitted.member)], deadline);
    if (!visible) throw notFound();
    const readable = new Set(
      appliedSubjectIds.length
        ? await requireLibraryPresentation().identity.readable(
            { ...anchors, actor: viewer, context: { pool, deadline } },
            appliedSubjectIds,
          )
        : [],
    );
    if (JSON.stringify(await capture()) !== JSON.stringify(admitted)) throw new ProblemError('stale_cursor');
    return { appliedSubjectIds: appliedSubjectIds.filter((id) => readable.has(id)) };
  }

  async function listAppliedMembers(
    viewer: Actor,
    collectionId: string,
    appliedSubjectId: string,
    options: { cursor?: string | null; limit?: number },
    deadline: number,
  ) {
    const route = routeOf(collectionId);
    if (route === null || routeOf(appliedSubjectId) === null) throw notFound();
    const page = pageRequest(options, ['cursor', 'limit']);
    const binding: CursorBinding = {
      operation: 'library.collection.applied-members',
      parameters: { collectionId, appliedSubjectId, viewer: actor(viewer) ? viewer.accountId : null },
    };
    const capture = async () => {
      const source = await withReadableCollection(viewer, collectionId, deadline, async (client, collection) => {
        if (collection.membershipKind === 'dynamic') throw new ProblemError('unsupported_query');
        // Both counters are monotonic. A physical order repair can advance only the order epoch.
        const epoch = collection.revision + collection.orderEpoch;
        const position = memberPosition(unseal(cursorToken(page.cursor), binding), route, epoch);
        const result = await client.query<MemberRow>(
          `WITH candidates AS MATERIALIZED (
              SELECT a.route, a.collection_id, a.member_id, a.live_ordinal
              FROM library.collection_member_application a
              WHERE a.route=$1 AND a.collection_id=$2 AND a.applied_subject_id=$3 AND a.live_ordinal IS NOT NULL
                AND (a.live_ordinal, a.member_id) > ($4::text COLLATE "C", $5::uuid)
              ORDER BY a.live_ordinal, a.member_id LIMIT $6
            )
            SELECT m.member_id AS id, m.target_family AS "targetFamily", m.target_id AS "targetId", m.subject_id AS "subjectId", m.note, m.destination, NULL::text AS "readingChoice",
                   m.ordinal_key AS "ordinalKey", m.added_at::text AS "addedAt"
            FROM candidates a JOIN library.collection_member m
              ON (m.route,m.collection_id,m.member_id)=(a.route,a.collection_id,a.member_id)
            WHERE m.deletion_id IS NULL
            ORDER BY a.live_ordinal, a.member_id`,
          [
            route,
            collectionId,
            appliedSubjectId,
            position?.ordinalKey ?? '',
            position?.memberId ?? '00000000-0000-0000-0000-000000000000',
            page.limit + 1,
          ],
        );
        return { epoch, rows: result.rows };
      });
      if (!source) throw notFound();
      return source;
    };
    const admitted = await capture();
    const context = { ...anchors, actor: viewer, context: { pool, deadline } };
    const identity = requireLibraryPresentation().identity;
    if (!(await identity.readable(context, [appliedSubjectId])).includes(appliedSubjectId)) throw notFound();
    const considered = admitted.rows.slice(0, page.limit);
    const members = await discloseOccurrences(dependencies, viewer, considered, deadline);
    if (JSON.stringify(await capture()) !== JSON.stringify(admitted)) throw new ProblemError('stale_cursor');
    const last = considered.at(-1);
    return nativeMemberPage(
      members,
      last && admitted.rows.length > page.limit
        ? { epoch: admitted.epoch + 1, after: [last.ordinalKey, last.id] }
        : null,
      (position) => encodeCursor(tokens, binding, position),
      (cursor) => decodeCursor(tokens, binding, cursor),
    );
  }

  async function listSubjectCollections(
    viewer: Actor,
    subjectId: string,
    options: { cursor?: string | null; limit?: number; view?: 'BASIC' | 'FULL' } = {},
    presentation?: PagePresentation<PublicCollectionPage>,
  ): Promise<PublicCollectionPage> {
    const deadline = presentation?.deadline ?? deadlineFor(WORK_STEP_DEADLINE_MS);
    const page = pageRequest(options, ['cursor', 'limit', 'view']);
    const resolution = await resolveSubject(anchors, viewer, subjectId, undefined, { pool, deadline });
    if (resolution === null) throw notFound();
    const route = routeOf(subjectId)!;
    const countPlan = subjectCollectionCountPlan({
      partition_no: partitionOf(route),
      subject_ids: [subjectId],
    });
    const counts = await withCollectionReadConnection(pool, deadline, (client) => countPlan.run(client));
    const count = counts[0]?.publicCollectionCount ?? 0;
    const binding: CursorBinding = {
      operation: 'library.subject.collections',
      parameters: { subjectId, limit: page.limit, view: options.view ?? 'BASIC' },
    };
    const cursor = unseal(cursorToken(page.cursor), binding);
    const after = subjectPosition(cursor);
    const partition = await withCollectionReadConnection(pool, deadline, (client) =>
      readPartition(client, partitionOf(route)),
    );
    if (!partition) throw new ProblemError('partition_unavailable');
    if (cursor && cursor.epoch !== partition.epoch) throw new ProblemError('stale_cursor');
    const pairPlan = subjectCollectionPairPlan({
      route,
      subject_id: subjectId,
      after: after ?? '00000000-0000-0000-0000-000000000000',
      limit: page.limit + 1,
    });
    const pairRows = await withCollectionReadConnection(pool, deadline, (client) =>
      executeSubjectCollectionPairs(client, pairPlan),
    );
    const pairs = pairRows.map((row) => ({ ...row, updatedAt: new Date(row.updatedAt).toISOString() }));
    const considered = pairs.slice(0, page.limit);
    const shown: PublicCollectionView[] = [];
    const observations: { row: StoredCollection; visible: boolean }[] = [];
    if (considered.length > 0) {
      await readOnly(pool, deadline, async (client) => {
        for (const pair of considered) {
          const row = await collectionDirectoryRowPlan({
            route: pair.collectionRoute,
            id: pair.collectionId,
          }).run(client);
          // Publication is eventual. A detected withdrawn positive cannot certify an exact count.
          if (!row || row.state !== 'active' || row.visibility !== 'public')
            throw new ProblemError('dependency_unavailable');
          const views = row.curatorAccountId === null ? null : await readPublicViews(client, [row.curatorAccountId]);
          const visible = row.curatorAccountId === null || views?.get(row.curatorAccountId)?.collections === true;
          observations.push({ row, visible });
          if (!visible) continue;
          shown.push({
            id: row.id,
            curatorAccountId: row.curatorAccountId,
            title: row.title,
            multiplicity: pair.multiplicity,
          });
        }
      });
    }
    const hasMore = pairs.length > page.limit;
    const last = considered.at(-1);
    const body: PublicCollectionPage = {
      collections: shown,
      count: { value: count, exact: true },
      next:
        hasMore && last
          ? encodeCursor(tokens, binding, {
              epoch: partition.epoch,
              after: [last.collectionId],
            })
          : null,
    };
    const presented = presentation ? await presentation.present(body) : body;
    const finalResolution = await resolveSubject(anchors, viewer, subjectId, undefined, { pool, deadline });
    if (finalResolution === null) throw notFound();
    if (
      finalResolution.subjectId !== resolution.subjectId ||
      finalResolution.requestedSubjectId !== resolution.requestedSubjectId
    )
      throw new ProblemError('dependency_unavailable');
    // Count and pair observations remain separate. This terminal pass certifies
    // only considered Collection/current disclosure evidence, never a new count.
    if (observations.length) {
      await readOnly(pool, deadline, async (client) => {
        for (const original of observations) {
          const row = await collectionDirectoryRowPlan({
            route: routeOf(original.row.id)!,
            id: original.row.id,
          }).run(client);
          if (!row || row.state !== 'active' || row.visibility !== 'public')
            throw new ProblemError('dependency_unavailable');
          const views = row.curatorAccountId === null ? null : await readPublicViews(client, [row.curatorAccountId]);
          const visible = row.curatorAccountId === null || views?.get(row.curatorAccountId)?.collections === true;
          if (
            row.revision !== original.row.revision ||
            row.sourceGeneration !== original.row.sourceGeneration ||
            row.membershipKind !== original.row.membershipKind ||
            row.curatorAccountId !== original.row.curatorAccountId ||
            visible !== original.visible
          )
            throw new ProblemError('dependency_unavailable');
        }
      });
    }
    const current = await withCollectionReadConnection(pool, deadline, (client) =>
      readPartition(client, partitionOf(route)),
    );
    if (!current) throw new ProblemError('partition_unavailable');
    if (
      current.epoch !== partition.epoch ||
      current.node !== partition.node ||
      current.writeState !== partition.writeState
    )
      throw new ProblemError('dependency_unavailable');
    return presented;
  }
}

function listPosition(
  cursor: { epoch: number; after: CursorKey[] } | null,
  route: number,
): { updatedAt: string; id: string } | null {
  if (cursor === null || (cursor.after.length === 1 && cursor.after[0] === 'curated')) return null;
  const [updatedAt, id] = cursor.after;
  if (
    cursor.after.length !== 2 ||
    typeof updatedAt !== 'string' ||
    typeof id !== 'string' ||
    !UPDATED_AT_EXACT.test(updatedAt) ||
    !Number.isFinite(Date.parse(updatedAt)) ||
    routeOf(id) !== route
  )
    throw invalidCursor();
  return { updatedAt, id };
}

function memberPosition(
  cursor: { epoch: number; after: CursorKey[] } | null,
  route: number,
  orderEpoch: number,
): { ordinalKey: string; memberId: string } | null {
  if (cursor === null) return null;
  const [ordinalKey, memberId] = cursor.after;
  if (
    cursor.after.length !== 2 ||
    typeof ordinalKey !== 'string' ||
    typeof memberId !== 'string' ||
    !isOrdinalKey(ordinalKey) ||
    routeOf(memberId) !== route
  )
    throw invalidCursor();
  if (!Number.isSafeInteger(orderEpoch) || orderEpoch < 0 || cursor.epoch !== orderEpoch + 1)
    throw new ProblemError('stale_cursor');
  return { ordinalKey, memberId };
}

function subjectPosition(cursor: { epoch: number; after: CursorKey[] } | null): string | null {
  if (cursor === null) return null;
  const [collectionId] = cursor.after;
  if (cursor.after.length !== 1 || typeof collectionId !== 'string' || routeOf(collectionId) === null)
    throw invalidCursor();
  return collectionId;
}

/** Batch form of the ordinary Collection read's public eligibility. Only the
 * requested full keys are examined; private rows remain available to Access grants. */
export const collectionViewerActionResource: import('../access/viewer-actions.ts').ViewerActionResource = {
  readAction: 'collection:read',
  async read(client, ids) {
    const result = await client.query<{ id: string; public: boolean }>(
      `SELECT row.* FROM unnest($1::integer[], $2::uuid[]) AS wanted(route,id)
       CROSS JOIN LATERAL (
         SELECT collection_id AS id, state = 'active' AND visibility <> 'private' AS public
         FROM library.collection WHERE route = wanted.route AND collection_id = wanted.id
         ORDER BY route, collection_id LIMIT 1
       ) row`,
      [ids.map((id) => routeOf(id)!), ids],
    );
    return Object.fromEntries(result.rows.map((row) => [row.id, row.public]));
  },
};
