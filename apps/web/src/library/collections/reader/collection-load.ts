import { parseCollectionIntroduction } from '../collection-introduction';
import { CollectionReadError } from './collection-public-reading/failure';
import type { CollectionComparisonDefinitions } from '../collection-comparison/model';
import {
  collectionPresentationOf,
  type CollectionPresentationData,
  type CollectionTypeOption,
  type CollectionListPresentations,
} from '../collection-presentation';
import { notFound, redirect } from '@tanstack/react-router';
import { isPlatformClosedError, isPlatformClosedProblem } from '../../../session/reading-policy';
import type { KernelClient } from '@rezics/client';
import type { SessionEnv } from '../../../session/client';
import type { ReadCredentialMode } from '../../../reader/lifetime/contract';
import type { FilterDocument } from '@rezics/filter';
import type { CollectionFilterProperty } from './collection-filters';
import type { CollectionFilterParams } from './collection-filter-params';
import { collectionFilterQuery } from './collection-filter-params';
import { getLocale } from '../../../paraglide/runtime.js';
import { collectionCopyId } from '../editor/collection-private-copy';
import { prepareSession, sessionSubject, viewerCredential } from '../../../session/request';
import { readCollectionFollow, readCollectionViewerActions, type CollectionViewerActions } from '../collection-records';
import {
  collectionMemberOf,
  type RawMember,
  type CollectionPageData,
  type CollectionMember,
  type CollectionViewerFacts,
  type LibraryAccount,
} from '../../reads';
import { subjectOf } from '../../subject-summary';
import { libraryFullQuery, libraryListQuery } from '../../read-query';
import { readLibraryResult, StaleCursorError } from '../../read-result';
import {
  dynamicCollectionTitle,
  type CuratedCollectionRead,
  type DynamicCollectionPage,
  type DynamicCollectionRead,
  type DynamicMembersPage,
} from './dynamic-collection';

export type CollectionReadAddress = {
  id: string;
  cursor?: string | undefined;
  editor?: boolean | undefined;
  search?: Record<string, string | string[]> | undefined;
  filter?: FilterDocument | undefined;
};

/** Nonsecret evidence of the prepared server viewer and the exact addressed read. */
type NativeCollection = NonNullable<
  Awaited<ReturnType<ReturnType<KernelClient['collections']>['get']>>['data']
>['collection'];
type LogicalBuiltinIdentity = Pick<
  Extract<NativeCollection, { builtin: unknown }>,
  'id' | 'curatorAccountId' | 'builtin'
>;
export type CollectionReadProvenance = {
  mode: ReadCredentialMode;
  viewerId: string | null;
  request: string;
  /** Only an actual native logical descriptor can supply a revision-zero identity. */
  logicalBuiltin?: LogicalBuiltinIdentity;
};

export function collectionRequestVariant(input: CollectionReadAddress, kind: 'page' | 'members' = 'page'): string {
  return JSON.stringify([
    kind,
    input.id,
    input.cursor || null,
    input.editor === true,
    Object.entries(input.search ?? {}).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
    input.filter ?? null,
  ]);
}

// Optional at the presentation boundary for existing public recordings. Private consumers require it at runtime.
type CollectionReadResult = { provenance?: CollectionReadProvenance };
export type CollectionPageResult = (EditableCollectionPage | DynamicCollectionPage) & CollectionReadResult;
export type DynamicMembersResult = Pick<
  DynamicCollectionPage,
  'members' | 'next' | 'preparing' | 'retryAfterMs' | 'unavailable' | 'cursorRestarted'
> & {
  filterStatus?: DynamicCollectionPage['filterStatus'];
  /** A current production observation replaces the shell and its definition-bound filter controls together. */
  page?: DynamicCollectionPage;
  access?: 'denied' | 'closed';
} & CollectionReadResult;

