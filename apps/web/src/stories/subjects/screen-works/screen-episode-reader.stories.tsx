import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ScreenEpisodeList } from '../../../features/catalogue/screen-episode-reader/view';
import { ScreenReadingBoundary } from '../../../features/pages/data';
import type { ScreenEpisodeEntry, ScreenEpisodeRead } from '../../../features/catalogue/screen-episode-reader/read';

const parentId = '00000000-0000-4000-8000-000000000901';
const contextId = '00000000-0000-4000-8000-000000000906';
const origin = {
  pathname: '/en/subjects/00000000-0000-4000-8000-000000000901/the-observatory',
  searchStr: '?screenCursor=page-two&realm=00000000-0000-4000-8000-000000000904',
};

function assertion(id: string, parent: string, position?: string, spoiler = false) {
  return {
    id,
    rank: 'normal',
    property: { id: 'schema:isPartOf', data_type: 'wikibase-item' },
    value: { type: 'value', content: parent },
    qualifiers: [
      ...(position
        ? [{ property: { id: 'schema:position', data_type: 'string' }, value: { type: 'value', content: position } }]
        : []),
      ...(spoiler
        ? [
            {
              property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
              value: { type: 'value', content: { amount: '+2', unit: '1' } },
            },
          ]
        : []),
    ],
    references: [
      {
        parts: [
          {
            property: { id: 'schema:url', data_type: 'url' },
            value: { type: 'value', content: 'https://example.invalid/source' },
          },
        ],
        hash: 'reference-hash',
      },
    ],
    rezics: { release: 'screen-release', revision: 1 },
  } as NonNullable<ScreenEpisodeEntry['statement']>;
}

const orderedEntries: ScreenEpisodeEntry[] = [
  {
    membershipId: '00000000-0000-4000-8000-000000000911',
    holderId: '00000000-0000-4000-8000-000000000902',
    parentId,
    context: contextId,
    id: '00000000-0000-4000-8000-000000000902',
    type: 'schema:TVSeason',
    label: 'Season One',
    language: 'en',
    typeLabel: { text: 'TV season', lang: 'en' },
    position: '1',
    statement: assertion('00000000-0000-4000-8000-000000000911', parentId, '1'),
  },
  {
    membershipId: '00000000-0000-4000-8000-000000000912',
    holderId: '00000000-0000-4000-8000-000000000903',
    parentId,
    context: contextId,
    id: '00000000-0000-4000-8000-000000000903',
    type: 'schema:Episode',
    label: 'The Observatory Special',
    language: 'en',
    typeLabel: { text: 'Episode', lang: 'en' },
    position: 'SP 1',
    statement: assertion('00000000-0000-4000-8000-000000000912', parentId, 'SP 1'),
  },
  {
    membershipId: '00000000-0000-4000-8000-000000000913',
    holderId: '00000000-0000-4000-8000-000000000905',
    parentId,
    context: contextId,
    id: '00000000-0000-4000-8000-000000000905',
    type: 'schema:Episode',
    label: 'The Unnumbered Episode',
    language: 'en',
    typeLabel: { text: 'Episode', lang: 'en' },
    statement: assertion('00000000-0000-4000-8000-000000000913', parentId),
  },
];

const meta = {
  title: 'Subjects/Screen Works/Screen Episode Reader',
  id: 'pages-screen-episode-reader',
  component: ScreenEpisodeList,
  args: { locale: 'en', origin },
  decorators: [
    (Story) => (
      <ScreenReadingBoundary>
        <Story />
      </ScreenReadingBoundary>
    ),
  ],
} satisfies Meta<typeof ScreenEpisodeList>;

export default meta;
type Story = StoryObj<typeof meta>;

const orderedSeriesPage: ScreenEpisodeRead = {
  ok: true,
  state: 'ready',
  next: null,
  entries: orderedEntries,
};

export const SeriesWithSpecialAndPartialOrder: Story = { args: { read: orderedSeriesPage } };

export const SpoilerChoice: Story = {
  globals: { locale: 'en' },
  args: {
    read: {
      ok: true,
      state: 'ready',
      next: null,
      entries: [
        { ...orderedEntries[1]!, statement: assertion(orderedEntries[1]!.membershipId, parentId, 'SP 1', true) },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: m.subject_spoiler_show() });
    const title = 'The Observatory Special';
    await expect(canvas.queryByRole('link', { name: title })).toBeNull();
    toggle.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('link', { name: title })).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="spoiler-blur-content"]')).toHaveFocus();
    await expect(canvasElement.querySelector('[data-slot="spoiler-blur-toggle"]')).toBeNull();
    const inspect = canvas.getByRole('button', { name: m.screen_episode_reader_inspect() });
    await userEvent.click(inspect);
    await expect(inspect).toHaveAccessibleName(m.screen_episode_reader_hide_evidence());
    await userEvent.click(inspect);
    await expect(inspect).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.getByRole('link', { name: title })).toBeVisible();
  },
};

export const WithheldAndContinued: Story = {
  args: {
    read: {
      ...orderedSeriesPage,
      state: 'withheld',
      next: 'opaque-next-page',
      entries: orderedSeriesPage.entries.slice(1, 2),
    },
  },
};

export const UnsupportedMembershipStream: Story = {
  args: { read: { ok: false, reason: 'unsupported' } },
};

export const ReturnedSpecial: Story = {
  globals: { locale: 'en' },
  args: {
    origin: { ...origin, searchStr: `${origin.searchStr}&screenSelection=${orderedEntries[1]!.membershipId}` },
    read: {
      ...orderedSeriesPage,
      entries: [
        orderedEntries[1]!,
        { ...orderedEntries[2]!, label: 'The unnumbered epilogue — ' + 'Observatory'.repeat(18) },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const selected = canvas.getByRole('button', { name: m.screen_episode_reader_hide_evidence() });
    selected.focus();
    await userEvent.keyboard('{Enter}');
    await expect(selected).toHaveFocus();
    await expect(selected).toHaveAttribute('aria-expanded', 'false');
    const other = canvas.getAllByRole('button', { name: m.screen_episode_reader_inspect() })[1]!;
    await userEvent.click(other);
    await expect(other).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByText('SP 1')).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};
