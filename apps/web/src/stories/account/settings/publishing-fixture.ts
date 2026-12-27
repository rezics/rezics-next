import type { PublishingGrant, PublishingGrantInput } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { updateInvitations } from '../../../accounts/publishing/saved';
import {
  conversationDiscussion,
  conversationDiscussionReplies,
  discussionAuthors,
  discussionReaderId,
  resetConversationExamples,
} from '../../../kernel/fake/board-conversation';
import { exampleAccountId } from '../../../kernel/fake/settings-account';

const id = (index: number) => `0199a010-0000-7000-8000-${String(index).padStart(12, '0')}`;
const account = (n: number, displayName: string, handle: string) => ({
  id: id(n),
  displayName,
  handle,
  state: 'active' as const,
  kind: 'actor' as const,
  automated: false,
  operatorId: null,
});
const editor = account(1, 'Haruka Aizawa', 'haruka');
const team = { ...account(2, 'Harbour Library Editors', 'harbour-editors'), kind: 'organization' as const };
export const bot = {
  ...account(3, 'Harbour Library · Evening notices and reading group updates', 'harbour-notices'),
  automated: true,
  operatorId: team.id,
};
const author = { ...account(4, 'Mira Okabe', 'mira'), id: discussionAuthors.mira.id };
export const reference = { accountId: author.id, grantId: id(5) };
const realm = { realmId: id(6), title: 'The reading room', state: 'active', visibility: 'public' };
const known = [editor, team, bot, author];
const global = PAGE_GLOBAL_CONTEXT;
const base = {
  createdAt: '2026-12-12T10:30:00.000Z',
  expiresAt: '2027-06-04T10:30:00.000Z',
  accountId: exampleAccountId,
  placeId: global,
  status: 'active' as const,
};
const invitation: PublishingGrant = {
  ...base,
  ...reference,
  recipient: { kind: 'account', id: discussionReaderId },
  actions: ['thread:create', 'post:create'],
};
const inventory: PublishingGrant[] = [
  {
    ...base,
    grantId: id(71),
    recipient: { kind: 'account', id: editor.id },
    actions: ['post:create', 'thread:create'],
  },
  {
    ...base,
    grantId: id(70),
    recipient: { kind: 'organization', id: team.id, role: 'owner' },
    actions: ['post:create'],
    threadId: conversationDiscussion.id,
  },
  {
    ...base,
    grantId: id(69),
    recipient: { kind: 'account', id: bot.id },
    actions: ['thread:create'],
    status: 'pending',
  },
];
export const pair = 'A'.repeat(43);
export const pairingPath = '/settings#publishing?bot=' + bot.id + '&pairing=' + pair;

type Revocation = {
  loseResponse: boolean;
  readback: () => Promise<'ready' | 'unavailable' | 'stale'>;
};

