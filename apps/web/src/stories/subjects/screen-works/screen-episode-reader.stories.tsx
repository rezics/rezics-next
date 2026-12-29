import { expect, userEvent, within } from 'storybook/test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ScreenEpisodeList } from '../../../features/catalogue/screen-episode-reader/view';
import { ScreenReadingBoundary } from '../../../features/pages/screen-reading-boundary';
import type { ScreenEpisodeEntry, ScreenEpisodeRead } from '../../../features/catalogue/screen-episode-reader/read';

const parentId = '00000000-0000-4000-8000-000000000901';
const contextId = '00000000-0000-4000-8000-000000000906';
const origin = {
  pathname: '/en/subjects/00000000-0000-4000-8000-000000000901/the-observatory',
  searchStr: '?realm=00000000-0000-4000-8000-000000000904',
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
    label: 'The Hill of Small Lights',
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
    label: 'After the Constellations',
    language: 'en',
    typeLabel: { text: 'Episode', lang: 'en' },
    statement: assertion('00000000-0000-4000-8000-000000000913', parentId),
  },
];

const meta = {
  title: 'Subjects/Screen Works/Seasons and Episodes',
  id: 'pages-screen-episode-details',
  component: ScreenEpisodeList,
  args: { locale: 'en', origin },
  render: (args) => {
    const locale = getLocale();
    return (
      <ScreenEpisodeList
        {...args}
        release={bundledRelease}
        locale={locale}
        origin={{ ...args.origin, pathname: args.origin.pathname.replace('/en/', `/${locale}/`) }}
      />
    );
  },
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

export const SeriesWithSpecialAndPartialOrder: Story = {
  args: {
    read: orderedSeriesPage,
  },
};

export const SpoilerChoice: Story = {
  globals: { locale: 'en' },
  args: {
    read: {
      ok: true,
      state: 'ready',
      next: null,
      entries: [
        { ...orderedEntries[1]!, statement: assertion(orderedEntries[1]!.membershipId, parentId, 'SP 1', true) },
        orderedEntries[2]!,
      ],
    },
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
  name: 'Episode list unavailable',
  args: { read: { ok: false, reason: 'unsupported' } },
};

const epilogue = 'The unnumbered epilogue — ' + 'Observatory'.repeat(18);

export const ReturnedSpecial: Story = {
  globals: { locale: 'en' },
  args: {
    origin: {
      ...origin,
      searchStr: `${origin.searchStr}&screenCursor=page-two&screenSelection=${orderedEntries[1]!.membershipId}`,
    },
    read: {
      ...orderedSeriesPage,
      entries: [orderedEntries[1]!, { ...orderedEntries[2]!, label: epilogue }],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const special = canvas.getByRole('link', { name: 'The Observatory Special' }).closest('li')!;
    const last = canvas.getByRole('link', { name: epilogue }).closest('li')!;
    const reason = m.screen_episode_reader_evidence();
    await expect(special).toHaveAttribute('aria-current', 'true');
    await expect(canvas.queryByRole('heading', { level: 4 })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.subject_sources() }));
    const selected = within(special).getByRole('button', { name: m.screen_episode_reader_inspect() });
    await userEvent.click(selected);
    await expect(selected).toHaveAttribute('aria-expanded', 'true');
    await expect(
      within(special).getByRole('heading', { name: `${reason} · SP 1 · The Observatory Special` }),
    ).toBeVisible();
    const other = within(last).getByRole('button', { name: m.screen_episode_reader_inspect() });
    await userEvent.click(other);
    await expect(selected).toHaveAttribute('aria-expanded', 'true');
    selected.focus();
    await userEvent.keyboard('{Enter}');
    await expect(selected).toHaveFocus();
    await expect(selected).toHaveAttribute('aria-expanded', 'false');
    await expect(other).toHaveAttribute('aria-expanded', 'true');
    await expect(within(last).getByRole('heading', { name: `${reason} · ${epilogue}` })).toBeVisible();
    await expect(special).toHaveAttribute('aria-current', 'true');
    await expect(last).not.toHaveAttribute('aria-current');
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};
