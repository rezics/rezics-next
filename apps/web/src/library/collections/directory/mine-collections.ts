import type { ResourceSummary } from '@rezics/operations/resource';
import { admitMineCollectionsAddress, type MineCollectionsAddressError } from './mine-collections-address';
import { collectionPresentationOf, type CollectionPresentationData } from '../collection-presentation';
import type { KernelClient } from '@rezics/client';
import type { SessionEnv } from '../../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../../session/request';
import { LIBRARY_PAGE_LIMIT, libraryListQuery } from '../../read-query';
import { subjectOf, type LibrarySubject } from '../../subject-summary';
import { readLibraryResult, StaleCursorError } from '../../read-result';
import type { LibraryAccount, CollectionVisibility } from '../../reads';
import { isPlatformClosedError } from '../../../session/reading-policy';
import { COLLECTION_PREVIEW_PAGE_LIMIT, type CollectionPreview } from './collection-preview';

type CollectionRead = NonNullable<Awaited<ReturnType<KernelClient['collections']['get']>>['data']>;
type RawCollection = CollectionRead['collections'][number];
type SavedQueryCapability = 'available' | 'unavailable';
type CollectionReadWithSavedQueryCapability = CollectionRead & { savedQueryCapability?: unknown };

/** Page presentation boundary; absent native preview data is never a ready empty preview. */
export type MineCollectionPreview =
  | { state: 'unavailable' }
  | { state: 'preparing' }
  | { state: 'loaded'; members: readonly (LibrarySubject | ResourceSummary)[]; emptyConfirmed?: true };

export type MineCollection = CollectionPresentationData & {
  id: string;
  curatorAccountId?: string | null;
  title: string | null;
  description?: string;
  membershipKind?: 'curated' | 'dynamic';
  builtinKind?: string;
  builtinLabels?: Record<string, string>;
  visibility?: CollectionVisibility;
  memberCount?: number;
  updatedAt?: string;
  curator: LibraryAccount | null;
  preview?: MineCollectionPreview;
};

export type MineCollectionsPage = {
  signedIn: boolean;
  collections: MineCollection[];
  navigationCollections?: MineCollection[];
  savedQueryCapability?: 'unknown' | 'available' | 'denied' | 'unavailable';
  next: string | null;
  state?: 'loaded' | 'preparing' | 'denied' | 'unavailable' | 'error';
  cursorReset?: true;
  invalidAddress?: MineCollectionsAddressError;
};

export class MineCollectionsReadError extends Error {
  constructor(readonly state: 'preparing' | 'denied' | 'unavailable' | 'error') {
    super(state);
  }
}

async function readPage(
  client: KernelClient,
  accountId: string,
  authorization: string,
  cursor?: string,
  previews = false,
  title?: string,
  remaining?: number,
): Promise<CollectionRead> {
  const query = {
    ...libraryListQuery(cursor, remaining ?? (previews ? COLLECTION_PREVIEW_PAGE_LIMIT : LIBRARY_PAGE_LIMIT)),
    curatorAccountId: accountId,
    ownerManagement: true,
    ...(title ? { title } : {}),
    ...(previews ? { preview: 3 as const } : {}),
  };
  let result: Awaited<ReturnType<KernelClient['collections']['get']>>;
  try {
    result = await client.collections.get({
      query,
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(2_000) },
    });
  } catch (error) {
    if (isPlatformClosedError(error)) throw error;
    throw new MineCollectionsReadError('unavailable');
  }
  const status = result.status ?? result.error?.status;
  // A native 202 contains preparation metadata, never a successful empty Collection page.
  if (status === 202) throw new MineCollectionsReadError('preparing');
  try {
    return readLibraryResult(result);
  } catch (error) {
    if (error instanceof StaleCursorError || isPlatformClosedError(error)) throw error;
    throw new MineCollectionsReadError(
      status === 403 ? 'denied' : status >= 500 && status !== 503 ? 'error' : 'unavailable',
    );
  }
}

/** A directory read may omit previews. Only an explicit ready result confirms an empty preview. */
function previewOf(collection: Partial<CollectionPreview>): MineCollectionPreview {
  if (collection.previewStatus === 'pending') return { state: 'preparing' };
  if (collection.previewStatus !== 'ready' || !collection.previewMembers) return { state: 'unavailable' };
  return {
    state: 'loaded',
    ...(collection.previewMembers.length === 0 ? { emptyConfirmed: true } : {}),
    members: collection.previewMembers.flatMap<LibrarySubject | ResourceSummary>(({ subject, resource }) => {
      const entry = subjectOf(subject) ?? resource;
      return entry ? [entry] : [];
    }),
  };
}

