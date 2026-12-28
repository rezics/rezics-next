import type { CollectionMembership, CollectionReading, ResourceSummary } from '@rezics/operations/resource';
import type { KernelClient } from '@rezics/client';
import type { CoverSummary } from '@rezics/ui/cover';
import { notFound } from '@tanstack/react-router';
import { libraryFullQuery, libraryListQuery } from './read-query';
import { readLibraryResult, StaleCursorError } from './read-result';
import type { SessionEnv } from '../session/client';
import { readSessionIdentity, type SessionIdentity } from '../session/state';
import type { CollectionVisibility } from './settings-contract';

export type { CollectionVisibility };

/**
 * `typeLabel` is the type's name in the reader's language, once the page's server function has set it. `types` is the
 * subject's type chain for its cover frame, and `cover` is the cover summary the kernel embedded, or null.
 */
export type LibrarySubject = {
  id: string;
  type: string;
  types: string[];
  label: LibraryTitleLabel;
  description?: { value: string; language: string };
  labelLanguage?: string;
  cover: CoverSummary | null;
  typeLabel?: string;
};
export type LibraryLabel = string | { value: string; language: string } | null;
export type LibraryTitleLabel = string | { value: string; language: string };

/** Preserve the kernel-selected language for subject summaries and collection/space targets. */
export function libraryLabel(label: LibraryLabel | undefined, fallback: string): LibraryTitleLabel {
  return typeof label === 'string' ? label : (label ?? fallback);
}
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
type RawSubject = {
  id: string;
  type: string;
  types?: readonly string[];
  label: LibraryLabel;
  description?: { value: string; language: string } | null;
  cover?: unknown;
};
type RawCollection = {
  id: string;
  curatorAccountId: string | null;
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
  const subject = target?.family === 'subject' && target.id === subjectId ? subjectOf(member.subject) : null;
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
    resource.family !== 'subject' &&
    resource.family === target?.family &&
    resource.id === target.id &&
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

/** Maps an embedded subject, with the label the viewer sees or the id when there is none. */
export function subjectOf(subject: RawSubject | null | undefined): LibrarySubject | null {
  if (!subject) return null;
  return {
    id: subject.id,
    type: subject.type,
    types: subject.types?.length ? [...subject.types] : [subject.type],
    label: libraryLabel(subject.label, subject.id),
    ...((subject.type === 'bf:Instance' || subject.types?.includes('bf:Instance')) && subject.description?.value.trim()
      ? { description: subject.description }
      : {}),
    ...(typeof subject.label === 'object' && subject.label !== null ? { labelLanguage: subject.label.language } : {}),
    cover: (subject.cover ?? null) as CoverSummary | null,
  };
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
  const owner = identity.state === 'signed-in' && identity.subject === collection.curatorAccountId;
  return {
    id: collection.id,
    title: collection.title,
    description: collection.description,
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
