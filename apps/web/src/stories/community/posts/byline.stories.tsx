import { coverSrc } from '../../../media/cover-src';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import type { PageAuthor } from '../../../identity/read';
import recording from '../../../kernel/recorded/agent-page.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { Byline } from '../../../threads/byline';

const createdAt = '2026-11-02T11:00:00.000Z';
const now = '2026-11-02T12:00:00.000Z';
const carol = {
  id: '01a17a3a-20f5-72aa-9f14-f4cc56678188',
  state: 'active',
  kind: 'actor',
  displayName: 'Carol Chen',
  handle: 'carol',
  automated: false,
  operatorId: null,
} satisfies PageAuthor;
const readers = {
  ...carol,
  id: '01a17a3a-20f5-72aa-9f14-f4cc56678190',
  kind: 'organization',
  displayName: 'International Reading Circle for Contemporary Poetry and Literature in Translation · 共讀文學',
  handle: 'readers_across_languages',
} satisfies PageAuthor;
const portrait = recording.reads.r1.body.accounts[0]!.avatar;
const avatar = {
  ...portrait,
  variants: portrait.variants.filter(
    (variant): variant is { format: 'webp'; width: number } => variant.format === 'webp',
  ),
};

const meta = {
  title: 'Community/Posts/Byline',
  id: 'patterns-community-byline-interface',
  component: Byline,
  parameters: { layout: 'fullscreen' },
  args: { author: carol, createdAt, now },
  render: (args, { parameters }) => (
    <main dir={parameters.direction} className="mx-auto max-w-3xl p-4 sm:p-8">
      <Byline {...args} />
    </main>
  ),
} satisfies Meta<typeof Byline>;
export default meta;
type Story = StoryObj<typeof meta>;

export const NoAvatar: Story = { args: { createdAt: '2026-11-02T04:00:00.000Z' } };
export const WithAvatar: Story = { args: { author: { ...carol, avatar } } };
export const LongName: Story = {
  args: {
    author: readers,
    createdAt: '2026-10-28T12:00:00.000Z',
    publishedByDelegate: true,
    revisedAt: '2026-11-02T11:30:00.000Z',
  },
};
export const LongNameRtl: Story = {
  parameters: { direction: 'rtl' },
  args: {
    ...LongName.args,
    author: { ...readers, displayName: 'نادي القرّاء الدولي للأدب المعاصر والترجمة · International Reading Circle' },
    size: 'sm',
  },
};
export const HandleOnly: Story = { args: { author: { ...carol, displayName: null } } };
export const DisplayNameOnly: Story = { args: { author: { ...readers, handle: null } } };

const namesakes = [
  { ...carol, displayName: 'Rae Reader', handle: 'rae_east' },
  { ...carol, id: '01a17a3a-20f5-72aa-9f14-f4cc56678189', displayName: 'Rae Reader', handle: 'rae_west' },
  readers,
] satisfies PageAuthor[];

export const SharedName: Story = {
  render: () => (
    <main className="mx-auto max-w-xl divide-y px-4">
      {namesakes.map((author) => (
        <Byline
          key={author.id}
          author={author}
          peers={Object.fromEntries(namesakes.map((entry) => [entry.id, entry]))}
          size="sm"
          createdAt={createdAt}
          now={now}
          className="py-2"
        />
      ))}
    </main>
  ),
};

export const IdentityPrivacy: Story = {
  render: () => (
    <main className="mx-auto max-w-xl space-y-4 p-4">
      <Byline author={undefined} createdAt={createdAt} now={now} />
      <Byline author={{ id: carol.id, state: 'deleted', kind: 'actor' }} createdAt={createdAt} now={now} />
      <Byline author={{ id: readers.id, state: 'deleted', kind: 'organization' }} createdAt={createdAt} now={now} />
      <Byline author={{ ...carol, automated: true }} createdAt={createdAt} now={now} />
    </main>
  ),
};

export const CarolKeyboardTarget: Story = {
  tags: ['!dev', '!autodocs', 'interaction'],
  render: () => (
    <main className="mx-auto max-w-xl space-y-4 p-4">
      <Byline author={readers} createdAt={createdAt} now={now} />
      <Byline author={{ ...carol, avatar }} createdAt={createdAt} now={now} />
    </main>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', { name: readers.displayName });
    const name = within(link).getByText(readers.displayName);
    await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth + 1);
    await expect(name.scrollHeight).toBeLessThanOrEqual(name.clientHeight + 1);
    await userEvent.tab();
    await expect(link).toHaveFocus();
    const card = await screen.findByRole('group', { name: readers.displayName });
    await expect(card).toHaveTextContent(readers.displayName);
    await expect(card).toHaveTextContent(`@${readers.handle}`);
    const fullName = within(card).getByText(readers.displayName);
    await expect(fullName.scrollHeight).toBeLessThanOrEqual(fullName.clientHeight + 1);
    await expect(link).toHaveAttribute('aria-controls', card.id);
    await userEvent.tab();
    await expect(within(card).getByRole('link', { name: readers.displayName })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(card).not.toBeInTheDocument());
    await expect(link).toHaveFocus();
    await userEvent.tab();
    const timestamp = canvasElement.querySelector('time')!;
    await expect(timestamp.querySelector('button')).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(timestamp.textContent).toBe(timestamp.title);
    await userEvent.keyboard('{Escape}');
    await userEvent.tab();
    const next = canvas.getByRole('link', { name: carol.displayName });
    await expect(next).toHaveFocus();
    await expect(next).toHaveAttribute('href', `/${getLocale()}/@${carol.handle}`);
    await waitFor(async () => {
      const image = next.querySelector('[data-slot="avatar-image"]');
      await expect(image).toHaveAttribute('src', coverSrc(avatar.media, 'webp', 160));
      await expect(image).toHaveAttribute('alt', '');
      await expect(image).toHaveAttribute('loading', 'lazy');
    });
  },
};
