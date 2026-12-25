import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import type { PageAuthor } from '../../../identity/read';
import subject from '../../../kernel/recorded/subject.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { Byline, fullDateTime, timeText } from '../../../threads/byline';
import { Button } from '@rezics/ui/shadcn/button';

const createdAt = '2026-11-02T11:00:00.000Z';
const revisedAt = '2026-11-02T11:30:00.000Z';
const now = '2026-11-02T12:00:00.000Z';
const displayName = `Readers across languages 共讀 العربية ${'UnbrokenSuppliedName'.repeat(6)}`;
const handle = `carol_${'x'.repeat(58)}`;
const carol = {
  id: '01a17a3a-20f5-72aa-9f14-f4cc56678188',
  state: 'active',
  kind: 'actor',
  displayName: 'Carol',
  handle: 'carol',
  automated: false,
  operatorId: null,
} satisfies PageAuthor;
const avatar = {
  ...subject.summary.cover,
  variants: [{ format: 'webp' as const, width: 320 }],
  credit: null,
};
const poison = {
  displayName: 'POISONED PRIVATE NAME',
  handle: 'poisoned-private-handle',
  avatar: { ...avatar, media: 'poisoned-private-image' },
  avatarUrl: 'https://poisoned-private-image.invalid/avatar',
  automated: true,
  operatorId: 'poisoned-private-operator',
};
const privacy = [
  { label: 'Missing identity', author: undefined, text: () => m.thread_author_unknown() },
  {
    label: 'Unknown automated identity',
    author: { ...carol, ...poison, displayName: null, handle: null },
    text: () => m.thread_author_unknown(),
  },
  ...(['actor', 'organization'] as const).map((kind) => ({
    label: `Deleted ${kind}`,
    author: { ...carol, ...poison, state: 'deleted', kind } as unknown as PageAuthor,
    text: () => (kind === 'organization' ? m.thread_author_deleted_organization() : m.thread_author_deleted()),
  })),
];

const meta = {
  title: 'Community/Posts/Byline',
  id: 'patterns-community-byline-interface',
  component: Byline,
  parameters: { layout: 'fullscreen' },
  args: {
    author: { ...carol, displayName, handle },
    createdAt,
    now,
  },
  render: (args, { parameters }) => (
    <main id="thread" dir={parameters.direction ?? 'ltr'} className="mx-auto min-w-0 max-w-3xl space-y-4 p-4 sm:p-8">
      <Button type="button" data-before-byline variant="outline" size="sm">
        Before profile link
      </Button>
      <Byline {...args}>
        <time dateTime={revisedAt} title={fullDateTime(revisedAt, getLocale())}>
          {m.thread_post_edited()}
        </time>
      </Byline>
      <Button type="button" data-after-byline variant="outline" size="sm">
        After profile link
      </Button>
    </main>
  ),
} satisfies Meta<typeof Byline>;
export default meta;
type Story = StoryObj<typeof meta>;

const observe: NonNullable<Story['play']> = async ({ canvasElement, args }) => {
  const row = canvasElement.querySelector('#thread p > span')!;
  const author = args.author;
  if (!author || author.state !== 'active') throw new Error('This observation requires an admitted active identity.');
  const canvas = within(row as HTMLElement);
  if (author.displayName) await expect(canvas.getByText(author.displayName, { exact: true })).toBeVisible();
  if (author.handle) await expect(canvas.getByText(`@${author.handle}`, { exact: true })).toBeVisible();
  if (author.displayName && author.displayName.length > 80) {
    const name = canvas.getByText(author.displayName, { exact: true });
    await expect(name.getBoundingClientRect().height).toBeGreaterThan(
      Number.parseFloat(getComputedStyle(name).lineHeight),
    );
  }
  await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
  await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);

  const times = [...row.querySelectorAll('time')];
  await expect(times.map((time) => time.dateTime)).toEqual([args.createdAt, revisedAt]);
  await expect(times[0]).toHaveTextContent(timeText(args.createdAt, args.now, getLocale()));
  await expect(times[0]).toHaveAttribute('title', fullDateTime(args.createdAt, getLocale()));
  await expect(times[1]).toHaveAttribute('title', fullDateTime(revisedAt, getLocale()));
  const links = [...row.querySelectorAll<HTMLAnchorElement>('a')];
  await expect(links).toHaveLength(author.handle ? 1 : 0);
  if (author.handle) {
    const link = links[0]!;
    await expect(link).toHaveAttribute('href', `/${getLocale()}/@${encodeURIComponent(author.handle)}`);
    await expect(link).toHaveAccessibleName(
      author.displayName ? `${author.displayName} @${author.handle}` : `@${author.handle}`,
    );
    if (matchMedia('(width < 768px), (pointer: coarse)').matches) {
      const bounds = link.getBoundingClientRect();
      await expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44);
    }
    await expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth + 1);
  }
  const portrait = canvasElement.querySelector('[data-slot="avatar"]')!;
  await expect(portrait).toHaveAttribute('aria-hidden', 'true');
  await expect(portrait).toHaveAttribute('data-size', args.size === 'sm' ? 'sm' : 'default');
};

export const LongName: Story = { play: observe };

