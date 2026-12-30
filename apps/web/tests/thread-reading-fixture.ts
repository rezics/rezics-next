import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { loadThreadPageWithAuthors } from '../src/identity/page-loaders';
import { authoredReadingPage } from '../src/kernel/fake/thread-reading-page';
import accounts from '../src/kernel/recorded/accounts.json';
import posts from '../src/kernel/recorded/thread-posts.json';
import recorded from '../src/kernel/recorded/thread.json';
import type { SessionEnv } from '../src/session/client';
import { SESSION_COOKIE } from '../src/session/cookies';
import type { ReadingPage } from '../src/threads/thread-page';
import type { ThreadReadingPage } from '../src/threads/thread-reading';

export function threadSession() {
  const subject = recorded.thread.authorId;
  const csrf = 'A'.repeat(22);
  const cookie = `${SESSION_COOKIE}=${'a'.repeat(43)}`;
  const env = {
    SITE_ORIGINS: 'https://site.test',
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://api.test',
    WEBSITE_SCOPES: 'realm:read thread:create post:create post:revise post:delete',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: 'test-only',
    SESSIONS: {
      idFromName: (id: string) => id,
      get: () => ({
        credential: async () => ({ status: 'active', subject, accessToken: 'member', csrfToken: csrf }),
      }),
    },
  } as unknown as SessionEnv;
  return { subject, cookie, csrf, env };
}

export function recordedReadingPage() {
  const thread = { ...recorded.thread, placeId: PAGE_GLOBAL_CONTEXT, subjectIds: [] } as ReadingPage['thread'];
  const replies = posts.posts.filter((post) => post.id !== thread.firstPost.id) as ReadingPage['replies']['items'];
  const authors = accounts.accounts
    .filter((account) => account.state === 'active')
    .map(({ id, displayName, handle }) => ({ id, displayName, handle, avatar: null }));
  return authoredReadingPage(thread, replies, authors);
}

export async function readingPage(
  activity?: ReadingPage['conversationActivity'],
  cursor?: string,
): Promise<ThreadReadingPage> {
  const response = recordedReadingPage();
  if (activity) response.conversationActivity = activity;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const url = new URL(new Request(input, init).url);
      if (url.pathname !== `/v1/threads/${response.thread.id}/reading-page`) throw new Error(`Unexpected read: ${url}`);
      response.query.cursor = url.searchParams.get('cursor');
      return Response.json(response);
    },
  });
  const page = await loadThreadPageWithAuthors(
    client,
    new Request('https://rezics.test/'),
    {},
    { id: response.thread.id, ...(cursor === undefined ? {} : { cursor }) },
    { sitekey: '', scriptUrl: '' },
    'anonymous',
  );
  if ('redirect' in page) throw new Error('Unexpected slug redirect');
  return { ...page, provenanceSubjects: page.subjects };
}
