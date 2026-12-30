import { parseCollectionIntroduction, type CollectionIntroduction } from './collections/collection-introduction';
import {
  isCatalogueTarget,
  sameResource,
  type CollectionMembership,
  type CollectionReading,
  type ResourceSummary,
} from '@rezics/operations/resource';
import type { KernelClient } from '@rezics/client';
import { notFound } from '@tanstack/react-router';
import { libraryFullQuery, libraryListQuery } from './read-query';
import { readLibraryResult, StaleCursorError } from './read-result';
import type { SessionEnv } from '../session/client';
import { readSessionIdentity, type SessionIdentity } from '../session/state';
import type { CollectionVisibility } from './settings-contract';
import { subjectOf, type LibrarySubject, type RawSubject } from './subject-summary';

export type { CollectionVisibility };

export type LibraryAccount = { handle: string | null; displayName: string | null };

type NativeMembers = NonNullable<
  Awaited<ReturnType<ReturnType<KernelClient['collections']>['members']['get']>>['data']
>;
type NativeMemberPage = Extract<NativeMembers, { members: unknown[] }>;
/** Preserve the installed producer declaration; browser admission supplies its own unavailable outcome. */
export type CollectionViewerFacts = NonNullable<NativeMemberPage['viewerFacts']>;

export type CollectionMember = {
  destination?: NonNullable<CollectionMembership['destination']>;
  readingChoice?: NonNullable<CollectionMembership['readingChoice']>;
  facts?: Extract<Extract<NativeMembers, { members: unknown[] }>['members'][number], { id: string }>['facts'];
  id: string;
  /** A live non-catalogue resource. Subject rows use their full native projection. */
  resource?: ResourceSummary;
  /** Original admitted subject identity used by the native private row projection. */
  subjectId?: string;
  note: string | null;
  addedAt: string;
  subject: LibrarySubject | null;
};

export type CollectionPageData = {
  reading?: CollectionReading;
  id: string;
  title: string;
  description: string | null;
  introduction?: CollectionIntroduction;
  memberCount: number | null;
  updatedAt: string;
  curator: LibraryAccount | null;
  visibility: CollectionVisibility | null;
  members: CollectionMember[];
  /** Caller-private native facts, kept separate from curator-owned occurrence details. */
  viewerFacts?: CollectionViewerFacts;
  next: string | null;
};

type RawAccount = { id?: string; handle: string | null; displayName: string | null };
type RawCollection = {
  id: string;
  curatorAccountId: string | null;
  introduction?: unknown;
  title: string;
  description: string | null;
  visibility: CollectionVisibility;
  memberCount: number | null;
  updatedAt: string;
  curator?: RawAccount | null;
};
export type RawMember = CollectionMembership & {
  facts?: CollectionMember['facts'];
  subject?: RawSubject | null;
};

/** Keep the occurrence even when the owner's source has been withheld. */
export function collectionMemberOf(member: RawMember): CollectionMember {
  const { id, addedAt, note, target, resource, subjectId } = member;
  // A stored target can resolve to a canonical Subject after a merge. Keep both identities.
  const subject = isCatalogueTarget(target) && target.id === subjectId ? subjectOf(member.subject) : null;
  return {
    id,
    addedAt,
    note,
    subject,
    ...(subject && subjectId ? { subjectId } : {}),
    ...(subject && member.destination ? { destination: member.destination } : {}),
    ...(subject && member.readingChoice ? { readingChoice: member.readingChoice } : {}),
    ...(subject && member.facts !== undefined ? { facts: member.facts } : {}),
    ...(resource &&
    !isCatalogueTarget(resource) &&
    sameResource(target, resource) &&
    (resource.family !== 'post' || resource.threadId)
      ? { resource }
      : {}),
  };
}

type RawMemberPage = { members: RawMember[]; next: string | null; viewerFacts?: CollectionViewerFacts };

function accountOf(account: RawAccount | null | undefined): LibraryAccount | null {
  if (!account) return null;
  return { handle: account.handle, displayName: account.displayName };
}

async function readCollection(client: KernelClient, id: string): Promise<RawCollection> {
  const result = await client.collections({ collectionId: id }).get({ query: libraryFullQuery() });
  const { collection } = readLibraryResult(result);
  // Dynamic membership uses collection-load's dedicated reader and has no curated count or timestamp.
  if ('builtinKind' in collection) throw notFound();
  if (!('memberCount' in collection)) throw new Error('Dynamic collection requires dynamic membership reads');
  return collection;
}

async function readMembers(client: KernelClient, id: string, cursor?: string): Promise<RawMemberPage> {
  const result = await client.collections({ collectionId: id }).members.get({ query: libraryListQuery(cursor) });
  const page = readLibraryResult(result);
  if (!('members' in page)) throw new Error('Collection members are preparing');
  const members = page.members.map((member) => {
    if (!('id' in member)) throw new Error('Dynamic collection requires dynamic membership reads');
    return member;
  });
  return { ...page, members };
}

function present(identity: SessionIdentity, collection: RawCollection, members: RawMemberPage): CollectionPageData {
  const introduction = parseCollectionIntroduction(collection.introduction);
  const owner = identity.state === 'signed-in' && identity.subject === collection.curatorAccountId;
  return {
    id: collection.id,
    title: collection.title,
    description: collection.description,
    ...(introduction ? { introduction } : {}),
    memberCount: collection.memberCount,
    updatedAt: collection.updatedAt,
    curator: accountOf(collection.curator),
    visibility: owner ? collection.visibility : null,
    members: members.members.map(collectionMemberOf).filter((member) => owner || member.subject || member.resource),
    ...(members.viewerFacts ? { viewerFacts: members.viewerFacts } : {}),
    next: members.next,
  };
}

/** Reads one collection and one members page. A cursor the kernel no longer accepts restarts at the first page. */
export async function loadCollectionPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: { id: string; cursor?: string },
): Promise<CollectionPageData> {
  const identityPromise = readSessionIdentity(request, sessionEnv);
  const collectionPromise = readCollection(client, input.id);
  const membersPromise = readMembers(client, input.id, input.cursor).then(
    (page) => ({ stale: false as const, page }),
    (error: unknown) => {
      if (error instanceof StaleCursorError) return { stale: true as const };
      throw error;
    },
  );
  const [identity, collection, membersResult] = await Promise.all([identityPromise, collectionPromise, membersPromise]);
  const members = membersResult.stale ? await readMembers(client, input.id) : membersResult.page;
  return present(identity, collection, members);
}
