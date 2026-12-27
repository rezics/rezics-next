import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  challengeDiscussionRead,
  expiredDiscussionCursor as expired,
  discussionReaderId,
  interruptDiscussionTitle,
  interruptReplyContinuation,
  largeConversationThread as thread,
  missingDiscussionId,
  prepareDiscussionPosition,
  resetConversationExamples,
  savedDiscussionPostId as post,
} from '../../../kernel/fake/board-conversation';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { websiteSignInHref } from '../../../session/return-target';
import { threadHref } from '../../../threads/thread-href';
import { PageStory, type PageStoryContext } from '../../page';

const meta = {
  title: 'Community/Threads/Shared discussion links',
  parameters: { layout: 'fullscreen' },
  beforeEach: resetConversationExamples,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const guest = { visitor: 'Signed Out', credentialMode: 'anonymous' } as const;
const member = { visitor: 'Signed In', credentialMode: 'session', accountId: discussionReaderId } as const;
const idPath = `/threads/${thread.id}`;
const currentPath = threadHref(thread);
const windowSearch = `?sort=new&cursor=${encodeURIComponent(expired)}`;
const locator = `&post=${post}#post-${post}`;
const idLink = idPath + windowSearch + locator;
const oldLink = idPath + '/the-blue-edition' + windowSearch + locator;
const direct = currentPath + '?sort=new' + locator;

let active: PageStoryContext | undefined;
function observe(visit: PageStoryContext) {
  active = visit;
  return () => {
    if (active === visit) active = undefined;
  };
}

function address() {
  if (!active) throw new Error('Discussion visit ended');
  return new URL(active.router.history.location.href, window.location.origin);
}

function visit(reader: typeof guest | typeof member, path: string, prepare?: () => void) {
  const prepareFixture = () => {
    const release = prepareStoryServerRequests();
    const clear = prepareDiscussionPosition('saved');
    prepare?.();
    return () => {
      clear();
      release();
      resetConversationExamples();
    };
  };
  return () => <PageStory {...reader} path={path} onReady={observe} prepareFixture={prepareFixture} />;
}

async function arrived(canvasElement: HTMLElement, cursor: string | null) {
  const page = within(canvasElement);
  await waitFor(() => {
    const note = page.getByText('On the envelope. You can just make out the address under the postmark.');
    const row = note.closest('[data-slot="post-reading-frame"]');
    expect(row).toHaveAttribute('id', `post-${post}`);
    expect(row).toHaveFocus();
  });
  const url = address();
  await expect(url.pathname).toBe(`/${getLocale()}${currentPath}`);
  await expect(url.searchParams.get('sort')).toBe('new');
  await expect(url.searchParams.get('cursor')).toBe(cursor);
  await expect(url.searchParams.get('post')).toBe(post);
  await expect(url.hash).toBe(`#post-${post}`);
}

function redirected(reader: typeof guest | typeof member, link: string): Story {
  return {
    render: visit(reader, link),
    play: async ({ canvasElement }) => {
      await arrived(canvasElement, expired);
      if (reader === member) await within(canvasElement).findByText(m.thread_reading_position_saved());
    },
  };
}

export const GuestById = redirected(guest, idLink);
export const MemberById = redirected(member, idLink);
export const GuestOldTitle = { ...redirected(guest, oldLink), tags: ['!dev', 'interaction'] };
export const MemberOldTitle = { ...redirected(member, oldLink), tags: ['!dev', 'interaction'] };

function missing(reader: typeof guest | typeof member): Story {
  const path = `/threads/${missingDiscussionId}`;
  return {
    render: visit(reader, path + '?sort=new' + locator),
    play: async ({ canvas }) => {
      await canvas.findByRole('heading', { name: m.not_found_heading() });
      await expect(address().pathname).toBe(`/${getLocale()}${path}`);
      await expect(canvas.queryByRole('button', { name: m.status_retry() })).toBeNull();
    },
  };
}

export const GuestMissingTitle = missing(guest);
export const MemberMissingTitle = missing(member);

function interrupted(reader: typeof guest | typeof member, step: 'title' | 'page', retry = false): Story {
  const title = step === 'title';
  return {
    render: visit(reader, title ? idLink : direct, title ? interruptDiscussionTitle : interruptReplyContinuation),
    play: async ({ canvasElement, canvas }) => {
      const button = await canvas.findByRole('button', { name: m.status_retry() });
      await expect(address().pathname).toBe(`/${getLocale()}${title ? idPath : currentPath}`);
      await expect(canvasElement.querySelector('[data-slot="post-reading-frame"]')).toBeNull();
      await expect(canvas.queryByRole('link', { name: m.lifecycle_signed_out() })).toBeNull();
      if (retry) {
        button.focus();
        await userEvent.keyboard('{Enter}');
        await arrived(canvasElement, title ? expired : null);
      }
    },
  };
}

export const GuestInterruptedTitle = interrupted(guest, 'title');
export const MemberInterruptedTitle = { ...interrupted(member, 'title', true), tags: ['!dev', 'interaction'] };
export const GuestInterruptedPage = { ...interrupted(guest, 'page', true), tags: ['!dev', 'interaction'] };
export const MemberInterruptedPage = interrupted(member, 'page');

export const ExpiredMemberWindow: Story = {
  tags: ['!dev', 'interaction'],
  render: visit(member, currentPath + windowSearch),
  play: async ({ canvas }) => {
    const restart = await canvas.findByRole('link', { name: m.thread_page_restart() });
    await expect(restart).toHaveAttribute('href', `/${getLocale()}${idPath}?sort=new`);
    await expect(canvas.queryByRole('link', { name: m.thread_write_retry() })).toBeNull();
    restart.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('link', { name: m.thread_reading_position_resume() });
    await expect(address().pathname).toBe(`/${getLocale()}${currentPath}`);
    await expect(address().search).toBe('?sort=new');
    await expect(address().hash).toBe('');
  },
};

async function challenged(canvasElement: HTMLElement, newest = false) {
  const main = within(await within(canvasElement).findByRole('main'));
  const signIn = await main.findByRole('link', { name: m.lifecycle_signed_out() });
  await expect(signIn).toHaveAttribute(
    'href',
    websiteSignInHref(`/${getLocale()}${idPath}?${newest ? 'sort=new&' : ''}post=${post}#post-${post}`),
  );
  await expect(main.getByRole('button', { name: m.status_retry() })).toBeEnabled();
  await expect(address().searchParams.get('post')).toBe(post);
  await expect(canvasElement.querySelector('[data-slot="post-reading-frame"]')).toBeNull();
  await expect(main.queryByRole('link', { name: m.thread_reading_position_resume() })).toBeNull();
}

export const ChallengedTitle: Story = {
  render: visit(member, idLink, challengeDiscussionRead),
  play: async ({ canvasElement }) => {
    await challenged(canvasElement, true);
  },
};

export const ChallengedReader: Story = {
  tags: ['!dev', 'interaction'],
  render: visit(member, currentPath),
  play: async ({ canvas, canvasElement }) => {
    const resume = await canvas.findByRole('link', { name: m.thread_reading_position_resume() });
    await expect(resume).toHaveAttribute('href', expect.stringContaining(`post=${post}`));
    challengeDiscussionRead();
    resume.focus();
    await userEvent.keyboard('{Enter}');
    await challenged(canvasElement);
  },
};