export function collectionResultMatches(
  result: CollectionReadResult & { id?: string },
  input: CollectionReadAddress,
  mode: ReadCredentialMode,
  viewerId: string | null,
  kind: 'page' | 'members' = 'page',
): boolean {
  const provenance = result.provenance;
  return (
    (mode === 'anonymous' ? viewerId === null : typeof viewerId === 'string' && viewerId.length > 0) &&
    provenance?.mode === mode &&
    provenance.viewerId === viewerId &&
    provenance.request === collectionRequestVariant(input, kind) &&
    (kind === 'members' || result.id === input.id)
  );
}
type CuratedMemberPage = {
  members: RawMember[];
  viewerFacts?: CollectionViewerFacts;
  next: string | null;
};

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function resultStatus(value: unknown): number | undefined {
  const result = record(value);
  const error = record(result.error);
  const response = record(result.response);
  const errorResponse = record(error.response);
  return typeof result.status === 'number'
    ? result.status
    : typeof error.status === 'number'
      ? error.status
      : typeof response.status === 'number'
        ? response.status
        : typeof errorResponse.status === 'number'
          ? errorResponse.status
          : undefined;
}

function isStaleCursorResult(value: unknown): boolean {
  const error = record(record(value).error);
  const problem = record(error.value);
  return resultStatus(value) === 409 && (problem.code === 'stale_cursor' || error.code === 'stale_cursor');
}

function retryAfterMs(value: unknown): number {
  const result = record(value);
  const error = record(result.error);
  const response = record(result.response);
  const errorResponse = record(error.response);
  const headers = [result.headers, response.headers, error.headers, errorResponse.headers];
  let raw: string | null = null;
  for (const candidate of headers) {
    const headerBag = record(candidate);
    const get = headerBag.get;
    if (typeof get === 'function') {
      raw = (get as (this: unknown, name: string) => string | null).call(candidate, 'retry-after');
      if (raw !== null) break;
    }
  }
  if (raw === null) return 1000;
  const seconds = Number(raw);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(raw) - Date.now();
  return Math.max(1000, Math.min(30_000, Number.isFinite(delay) ? delay : 1000));
}

function generatedClientDTO<Value>(value: unknown): Value {
  // Status handling above admits the successful member page from the native response union.
  return value as Value;
}

/** Capture the addressed Source/filter once; status retries only supply the same opaque cursor.
 * Each request still goes through the generated client and its current credential/disclosure transport.
 */
function collectionMembersReader(
  client: KernelClient,
  id: string,
  headers: { headers: { authorization: string } } | Record<string, never>,
  filter?: FilterDocument,
) {
  const filterQuery = collectionFilterQuery(filter);
  return async (cursor?: string): Promise<unknown> => {
    try {
      return await client.collections({ collectionId: id }).members.get({
        query: { ...libraryListQuery(cursor), ...filterQuery } as never,
        ...headers,
        fetch: { cache: 'no-store', redirect: 'manual' },
      });
    } catch (error) {
      if (![202, 400, 409, 422, 503].includes(resultStatus(error) ?? 0)) throw error;
      return error;
    }
  };
}

export async function loadDynamicMembers(
  client: KernelClient,
  id: string,
  cursor?: string,
  headers: { headers: { authorization: string } } | Record<string, never> = {},
  filter?: FilterDocument,
): Promise<DynamicMembersResult> {
  const read = collectionMembersReader(client, id, headers, filter);
  const first = await read(cursor);
  const restarted = isStaleCursorResult(first);
  const result = restarted ? await read() : first;
  const status = resultStatus(result);
  if (filter && (status === 400 || status === 422)) {
    return {
      cursorRestarted: restarted,
      members: [],
      next: null,
      preparing: false,
      retryAfterMs: 1000,
      unavailable: false,
      filterStatus: 'unsupported',
    };
  }
  const finalStatus = resultStatus(result);
  if (finalStatus === 202)
    return {
      cursorRestarted: restarted,
      members: [],
      next: null,
      preparing: true,
      retryAfterMs: retryAfterMs(result),
      unavailable: false,
      filterStatus: filter ? 'preparing' : undefined,
    };
  if (finalStatus === 503)
    return {
      cursorRestarted: restarted,
      members: [],
      next: null,
      preparing: false,
      retryAfterMs: 1000,
      unavailable: true,
      filterStatus: undefined,
    };
  const page = generatedClientDTO<DynamicMembersPage>(
    readLibraryResult(result as Parameters<typeof readLibraryResult>[0]),
  );
  return {
    cursorRestarted: restarted,
    members: page.members.map((member) => ({
      subject: subjectOf(member.subject as Parameters<typeof subjectOf>[0]),
      ...(member.subject && member.facts !== undefined ? { facts: member.facts } : {}),
    })),
    next: page.next,
    preparing: false,
    retryAfterMs: 1000,
    unavailable: false,
    // Results are merged into the retained page; omission would retain an old preparing marker.
    filterStatus: undefined,
  };
}