export function publishingFixture({
  saved = false,
  large = false,
  repliesOnly = false,
  software = 'native',
  revocation,
}: { saved?: boolean; large?: boolean; repliesOnly?: boolean; software?: string; revocation?: Revocation } = {}) {
  const requests = prepareStoryServerRequests();
  resetConversationExamples();
  if (saved) updateInvitations(discussionReaderId, reference, author);
  const fetcher = globalThis.fetch;
  const grants = structuredClone(inventory);
  if (revocation) {
    // The same person can still reply in one discussion under a separate grant.
    grants[1]!.recipient = grants[0]!.recipient;
    grants.length = 2;
  }
  let lost: { id: string; key: string } | undefined;
  let refresh: PublishingGrant | undefined;
  const interrupted = new Map<string, string>();
  const accepted = new Set<string>();
  if (large) {
    for (let i = 0; i < 18; i++)
      grants.push({
        ...grants[0]!,
        grantId: id(68 - i),
        status: 'revoked',
        expiresAt: new Date(Date.UTC(2026, 11, 25 - i)).toISOString(),
      });
  }
  const ownerPath = '/v1/accounts/' + exampleAccountId + '/publishing-grants';
  const invitePath = '/v1/accounts/' + author.id + '/publishing-grants/' + reference.grantId;
  const threadPath = '/v1/threads/' + conversationDiscussion.id;
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== 'http://kernel.local') return fetcher(input, init);
    const request = new Request(input, init);
    const path = url.pathname;
    if (path === '/v1/accounts' && request.method === 'GET') {
      const ids = url.searchParams.get('ids')?.split(',');
      const accounts = known.filter((item) => item.handle === url.searchParams.get('handle') || ids?.includes(item.id));
      if (accounts.length)
        return Response.json({
          accounts: accounts.map((item) =>
            item.id === bot.id && !ids && software !== 'absent'
              ? {
                  ...item,
                  verified: software === 'verified',
                  subject: {
                    id: software === 'verified' ? id(33) : '0199a010-0000-8000-8000-000000000033',
                    label: software === 'verified' ? 'Harbour Library notices' : item.displayName,
                    type: 'schema:SoftwareApplication',
                  },
                }
              : item,
          ),
          next: null,
        });
    }
    if (path === '/v1/realms/' + realm.realmId) return Response.json({ realm });
    if (path === invitePath)
      return Response.json({
        grant: repliesOnly
          ? { ...invitation, actions: ['post:create'], threadId: conversationDiscussion.id }
          : invitation,
      });
    if (path === '/v1/accounts/' + discussionReaderId + '/publishing-grants' && request.method === 'GET')
      return Response.json({ grants: [], next: null });
    if (path === ownerPath && request.method === 'GET') {
      const after = url.searchParams.get('after');
      const start = after ? grants.findIndex((grant) => grant.grantId === after) + 1 : 0;
      let page = grants.slice(start, start + 20);
      if (refresh && revocation) {
        const previous = refresh;
        refresh = undefined;
        const result = await revocation.readback();
        if (result === 'unavailable') return Response.json({}, { status: 503 });
        if (result === 'stale') page = page.map((grant) => (grant.grantId === previous.grantId ? previous : grant));
      }
      return Response.json({ grants: page, next: start + 20 < grants.length ? page.at(-1)?.grantId : null });
    }
    if (path === ownerPath && request.method === 'POST') {
      const { pairing, expectedOperatorId, ...payload } = (await request.json()) as PublishingGrantInput;
      if (payload.recipient.id === bot.id && expectedOperatorId !== team.id) return Response.json({}, { status: 403 });
      const grant: PublishingGrant = {
        ...base,
        ...payload,
        grantId: id(100 + grants.length),
        status: pairing ? 'pending' : 'active',
      };
      grants.unshift(grant);
      return Response.json({ grant }, { status: 201 });
    }
    if (path.startsWith(ownerPath + '/') && request.method === 'DELETE') {
      const grant = grants.find((value) => value.grantId === path.split('/').at(-1));
      if (!grant) return Response.json({}, { status: 404 });
      if (revocation?.loseResponse) {
        const key = request.headers.get('idempotency-key');
        if (!key || (lost && (lost.id !== grant.grantId || lost.key !== key)))
          return Response.json({}, { status: 409 });
        if (!lost) {
          lost = { id: grant.grantId, key };
          grant.status = 'revoked';
          return Response.json({}, { status: 503 });
        }
        lost = undefined;
      }
      if (revocation) refresh = { ...grant };
      grant.status = 'revoked';
      return Response.json({ revoked: true });
    }
    if (path === threadPath + '/reading-page') {
      const response = await fetcher(request);
      if (!response.ok) return response;
      const page = await response.json();
      page.thread.firstPost.publishedByDelegate = true;
      page.thread.publishedByDelegate = true;
      for (const post of page.replies.items) {
        if (post.id === conversationDiscussionReplies[1]!.id) post.publishedByDelegate = true;
        if (accepted.has(post.id)) Object.assign(post, { authorId: author.id, publishedByDelegate: true });
      }
      return Response.json(page);
    }
    if (path === threadPath + '/posts' && request.method === 'POST') {
      const body = await request.clone().json();
      if (body.publishingAs) {
        const key = request.headers.get('idempotency-key');
        if (
          !key ||
          body.publishingAs.accountId !== reference.accountId ||
          body.publishingAs.grantId !== reference.grantId
        )
          return Response.json({ code: 'forbidden' }, { status: 403 });
        if (!interrupted.has(key)) {
          interrupted.set(key, JSON.stringify(body));
          return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
        }
        if (interrupted.get(key) !== JSON.stringify(body)) return Response.json({ code: 'conflict' }, { status: 409 });
        const response = await fetcher(request);
        const { post } = await response.json();
        accepted.add(post.id);
        return Response.json({ post: { ...post, authorId: author.id, publishedByDelegate: true } }, { status: 201 });
      }
    }
    return fetcher(request);
  }) as typeof fetch;
  return () => {
    if (saved) updateInvitations(discussionReaderId, reference);
    globalThis.fetch = fetcher;
    requests();
  };
}