function present(collection: RawCollection): MineCollection {
  const membershipKind: unknown = 'membershipKind' in collection ? collection.membershipKind : undefined;
  const builtinKind = 'builtinKind' in collection ? collection.builtinKind : undefined;
  const labels = 'builtinLabels' in collection ? collection.builtinLabels : undefined;
  const builtinLabels =
    labels && typeof labels === 'object'
      ? Object.fromEntries(
          Object.entries(labels).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
        )
      : undefined;
  return {
    ...collectionPresentationOf(collection),
    id: collection.id,
    curatorAccountId: collection.curatorAccountId,
    title: collection.title ?? null,
    ...(collection.description ? { description: collection.description } : {}),
    ...(membershipKind === 'curated' || membershipKind === 'dynamic' ? { membershipKind } : {}),
    ...(typeof builtinKind === 'string' ? { builtinKind } : {}),
    ...(builtinLabels ? { builtinLabels } : {}),
    visibility: collection.visibility,
    ...('memberCount' in collection && typeof collection.memberCount === 'number'
      ? { memberCount: collection.memberCount }
      : {}),
    ...('updatedAt' in collection ? { updatedAt: collection.updatedAt } : {}),
    preview: previewOf(collection),
    curator: collection.curator
      ? { handle: collection.curator.handle, displayName: collection.curator.displayName }
      : null,
  };
}

// Owner discovery guarantees Everything before Liked and all profile state descriptors.
export async function loadOwnerEverything(client: KernelClient, accountId: string, authorization: string) {
  const page = await readPage(client, accountId, authorization, undefined, false, undefined, 1);
  const row = page.collections[0];
  if (
    !row ||
    row.membershipKind !== 'dynamic' ||
    !('builtinKind' in row) ||
    row.builtinKind !== 'everything' ||
    row.curatorAccountId !== accountId
  )
    throw new MineCollectionsReadError('unavailable');
  return row.id;
}

/** Reads the first page for an already authenticated owner without resolving the session a second time. */
export async function loadMineCollectionsForOwner(
  client: KernelClient,
  accountId: string,
  authorization: string,
  input: { layout?: 'rows' | 'previews' } = {},
): Promise<MineCollectionsPage> {
  const page = await readPage(client, accountId, authorization, undefined, input.layout === 'previews');
  const collections = page.collections.map(present);
  return {
    signedIn: true,
    collections,
    savedQueryCapability: savedQueryCapability(page) ?? 'unavailable',
    next: page.next,
  };
}

/** Native capability evidence is independent of whether this bounded page contains a dynamic Collection. */
function savedQueryCapability(page: CollectionRead): SavedQueryCapability | undefined {
  const data = page as CollectionReadWithSavedQueryCapability;
  if (!Object.hasOwn(data, 'savedQueryCapability')) return undefined;
  if (data.savedQueryCapability === 'available' || data.savedQueryCapability === 'unavailable')
    return data.savedQueryCapability;
  throw new TypeError('Invalid native saved-query capability evidence');
}

/** Reads one signed-in person's collection page, including private and unlisted records. */
export async function loadMineCollectionsPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: {
    remaining?: number;
    title?: string;
    cursor?: string;
    layout?: 'rows' | 'previews';
    addressError?: MineCollectionsAddressError;
  },
): Promise<MineCollectionsPage> {
  if (await prepareSession(request, sessionEnv)) return { signedIn: false, collections: [], next: null };
  const authorization = viewerCredential(request);
  const accountId = sessionSubject(request);
  if (!authorization || !accountId) return { signedIn: false, collections: [], next: null };

  const address = admitMineCollectionsAddress(input);
  if (address.addressError)
    return {
      signedIn: true,
      state: 'unavailable',
      invalidAddress: address.addressError,
      collections: [],
      next: null,
    };

  let cursorReset = false;
  try {
    let page: CollectionRead;
    let navigationPage: CollectionRead | undefined;
    try {
      page = await readPage(
        client,
        accountId,
        authorization,
        address.cursor,
        address.layout === 'previews',
        address.title,
        input.remaining,
      );
    } catch (error) {
      if (!(error instanceof StaleCursorError) || !address.cursor) throw error;
      cursorReset = true;
      page = await readPage(client, accountId, authorization, undefined, input.layout === 'previews', address.title);
      navigationPage = page;
    }
    // Preview navigation shares the returned page's budget, including on later cursor pages.
    if (!address.cursor || address.title || address.layout === 'previews') navigationPage = page;
    if (!navigationPage) navigationPage = await readPage(client, accountId, authorization);
    const collections = page.collections.map(present);
    const navigationCollections = navigationPage.collections.map(present);
    const capability = savedQueryCapability(page) ?? savedQueryCapability(navigationPage);
    return {
      signedIn: true,
      state: 'loaded',
      collections,
      navigationCollections,
      savedQueryCapability: capability ?? 'unavailable',
      next: page.next,
      ...(cursorReset ? { cursorReset: true } : {}),
    };
  } catch (error) {
    if (error instanceof MineCollectionsReadError || (cursorReset && error instanceof StaleCursorError))
      return {
        signedIn: true,
        state: error instanceof MineCollectionsReadError ? error.state : 'unavailable',
        collections: [],
        next: null,
        ...(cursorReset ? { cursorReset: true } : {}),
      };
    throw error;
  }
}