export type EditableCollectionPage = Omit<CollectionPageData, 'memberCount'> &
  CollectionPresentationData & {
    provenance?: CollectionReadProvenance;
    currentStep?: CollectionMember;
    coverMediaId?: string | null;
    presentationTypes?: CollectionTypeOption[] | null;
    presentationLabel?: string;
    statusChoices?: import('../../profiles').LibraryStateChoice[];
    listPresentations?: CollectionListPresentations;
    comparisonDefinitions?: CollectionComparisonDefinitions;
    viewerActions?: CollectionViewerActions;
    readNext?: true;
    memberState?: 'ready' | 'preparing' | 'unavailable' | 'failed';
    retryAfterMs?: number;
    filteredMembers?: (DynamicCollectionPage['members'][number] & { viewerRowKey?: string })[];
    /** An authorized known total; null when the current viewer's read cannot disclose one. */
    memberCount: number | null;
    /** The requested page, retained for its indexing policy. */
    cursor?: string;
    /** The revision the page was read at; a revisioned write sends it back. */
    revision: number;
    /** The first member page, where a member can move to the top. */
    firstPage: boolean;
    /** The viewer's follow state, or null when the viewer cannot follow this collection. */
    following: boolean | null;
    filterActive?: boolean;
    filter?: FilterDocument;
    filterIgnored?: string[];
    filterType?: string;
    filterStatus?: 'unsupported' | 'preparing' | 'failed' | undefined;
    filterProperties?: CollectionFilterProperty[];
    filterParams?: CollectionFilterParams;
    filterReleaseKey?: string;
    /** Whether the visible first member page can be exported as a complete public ItemList. */
    publicExport: boolean;
    /** The current unfiltered occurrence window was read through public disclosure. */
    publicMemberWindow?: true;
    typeRatios?: Record<string, string>;
    /** Public visibility can be shown without granting owner controls. */
    disclosedVisibility?: 'public' | 'unlisted';
    /** The native owner read includes attribution only while the source is currently disclosed. */
    copiedFrom?: { id: string; title: string; canReview?: boolean };
  };

export type CollectionPolicyPage = Partial<
  Pick<
    EditableCollectionPage,
    | 'memberState'
    | 'visibility'
    | 'disclosedVisibility'
    | 'cursor'
    | 'filterActive'
    | 'filter'
    | 'filterStatus'
    | 'filterIgnored'
    | 'publicExport'
    | 'firstPage'
    | 'next'
  >
> & { preparing?: boolean; members?: CollectionPageResult['members'] };

/** The native disclosure result, request variant and readiness jointly select HTTP/head policy. */
export function collectionRenderPolicy(page: CollectionPolicyPage, laterPage = false) {
  const indexable =
    !('preparing' in page) &&
    page.memberState === 'ready' &&
    page.visibility === null &&
    page.disclosedVisibility === 'public' &&
    !laterPage &&
    page.cursor === undefined &&
    !page.filterActive &&
    page.filter === undefined &&
    !page.filterStatus &&
    !page.filterIgnored?.length;
  return {
    cache:
      indexable && !page.members?.some((member) => 'resource' in member && member.resource)
        ? ('public' as const)
        : ('private' as const),
    indexable,
    completeItemList: indexable && page.publicExport === true && page.firstPage === true && page.next === null,
  };
}

function accountOf(account: { handle: string | null; displayName: string | null } | null | undefined) {
  return account
    ? ({
        handle: account.handle,
        displayName: account.displayName,
      } satisfies LibraryAccount)
    : null;
}

/**
 * Reads one collection and one members page, with the viewer's credential when there is one so a curator sees their
 * private collection. Public membership always uses the anonymous population outside the explicit editor read.
 * A stale cursor restarts once. Signed-in reads also load native resource actions and, for non-curators, follow state.
 */
