import type { ReadingPageResponse } from '@rezics/client';
import { serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  interfaceRealmDiscussionThreads,
  interfaceRealmHome,
  interfaceRealmId,
  participationAccountId,
  prepareRealmParticipationFixture,
} from '../../../kernel/fake/realm-home-interface';
import { authoredReadingPage } from '../../../kernel/fake/thread-reading-page';

export const east = '01a1a800-0000-7000-8000-000000000081';
export const west = interfaceRealmId;
export const groupName = '夜读会';
export const eastAddress = 'fox-east';
export const westAddress = 'fox-west';
const description = '一起读《小王子》，每周聊一章。';
export const groups = [
  { realmId: east, address: eastAddress },
  { realmId: west, address: westAddress },
  // Identical initial and final UUID fragments, different middle digits.
  { realmId: '01a1a800-0000-7000-8200-000000000082', address: null },
  { realmId: '01a1a800-0000-7000-8300-000000000082', address: null },
].map((group) => ({ ...group, name: groupName, description, visibility: 'public', joinPolicy: 'open', avatar: null } as const));

type Thread = ReadingPageResponse['thread'];
const emptyComments = {
  state: 'current',
  cohort: 'public',
  count: { kind: 'exact', value: 0 },
  lastActivityAt: null,
} as const;

/** Guest bookmarks and signed-in first discussions use separate visits to the same fictional groups. */
export function readingGroups(visit: 'posting' | 'withdraw' | 'saved-address' = 'posting') {
  const guest = visit === 'saved-address';
  const visible = guest ? groups.filter((group) => group.realmId === west) : groups;
  const releaseRequests = prepareStoryServerRequests();
  const releaseReader = guest ? undefined : prepareRealmParticipationFixture(false);
  const previous = globalThis.fetch;
  const openings = new Map<string, Thread>();
  let denied = false;
  const fetcher = (async (input, init) => {
    const request = new Request(input, init);
    const { origin, pathname, searchParams } = new URL(request.url);
    if (origin !== storyKernelOrigin) return previous(input, init);
    if (guest && pathname === `/v1/realmAddresses/${eastAddress}`)
      return Response.json({ code: 'not_found' }, { status: 404 });
    if (pathname === '/v1/realms/discovery') return Response.json({ realms: visible, next: null });
    if (!guest && pathname === '/v1/viewerActions' && request.method === 'POST') {
      const { resources } = (await request.clone().json()) as { resources?: { type: string; id: string }[] };
      const target = resources?.[0];
      if (
        resources?.length === 1 &&
        target?.type === 'community.realm' &&
        target.id !== west &&
        groups.some((group) => group.realmId === target.id)
      )
        return Response.json({ resources: [{ ...target, viewerActions: [] }] });
    }
    const place = visible.find(({ realmId }) => pathname === `/v1/publication-places/${realmId}/threads`);
    if (place) {
      const opening = openings.get(place.realmId);
      const threads = opening ? [opening] : [];
      return Response.json({ placeId: place.realmId, pinnedThreads: [], threads, next: null });
    }
    const selected = visible.find(
      ({ realmId, address }) =>
        pathname === `/v1/realms/${realmId}` ||
        pathname === `/v1/realms/${realmId}/home` ||
        (address && pathname === `/v1/realmAddresses/${address}`),
    );
    if (selected) {
      const { realmId, address, name } = selected;
      if (pathname.startsWith('/v1/realmAddresses/')) return Response.json({ realmId });
      const base = interfaceRealmHome(!guest);
      const realm = {
        ...base.realm,
        realmId,
        address,
        title: name,
        summary: description,
        contextId: null,
        presentation: { avatarMediaId: null, bannerMediaId: null, rules: null },
      };
      if (!pathname.endsWith('/home')) return Response.json({ realm });
      // The regular composer rechecks Home without requesting localized shelves.
      if (visit === 'withdraw' && realmId === west && !searchParams.has('languages')) denied = true;
      const none = { state: 'none', value: null };
      const presentation = {
        ...base.presentation,
        realmId,
        name,
        description,
        contextId: null,
        avatar: none,
        banner: none,
      };
      if (guest)
        return Response.json({
          realm,
          presentation,
          viewer: base.viewer,
          actions: base.actions,
          publications: { items: [], next: null },
          discussions: { state: 'current', complete: true, pinRevision: '0', threads: [] },
        });
      const thread = openings.get(realmId);
      return Response.json({
        realm,
        presentation,
        viewer: {
          readability: 'allowed',
          membership: { state: 'none', since: null, reservationId: null, transactionId: null },
          participation: denied && realmId === west ? 'denied' : 'allowed',
        },
        actions: {
          state: 'current',
          enter: { state: 'available', method: 'GET', path: `/v1/realms/${realmId}`, body: null, expectedStatus: 200 },
          leave: { state: 'prohibited', reason: 'not_authorized' },
          manage: { state: 'prohibited', reason: 'not_authorized' },
        },
        publications: { items: [], next: null },
        discussions: {
          state: 'current',
          complete: true,
          pinRevision: '0',
          threads: thread
            ? [
                {
                  thread,
                  pinned: false,
                  target: { kind: 'thread', id: thread.id, boardId: thread.boardId },
                  comments: emptyComments,
                },
              ]
            : [],
        },
      });
    }
    if (pathname === '/v1/threads' && request.method === 'POST') {
      const { placeId, title, body, licence, visibility } = (await request.json()) as {
        placeId: string;
        title: string;
        body: DocumentSnapshot;
        licence: string;
        visibility: string;
      };
      if (
        guest ||
        !request.headers.has('authorization') ||
        !groups.some((group) => group.realmId === placeId) ||
        (denied && placeId === west) ||
        visibility !== 'published'
      )
        return Response.json({ code: 'forbidden' }, { status: 403 });
      const template = interfaceRealmDiscussionThreads[openings.size];
      if (openings.has(placeId) || !template) return Response.json({ code: 'conflict' }, { status: 409 });
      const bytes = new TextEncoder().encode(serializeDocument(body));
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
      const authorId = participationAccountId;
      const createdAt = new Date().toISOString();
      const opening = {
        ...template,
        placeId,
        title,
        authorId,
        createdAt,
        licence,
        firstPost: { ...template.firstPost, authorId, body, sha256, createdAt, licence },
      };
      openings.set(placeId, opening);
      return Response.json({ thread: opening }, { status: 201 });
    }
    const opening = [...openings.values()].find(({ id }) => pathname === `/v1/threads/${id}/reading-page`);
    if (opening) {
      const author = { id: participationAccountId, displayName: '小陈', handle: null, avatar: null };
      const page = authoredReadingPage(opening, [], [author]);
      page.viewer = { kind: 'account', id: author.id };
      page.conversationActivity = emptyComments;
      page.actions = { state: 'current', retryable: false, references: [], reply: { state: 'available' } };
      page.currentness.actions = 'current';
      return Response.json(page);
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    releaseReader?.();
    releaseRequests();
  };
}