export const LongNameRtl: Story = {
  globals: { locale: 'fr' },
  parameters: { direction: 'rtl' },
  args: { size: 'sm' },
  play: observe,
};
export const HandleOnly: Story = {
  globals: { locale: 'ja' },
  args: { author: { ...carol, displayName: null, handle } },
  play: observe,
};
export const DisplayNameOnly: Story = {
  args: { author: { ...carol, displayName, handle: null } },
  play: observe,
};
export const CarolKeyboardTarget: Story = {
  args: { author: carol, size: 'sm', compact: true },
  async play({ canvasElement }) {
    const link = within(canvasElement).getByRole('link', { name: carol.displayName });
    (canvasElement.querySelector('[data-before-byline]') as HTMLButtonElement).focus();
    await userEvent.tab();
    await expect(link).toHaveFocus();
    await expect(link.matches(':focus-visible')).toBe(true);
    const focus = getComputedStyle(link);
    await expect(Number.parseFloat(focus.outlineWidth)).toBeGreaterThanOrEqual(2);
    await expect(focus.outlineColor).not.toBe('rgba(0, 0, 0, 0)');
    const card = await screen.findByRole('tooltip');
    await expect(card).toHaveTextContent(`@${carol.handle}`);
    await expect(link).toHaveAttribute('aria-describedby', card.id);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(card).not.toBeInTheDocument());
    await expect(link).toHaveFocus();
    const destinations: string[] = [];
    const follow = (event: MouseEvent) => {
      event.preventDefault();
      destinations.push(link.getAttribute('href')!);
    };
    link.addEventListener('click', follow);
    try {
      await userEvent.keyboard('{Enter}');
      await expect(destinations).toEqual([`/${getLocale()}/@${carol.handle}`]);
    } finally {
      link.removeEventListener('click', follow);
    }
    await userEvent.tab();
    await expect(canvasElement.querySelector('[data-after-byline]')).toHaveFocus();
  },
};
export const HandleKeyboardTarget: Story = {
  args: { author: { ...carol, displayName: null, handle: 'c' } },
  play: observe,
};
export const WithAvatar: Story = {
  args: { author: { ...carol, avatar } },
  play: async (context) => {
    await observe(context);
    const link = within(context.canvasElement).getByRole('link', { name: 'Carol @carol' });
    const avatarTarget = link.querySelector<HTMLElement>('[data-slot="avatar"]')!;
    await userEvent.hover(avatarTarget);
    const card = await screen.findByRole('tooltip');
    await expect(card).toHaveTextContent(carol.displayName);
    await expect(card).toHaveTextContent(`@${carol.handle}`);
    await userEvent.unhover(avatarTarget);
    await waitFor(() => expect(card).not.toBeInTheDocument());
    await waitFor(async () => {
      const image = context.canvasElement.querySelector('[data-slot="avatar-image"]');
      await expect(image).toHaveAttribute('src', `/media/${avatar.media}/webp-320`);
      await expect(image).toHaveAttribute('alt', '');
      await expect(image).toHaveAttribute('loading', 'lazy');
    });
  },
};
export const NoAvatar: Story = {
  args: { author: carol, createdAt: '2026-10-01T11:00:00.000Z' },
  play: async (context) => {
    await observe(context);
    await expect(context.canvasElement.querySelector('img')).toBeNull();
    await expect(context.canvasElement.querySelector('[data-slot="avatar-fallback"]')).toHaveTextContent('C');
  },
};
export const IdentityPrivacy: Story = {
  render: () => (
    <main id="thread" className="mx-auto min-w-0 max-w-3xl space-y-6 p-4">
      {privacy.map(({ label, author }) => (
        <section key={label} data-private-case>
          <h2 className="mb-2 font-medium">{label}</h2>
          <Byline author={author} createdAt={createdAt} now={now} />
        </section>
      ))}
      <section data-hidden-case>
        <h2 className="mb-2 font-medium">Author suppressed by the caller</h2>
        <Byline author={{ ...carol, ...poison }} createdAt={createdAt} now={now} showAuthor={false} />
      </section>
      <section data-automated-case>
        <h2 className="mb-2 font-medium">Admitted public automated identity</h2>
        <Byline author={{ ...carol, automated: true, operatorId: poison.operatorId }} createdAt={createdAt} now={now} />
      </section>
    </main>
  ),
  play: async ({ canvasElement }) => {
    for (const [index, row] of [...canvasElement.querySelectorAll('[data-private-case]')].entries()) {
      await expect(within(row.querySelector('p')!).getByText(privacy[index]!.text(), { exact: true })).toBeVisible();
      await expect(row.querySelector('a, img, [title]:not(time)')).toBeNull();
      await expect(row.querySelector('[data-slot="avatar-fallback"] svg')).toBeVisible();
    }
    for (const text of Object.values(poison).filter((value) => typeof value === 'string'))
      await expect(canvasElement.innerHTML).not.toContain(text);
    await expect(canvasElement.innerHTML).not.toContain(poison.avatar.media);
    const hidden = canvasElement.querySelector('[data-hidden-case]')!;
    await expect(hidden.querySelector('a, img, [data-slot="avatar"], [title]:not(time)')).toBeNull();
    await expect(hidden.querySelector('time')).toHaveAttribute('datetime', createdAt);
    await expect(canvasElement.querySelector('[data-automated-case] a')).toHaveAttribute(
      'href',
      `/${getLocale()}/@carol`,
    );
  },
};

const namesakes = [
  { ...carol, displayName: 'Rae Reader', handle: 'rae_east' },
  { ...carol, id: '01a17a3a-20f5-72aa-9f14-f4cc56678189', displayName: 'Rae Reader', handle: 'rae_west' },
  {
    ...carol,
    id: '01a17a3a-20f5-72aa-9f14-f4cc56678190',
    displayName: 'North Pier Press',
    handle: 'northpier',
    kind: 'organization',
  },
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
          compact
          createdAt={createdAt}
          now={now}
          className="py-2"
        />
      ))}
    </main>
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    for (const handle of ['rae_east', 'rae_west']) {
      await expect(view.getByText(`@${handle}`)).toBeVisible();
      await expect(view.getByRole('link', { name: `Rae Reader @${handle}` })).toHaveAttribute(
        'href',
        `/${getLocale()}/@${handle}`,
      );
    }
  },
};
