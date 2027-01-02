import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { editionContributor, prepareEditionCorrection } from '../../../kernel/fake/book-identifiers';
import {
  acceptedEditionReply,
  editionDiscussion,
  prepareReplyExample,
  replyEdition,
  unlinkReplyEdition,
  withdrawEditionReply,
} from '../../../kernel/fake/book-reply-evidence';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { PageStory } from '../../page';

const meta = {
  title: 'Subjects/Community/Edition answer',
  id: 'pages-subjects-edition-answer',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function visit(state: Parameters<typeof prepareReplyExample>[0], direct = false) {
  const locale = getLocale();
  const edition = subjectHref({ id: replyEdition.id, label: replyEdition.labels.en! }, locale);
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={state === 'decision' ? editionDiscussion.authorId : editionContributor}
      prepareFixture={() => {
        const closeEdition = prepareEditionCorrection();
        const closeReply = prepareReplyExample(state);
        return () => {
          closeReply();
          closeEdition();
        };
      }}
      path={direct ? exactRevisionHref(acceptedEditionReply, locale) : edition.href + '/questions?sort=oldest'}
    />
  );
}

export const Questions: Story = {
  name: 'Two printings · the reply was edited',
  render: () => visit('edited'),
};

export const Withdrawn: Story = {
  name: 'The selected reply becomes unavailable',
  render: () => visit('withdrawn'),
};

export const Cleared: Story = {
  name: 'The selection changes while opening the reply',
  render: () => visit('cleared'),
};

export const Direct: Story = {
  name: 'Open the shared revision independently',
  render: () => visit('edited', true),
};

export const RevisedLinks: Story = {
  ...Direct,
  name: 'An edition leaves the discussion during inspection',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const action = m.reply_evidence_action();
    await userEvent.click(await canvas.findByRole('button', { name: action }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: action });
    const editions = () => dialog.querySelectorAll<HTMLButtonElement>('button[data-edition]');
    await waitFor(() => expect(editions()).toHaveLength(3));
    const first = editions()[0]!;
    unlinkReplyEdition(first.dataset.edition!);
    await userEvent.click(first);
    await expect(await within(dialog).findByText(m.reply_evidence_edition_updated())).toBeVisible();
    await expect(editions()).toHaveLength(3);
    await expect([...editions()].some((row) => row.dataset.edition === first.dataset.edition)).toBe(false);
    await expect(within(dialog).queryByRole('button', { name: m.subject_view_retry() })).toBeNull();
    await expect(dialog.querySelector('[aria-expanded=true]')).toBeNull();
  },
};

export const InspectSeveralEditions: Story = {
  ...Direct,
  name: 'Review two printings before the reply is withdrawn',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const action = m.reply_evidence_action();
    await userEvent.click(await canvas.findByRole('button', { name: action }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: action });
    const picker = within(dialog);
    const editions = () => dialog.querySelectorAll<HTMLButtonElement>('button[data-edition]');
    await waitFor(() => expect(editions()).toHaveLength(3));
    const [first, second, third] = editions();
    const edit = () => picker.queryAllByRole('link', { name: m.reply_evidence_edition_edit() });
    await userEvent.click(first!);
    await userEvent.click(second!);
    await waitFor(() => expect(edit()).toHaveLength(2));
    await expect(second).toHaveFocus();
    await userEvent.click(first!);
    await expect(edit()).toHaveLength(1);
    await expect(edit()[0]!.getAttribute('href')).toContain(second!.dataset.edition);
    withdrawEditionReply();
    await userEvent.click(third!);
    await expect(await picker.findByText(m.reply_evidence_unavailable())).toBeVisible();
    await expect(edit()).toHaveLength(0);
  },
};

export const ChangedText: Story = {
  name: 'Same ISBN and link · the map count changes in paragraph 27',
  render: () => visit('changed'),
};
export const Decision: Story = {
  name: 'Question writer · replacement, cleared and concealed on recheck',
  render: () => visit('decision'),
};
export const Lost: Story = {
  name: 'The recorded answer becomes unavailable on recheck',
  render: () => visit('lost'),
};
export const Spoilers: Story = {
  name: 'Only spoiler text changed',
  render: () => visit('spoilers'),
};

export const Register: Story = {
  name: 'Forty changed blocks · two counts in paragraph 27, withdrawn on recheck',
  render: () => visit('register'),
};
