import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { requestForStory } from '../../../../.storybook/react-start';
import {
  conversationDiscussion,
  conversationDiscussionReplies,
  discussionReaderId,
  resetConversationExamples,
} from '../../../kernel/fake/board-conversation';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { threadHref, threadLocation } from '../../../threads/thread-href';
import { mountedReplyEditor } from '../../community/threads/reply-editor-interaction';
import { PageStory, type PageStoryContext } from '../../page';

const post = conversationDiscussionReplies[2]!;
const discussion = threadHref(conversationDiscussion);
const display = '/settings?from=account#display';
const draft = 'I noticed that pause in the translation, too.';

const meta = {
  title: 'Site Shell/Navigation/Locale Navigation',
  id: 'patterns-locale-navigation',
  component: PageStory,
  beforeEach: resetConversationExamples,
  parameters: { layout: 'fullscreen' },
  args: {
    visitor: 'Signed Out',
    path: `${discussion}?post=${post.id}#post-${post.id}`,
  },
} satisfies Meta<typeof PageStory>;
export default meta;
type Story = StoryObj<typeof meta>;

async function openLanguages(canvasElement: HTMLElement, fromAccount = true) {
  const document = canvasElement.ownerDocument;
  const body = within(document.body);
  const phone = document.defaultView!.matchMedia('(max-width: 767px)').matches;
  if (fromAccount) {
    const account = await body.findByRole('button', { name: phone ? m.shell_you() : m.account_menu() });
    await userEvent.click(account);
  }
  const trigger = await body.findByRole('button', {
    name: (name) => name.startsWith(m.shell_language() + (fromAccount ? ' ' : ': ')),
  });
  await waitFor(() => expect(trigger).toBeEnabled());
  trigger.focus();
  await expect(trigger).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  const sheet = phone || document.defaultView!.matchMedia('(pointer: coarse)').matches;
  const role = sheet ? 'radio' : 'menuitemradio';
  const selected = await body.findByRole(role, { checked: true });
  await waitFor(() => expect(selected).toBeVisible());
  await expect(selected).toHaveAccessibleName(trigger.querySelector('[lang]')!.textContent!);
  const target = getLocale() === 'ja' ? { code: 'en', name: 'English' } : { code: 'ja', name: '日本語' };
  const choice = await body.findByRole(role, { name: target.name, checked: false });
  return {
    target,
    choose: async () => {
      choice.focus();
      await expect(choice).toHaveFocus();
      await userEvent.keyboard(sheet ? ' ' : '{Enter}');
    },
  };
}

async function findPost(canvasElement: HTMLElement) {
  await waitFor(() => expect(canvasElement.querySelector(`#post-${post.id}`)).toBeVisible());
}

export const SameReader: Story = {
  name: 'Change language at a reply',
  play: async ({ canvasElement }) => {
    await findPost(canvasElement);
    await openLanguages(canvasElement);
  },
};

export const ReturnToReply: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    await findPost(canvasElement);
    const { target, choose } = await openLanguages(canvasElement);
    await choose();
    const address = threadLocation(target.code, conversationDiscussion, undefined, post.id);
    await waitFor(() => expect(new URL(requestForStory().url).href).toBe(new URL(address, location.origin).href));
    await findPost(canvasElement);
    await expect(getLocale()).toBe(target.code);
    await waitFor(() => expect(canvasElement.querySelector(`#post-${post.id}`)).toHaveFocus());
    await expect(
      await within(canvasElement).findByRole('button', { name: m.thread_reply_placeholder() }),
    ).toBeEnabled();
  },
};

const participant = {
  visitor: 'Signed In',
  credentialMode: 'session',
  accountId: discussionReaderId,
  prepareSessionOnEntry: true,
  path: discussion,
} as const;

async function switchWithDraft(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: m.thread_reply_placeholder() }));
  const editor = await mountedReplyEditor(canvas);
  await waitFor(() => expect(editor).toHaveFocus());
  await userEvent.type(editor, draft);
  await expect(editor).toHaveTextContent(draft);
  const { choose } = await openLanguages(canvasElement);
  await choose();
  return within(canvasElement.ownerDocument.body).findByRole('alertdialog');
}

export const CanceledDeparture: Story = {
  name: 'Change language with an unsent reply',
  args: participant,
  play: async ({ canvasElement }) => {
    await switchWithDraft(canvasElement);
  },
};

export const KeepReply: Story = {
  tags: ['!dev', 'interaction'],
  args: participant,
  play: async ({ canvasElement }) => {
    const source = getLocale();
    const dialog = await switchWithDraft(canvasElement);
    await userEvent.click(within(dialog).getByRole('button', { name: m.thread_authoring_stay() }));
    await waitFor(() => expect(dialog).not.toBeVisible());
    await expect(getLocale()).toBe(source);
    await expect(new URL(requestForStory().url).pathname).toBe(`/${source}${discussion}`);
    await expect(await mountedReplyEditor(within(canvasElement))).toHaveTextContent(draft);
    const phone = canvasElement.ownerDocument.defaultView!.matchMedia('(max-width: 767px)').matches;
    const opener = within(canvasElement).getByRole('button', { name: phone ? m.shell_you() : m.account_menu() });
    await waitFor(() => expect(opener).toHaveFocus());
  },
};

function interruptFirstSwitch({ router }: PageStoryContext) {
  const navigate = router.navigate;
  router.navigate = (options) => {
    if (!options.reloadDocument) return navigate(options);
    router.navigate = navigate;
    return Promise.reject(new Error('Document navigation unavailable'));
  };
  return () => {
    router.navigate = navigate;
  };
}

export const NavigationRecovery: Story = {
  name: 'Retry a language change in Display',
  args: { visitor: 'Signed In', path: display, onReady: interruptFirstSwitch },
  play: async ({ canvasElement }) => {
    const source = getLocale();
    const { target, choose } = await openLanguages(canvasElement, false);
    await choose();
    const failure = await within(canvasElement).findByRole('alert');
    await expect(failure).toHaveTextContent(m.shell_language_switch_failed({ language: target.name }));
    await expect(within(failure).getByRole('button', { name: m.settings_retry() })).toBeEnabled();
    await expect(within(failure).getByRole('link')).toHaveAttribute('href', `/${source}${display}`);
  },
};