export async function loadEditableCollectionPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: {
    id: string;
    editor?: boolean;
    cursor?: string;
    search?: Record<string, string | string[]>;
    filter?: FilterDocument;
    filterIgnored?: string[];
    filterType?: string;
    filterProperties?: CollectionFilterProperty[];
    filterParams?: CollectionFilterParams;
    filterReleaseKey?: string;
    filterStatus?: EditableCollectionPage['filterStatus'];
  },
  credentialMode: ReadCredentialMode = 'session',
): Promise<CollectionPageResult> {
  // A pending read must retain the original address even if its caller edits the input while awaiting I/O.
  input = structuredClone(input);
  let authorization: string | null = null;
  if (credentialMode === 'session') {
    const signedOut = await prepareSession(request, sessionEnv);
    authorization = signedOut ? null : viewerCredential(request);
  }
  const viewer = authorization ? sessionSubject(request) : undefined;
  // Explicit Authorization is transport, not evidence of a prepared browser subject.
  if (credentialMode === 'session' && (!authorization || !viewer)) throw notFound();
  const provenance: CollectionReadProvenance = {
    mode: credentialMode,
    viewerId: viewer ?? null,
    request: collectionRequestVariant(input),
  };
  const headers = authorization ? { headers: { authorization } } : {};
  let collectionResult: Awaited<ReturnType<ReturnType<typeof client.collections>['get']>>;
  try {
    collectionResult = await client.collections({ collectionId: input.id }).get({
      query: { ...libraryFullQuery(), ...(input.editor ? { ownerManagement: true } : {}) },
      ...headers,
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
  } catch (error) {
    if (error instanceof TypeError)
      throw new CollectionReadError({ status: 503, code: 'dependency_unavailable', retryAfter: '1' });
    throw error;
  }
  const ownerStatus = resultStatus(collectionResult);
  if (ownerStatus === 202 || (ownerStatus !== undefined && ownerStatus >= 500)) {
    const problem = record(record(collectionResult.error).value ?? collectionResult.data);
    const retryAfter = new Headers(collectionResult.headers).get('retry-after');
    throw new CollectionReadError({
      status: ownerStatus,
      code:
        typeof problem.code === 'string'
          ? problem.code
          : ownerStatus === 202
            ? 'presentation_not_ready'
            : 'dependency_unavailable',
      ...(retryAfter ? { retryAfter } : {}),
    });
  }
  if (
    [401, 403].includes(resultStatus(collectionResult) ?? 0) &&
    !isPlatformClosedProblem(resultStatus(collectionResult), record(record(collectionResult).error).value)
  )
    throw notFound();
  const collectionEnvelope = readLibraryResult(collectionResult);
  const nativeCollection = collectionEnvelope.collection;
  if (nativeCollection.id !== input.id) throw notFound();
  if (nativeCollection.membershipKind === 'curated' && 'builtinKind' in nativeCollection) {
    if (!viewer || nativeCollection.curatorAccountId !== viewer || nativeCollection.builtinKind !== 'favorites')
      throw notFound();
    throw redirect({ href: `/${getLocale()}/favorites`, replace: true });
  }
  const collection: CuratedCollectionRead | DynamicCollectionRead = nativeCollection;
  if ('builtin' in nativeCollection && nativeCollection.revision === 0) {
    provenance.logicalBuiltin = {
      id: nativeCollection.id,
      curatorAccountId: nativeCollection.curatorAccountId,
      builtin: structuredClone(nativeCollection.builtin),
    };
  }
  // Unfiltered public browsing uses the anonymous member/facet population.
  const publicMembership = 'visibility' in collection && collection.visibility !== 'private';
  const editor =
    input.editor === true &&
    credentialMode === 'session' &&
    viewer !== undefined &&
    'curatorAccountId' in collection &&
    viewer === collection.curatorAccountId;
  if (input.editor && !editor) throw notFound();
  const ownerFilter = Boolean(
    input.filter && viewer && 'curatorAccountId' in collection && viewer === collection.curatorAccountId,
  );
  const anonymousPublicMembers = publicMembership && !editor && !ownerFilter;
  const memberHeaders = anonymousPublicMembers ? {} : headers;
  const filterState: { status: EditableCollectionPage['filterStatus'] } = {
    status: input.filterStatus === 'preparing' ? undefined : input.filterStatus,
  };
  const readAddress = collectionMembersReader(client, input.id, memberHeaders, input.filter);
  const readMembers = async (cursor?: string) => {
    if (input.filterIgnored?.length || filterState.status === 'failed')
      return { status: 200, data: { members: [], next: null } };
    let result: unknown;
    try {
      result = await readAddress(cursor);
    } catch (error) {
      if (isPlatformClosedError(error)) throw error;
      const status = resultStatus(error);
      // Keep the authorized Collection shell when only its Members read failed.
      // Credentials and concealment errors still propagate through the route boundary.
      if (status === 401 || status === 403) throw notFound();
      if (status === undefined || status >= 500) return { status: status ?? 500 };
      throw error;
    }
    const status = resultStatus(result);
    if ((status === 401 || status === 403) && !isPlatformClosedProblem(status, record(record(result).error).value))
      throw notFound();
    if (input.filter && (status === 400 || status === 422)) {
      filterState.status = 'unsupported';
      return { status: 200, data: { members: [], next: null } };
    }
    if (input.filter && status === 202) filterState.status = 'preparing';
    return result;
  };
  const [first, viewerActions] = await Promise.all([
    readMembers(input.cursor).then(
      (page) => (isStaleCursorResult(page) ? { stale: true as const } : { stale: false as const, page }),
      (error: unknown) => {
        if (error instanceof StaleCursorError || isStaleCursorResult(error)) return { stale: true as const };
        if (resultStatus(error) === 202 || resultStatus(error) === 503) return { stale: false as const, page: error };
        throw error;
      },
    ),
    authorization ? readCollectionViewerActions(client, input.id, authorization) : undefined,
  ]);
  const membersResult = first.stale ? await readMembers() : first.page;
  let privateViewerFacts: CollectionViewerFacts | undefined;
  if (
    credentialMode === 'session' &&
    authorization &&
    anonymousPublicMembers &&
    collection.membershipKind !== 'dynamic' &&
    resultStatus(membersResult) === 200
  ) {
    try {
      const privatePage = await collectionMembersReader(
        client,
        input.id,
        headers,
        input.filter,
      )(first.stale ? undefined : input.cursor);
      if (resultStatus(privatePage) === 200) {
        const payload = record(record(privatePage).data);
        privateViewerFacts = payload.viewerFacts as CollectionViewerFacts | undefined;
      }
    } catch {
      // Personal facts are optional enrichment. The admitted public member page remains readable on failure.
    }
  }
  const filterStatus = filterState.status;
  const cursorRestarted = first.stale;
  if (collection.membershipKind === 'dynamic') {
    const following =
      authorization && viewer !== collection.curatorAccountId && publicMembership
        ? await readCollectionFollow(client, collection.id, authorization)
        : null;
    const filterFields = {
      provenance,
      ...(anonymousPublicMembers && !provenance.logicalBuiltin ? { publicMemberWindow: true as const } : {}),
      ...(viewer &&
      viewer === collection.curatorAccountId &&
      'builtin' in nativeCollection &&
      nativeCollection.builtin.kind === 'state'
        ? { recordState: { profileId: nativeCollection.builtin.profileId, state: nativeCollection.builtin.stateId } }
        : {}),
      ...(input.cursor ? { cursor: input.cursor } : {}),
      ...collectionPresentationOf(collectionEnvelope.collection),
      ...(collection.revision === undefined ? {} : { revision: collection.revision }),
      ...(typeof collection.curatorAccountId === 'string' ? { curatorAccountId: collection.curatorAccountId } : {}),
      ...(viewer !== undefined && viewer === collection.curatorAccountId && 'visibility' in collection
        ? { visibility: collection.visibility }
        : {}),
      ...(authorization && viewerActions ? { viewerActions } : {}),
      ...(input.filter ? { filter: input.filter } : {}),
      ...(input.filterIgnored ? { filterIgnored: input.filterIgnored } : {}),
      ...(input.filterType ? { filterType: input.filterType } : {}),
      ...(filterStatus ? { filterStatus } : {}),
      ...(input.filterProperties ? { filterProperties: input.filterProperties } : {}),
      ...(input.filterParams ? { filterParams: input.filterParams } : {}),
      ...(input.filterReleaseKey ? { filterReleaseKey: input.filterReleaseKey } : {}),
      following,
      ...(cursorRestarted ? { cursorRestarted: true as const } : {}),
    };
    const status = resultStatus(membersResult);
    if (status === 202) {
      return {
        id: collection.id,
        title: dynamicCollectionTitle(collection, getLocale()),
        builtinKind: collection.builtinKind,
        description: collection.description ?? null,
        curator: accountOf(collection.curator),
        members: [],
        next: null,
        preparing: true,
        retryAfterMs: retryAfterMs(membersResult),
        unavailable: false,
        ...filterFields,
      };
    }
    if (status !== undefined && status >= 500) {
      return {
        id: collection.id,
        title: dynamicCollectionTitle(collection, getLocale()),
        builtinKind: collection.builtinKind,
        description: collection.description ?? null,
        curator: accountOf(collection.curator),
        members: [],
        next: null,
        preparing: false,
        retryAfterMs: 1000,
        unavailable: true,
        ...(input.cursor ? { cursor: input.cursor } : {}),
        ...filterFields,
      };
    }
    const page = generatedClientDTO<DynamicMembersPage>(
      readLibraryResult(membersResult as Parameters<typeof readLibraryResult>[0]),
    );
    const dynamicMembers = {
      members: page.members.map((member, index) => ({
        ...(member.subject && member.subjectId ? { subjectId: member.subjectId } : {}),
        viewerRowKey: String(index),
        subject: subjectOf(member.subject as Parameters<typeof subjectOf>[0]),
        ...(member.subject && member.facts !== undefined ? { facts: member.facts } : {}),
      })),
      next: page.next,
      preparing: false,
      retryAfterMs: 1000,
      unavailable: false,
      ...(page.viewerFacts ? { viewerFacts: page.viewerFacts } : {}),
    };
    return {
      id: collection.id,
      title: dynamicCollectionTitle(collection, getLocale()),
      builtinKind: collection.builtinKind,
      description: collection.description ?? null,
      curator: accountOf(collection.curator),
      ...dynamicMembers,
      ...filterFields,
    };
  }
  const curatedCollection = collection;
  const introduction = parseCollectionIntroduction(curatedCollection.introduction);
  const memberStatus = resultStatus(membersResult);
  const memberState =
    memberStatus === 202
      ? 'preparing'
      : memberStatus === 503
        ? 'unavailable'
        : memberStatus !== undefined && memberStatus >= 500
          ? 'failed'
          : 'ready';
  const members =
    memberState === 'ready'
      ? generatedClientDTO<CuratedMemberPage>(
          readLibraryResult(membersResult as Parameters<typeof readLibraryResult>[0]),
        )
      : { members: [], next: null };
  const canonical = input.filter
    ? generatedClientDTO<DynamicMembersPage>(
        memberState === 'ready'
          ? readLibraryResult(membersResult as Parameters<typeof readLibraryResult>[0])
          : { members: [], next: null },
      )
    : null;
  const owner = viewer !== undefined && viewer === curatedCollection.curatorAccountId;
  const copiedFrom = owner && 'copiedFrom' in curatedCollection ? record(curatedCollection.copiedFrom) : {};
  const following =
    authorization && !owner && curatedCollection.visibility !== 'private'
      ? await readCollectionFollow(client, input.id, authorization)
      : null;
  const visibleMembers = canonical
    ? []
    : members.members
        .map(collectionMemberOf)
        .filter((member) => (owner && (!publicMembership || editor)) || member.subject || member.resource);
  const memberCount =
    memberState !== 'ready' || filterStatus || input.filter
      ? null
      : owner && !anonymousPublicMembers
        ? typeof curatedCollection.memberCount === 'number' &&
          Number.isSafeInteger(curatedCollection.memberCount) &&
          curatedCollection.memberCount >= 0
          ? curatedCollection.memberCount
          : null
        : !input.filter &&
            !filterStatus &&
            !input.filterIgnored?.length &&
            (first.stale || input.cursor === undefined) &&
            members.next === null
          ? visibleMembers.length
          : null;
  const viewerFacts = members.viewerFacts ?? privateViewerFacts;
  const reading = owner && curatedCollection.visibility === 'private' ? curatedCollection.reading : undefined;
  const memberId = reading?.currentMemberId;
  let currentStep: CollectionMember | undefined;
  // An off-page bookmark costs one owner point read, regardless of the length of the guide.
  if (authorization && memberId && memberState === 'ready' && !visibleMembers.some((row) => row.id === memberId)) {
    try {
      const point = await client
        .collections({ collectionId: input.id })
        .members({ memberId })
        .get({
          query: { ownerManagement: true },
          ...headers,
          fetch: { cache: 'no-store', redirect: 'manual' },
        });
      if (
        point.status === 200 &&
        !point.error &&
        point.data?.collection?.id === input.id &&
        point.data.collection.revision === curatedCollection.revision &&
        point.data.member.id === memberId
      )
        currentStep = collectionMemberOf(point.data.member);
    } catch (error) {
      if (isPlatformClosedError(error)) throw error;
      // Keep the rest of the guide usable without guessing a replacement position.
    }
  }
  return {
    provenance,
    ...collectionPresentationOf(collectionEnvelope.collection),
    ...(owner &&
    'coverMediaId' in collectionEnvelope.collection &&
    collectionEnvelope.collection.coverMediaId !== undefined
      ? { coverMediaId: collectionEnvelope.collection.coverMediaId }
      : {}),
    id: curatedCollection.id,
    title: curatedCollection.title,
    description: curatedCollection.description,
    ...(introduction ? { introduction } : {}),
    memberCount,
    updatedAt: curatedCollection.updatedAt,
    curator: accountOf(curatedCollection.curator),
    visibility: owner ? curatedCollection.visibility : null,
    ...(owner && 'readNext' in nativeCollection && nativeCollection.readNext === true
      ? { readNext: true as const }
      : {}),
    ...(reading ? { reading } : {}),
    ...(currentStep ? { currentStep } : {}),
    ...(typeof copiedFrom.id === 'string' &&
    collectionCopyId.test(copiedFrom.id) &&
    typeof copiedFrom.title === 'string'
      ? {
          copiedFrom: {
            id: copiedFrom.id,
            title: copiedFrom.title,
            canReview: copiedFrom.canReview === true && curatedCollection.visibility === 'private',
          },
        }
      : {}),
    ...(!owner && curatedCollection.visibility !== 'private'
      ? { disclosedVisibility: curatedCollection.visibility }
      : {}),
    members: visibleMembers,
    ...(canonical
      ? {
          // Preserve the native row keys for viewer facts when a visitor cannot see every subject.
          filteredMembers: canonical.members
            .map((member, index) => ({
              subject: subjectOf(member.subject as Parameters<typeof subjectOf>[0]),
              ...(member.subject && member.subjectId ? { subjectId: member.subjectId } : {}),
              viewerRowKey: String(index),
              ...(member.subject && member.facts !== undefined ? { facts: member.facts } : {}),
            }))
            .filter((member) => owner || member.subject !== null),
        }
      : {}),
    ...(viewerFacts ? { viewerFacts } : {}),
    next: canonical?.next ?? members.next,
    revision: collection.revision,
    firstPage: first.stale || input.cursor === undefined,
    following,
    ...(viewerActions ? { viewerActions } : {}),
    memberState,
    ...(memberState === 'preparing' ? { retryAfterMs: retryAfterMs(membersResult) } : {}),
    ...(input.filter ? { filter: input.filter } : {}),
    ...(input.filterIgnored ? { filterIgnored: input.filterIgnored } : {}),
    ...(input.filterType ? { filterType: input.filterType } : {}),
    ...(filterStatus ? { filterStatus } : {}),
    ...(input.filterProperties ? { filterProperties: input.filterProperties } : {}),
    ...(input.filterParams ? { filterParams: input.filterParams } : {}),
    ...(input.filterReleaseKey ? { filterReleaseKey: input.filterReleaseKey } : {}),
    ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
    ...(anonymousPublicMembers &&
    memberState === 'ready' &&
    !input.filter &&
    !filterStatus &&
    !input.filterIgnored?.length &&
    !Object.keys(input.search ?? {}).length
      ? { publicMemberWindow: true as const }
      : {}),
    publicExport:
      memberState === 'ready' &&
      credentialMode === 'anonymous' &&
      curatedCollection.visibility === 'public' &&
      input.cursor === undefined &&
      !input.filter &&
      !filterStatus &&
      !input.filterIgnored?.length &&
      members.next === null,
  };
}
