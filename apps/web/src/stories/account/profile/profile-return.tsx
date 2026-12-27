import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromMarkdown, fromPlainText } from '@rezics/document';
import { expect, userEvent, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { setStoryRequestContext, storyAccountId } from '../../../../.storybook/react-start';
import { authoredReadingPage, prepareDiscussionControls } from '../../../kernel/fake/thread-reading-page';
import posts from '../../../kernel/recorded/thread-posts.json';
import recorded from '../../../kernel/recorded/thread.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { watchDocumentSession } from '../../../session/query';
import { threadHref } from '../../../threads/thread-href';
import type { ReadingPage } from '../../../threads/thread-page';
import { PageStory } from '../../page';
import { installProfileAccessFixture, profileOwner, profileReviewer } from './profile-access-fixture';

const title = 'Reading the harbour at low tide';
const article = threadHref({ id: recorded.thread.id, title });
const address = () => `/${getLocale()}/@mira?from=reading%2Bgroup#main-content`;

function prepareArticle() {
  const destination = new URL(address(), window.location.origin);
  const thread = {
    ...recorded.thread,
    title,
    placeId: PAGE_GLOBAL_CONTEXT,
    kind: 'discussion',
    visibility: 'published',
    availability: 'available',
    subjectIds: [],
    firstPost: {
      ...recorded.thread.firstPost,
      visibility: 'published',
      availability: 'available',
      subjectIds: [],
      body: fromMarkdown(
        'At low tide the old ferry steps lead down to a second set of numbers. They mark the depth of water the night boats needed.\n\n' +
          `Read more field notes by [Mira Okabe (@mira)](${destination.href}).`,
        'blocks',
      ),
    },
  } satisfies ReadingPage['thread'];
  const author = { id: profileOwner, handle: 'mira', displayName: 'Mira Okabe', avatar: null };
  const namesake = { ...author, id: '01a17a3a-20f5-72aa-9f14-f4cc56678189', handle: 'mira_north' };
  const reply = {
    ...posts.posts[1]!,
    visibility: 'published',
    availability: 'available',
    authorId: namesake.id,
    revisedAt: null,
    body: fromPlainText(
      'The north pier still has its original brass gauge. I’ll bring a photo to our next walk.',
      'text',
    ),
  } satisfies ReadingPage['replies']['items'][number];
  const release = installProfileAccessFixture('linked');
  const original = globalThis.fetch;
  let failed = false;
  const intercept = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { origin, pathname } = new URL(request.url);
    if (origin !== storyKernelOrigin) return original(input, init);
    if (request.method === 'GET' && pathname === `/v1/threads/${thread.id}/reading-page`) {
      const page = authoredReadingPage(thread, [reply], [author, namesake]);
      page.conversationActivity = {
        state: 'current',
        cohort: 'public',
        count: { kind: 'exact', value: 1 },
        lastActivityAt: reply.createdAt,
      };
      prepareDiscussionControls(page, request.headers.has('authorization') ? storyAccountId() : undefined);
      return Response.json(page);
    }
    if (request.method === 'POST' && pathname === '/v1/pages:read' && !failed) {
      const { target } = await request.clone().json();
      if (target?.account === author.handle && !target.view && !request.headers.has('authorization')) {
        failed = true;
        return Response.json({ code: 'unavailable' }, { status: 503 });
      }
    }
    return original(request);
  }) as typeof fetch;
  globalThis.fetch = intercept;
  return () => {
    if (globalThis.fetch === intercept) globalThis.fetch = original;
    release();
  };
}

export function ArticleVisit({ member = false }: { member?: boolean }) {
  return (
    <PageStory
      visitor={member ? 'Signed In' : 'Signed Out'}
      {...(member ? { accountId: profileOwner, credentialMode: 'session' as const } : {})}
      path={article}
      onReady={({ queryClient }) => (member ? watchDocumentSession(queryClient) : undefined)}
      prepareFixture={prepareArticle}
    />
  );
}

export async function retryAuthor({ canvasElement }: { canvasElement: HTMLElement }, member = false) {
  const canvas = within(canvasElement);
  const link = await canvas.findByRole('link', { name: 'Mira Okabe (@mira)' });
  await expect(canvas.getByRole('link', { name: /Mira Okabe.*@mira_north/ })).toBeVisible();
  await userEvent.click(link);
  const retry = await canvas.findByRole('button', { name: m.public_account_retry() });
  await expect(within(canvas.getByRole('alert')).getByText('@mira')).toBeVisible();
  await expect(retry).toHaveAccessibleDescription(`${m.public_account_heading()} · @mira`);
  await expect(canvas.queryByRole('button', { name: m.library_follow_publicly() })).toBeNull();
  await expect(canvas.queryByRole('link', { name: m.library_follow() })).toBeNull();
  retry.focus();
  await userEvent.keyboard('{Enter}');
  const recovered = await canvas.findByRole('heading', { level: 1, name: 'Mira Okabe' });
  await expect(recovered).toHaveAccessibleDescription('@mira');
  await expect(recovered).toHaveFocus();
  await expect(canvas.getByText('@mira')).toBeVisible();

  const management = '[data-slot="account-management-links"], [data-slot="profile-staff"] nav';
  const main = within(canvas.getByRole('main'));
  if (member) {
    const edit = await main.findByRole('link', { name: m.managed_actions_profile() });
    await expect(edit).toHaveAttribute('href', `/${getLocale()}/settings#profile`);
    await expect(main.queryByRole('button', { name: m.library_follow_publicly() })).toBeNull();
    // The preview replaces Root. Its document session observer sees the next reader on focus.
    setStoryRequestContext({ visitor: 'Signed In', accountId: profileReviewer, url: address() });
    window.dispatchEvent(new Event('focus'));
    await expect(await main.findByRole('button', { name: m.library_follow_publicly() })).toBeEnabled();
    await expect(edit).not.toBeInTheDocument();
    await expect(main.getByText('@mira')).toBeVisible();
  } else {
    const follow = await main.findByRole('link', { name: m.library_follow() });
    await expect(follow).toHaveAttribute('href', '/auth/sign-in?return_to=' + encodeURIComponent(address()));
    await expect(main.queryByRole('button', { name: m.library_follow_publicly() })).toBeNull();
  }
  await expect(canvasElement.querySelector(management)).toBeNull();
}
