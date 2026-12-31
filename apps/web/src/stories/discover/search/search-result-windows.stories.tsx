import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { useCallback } from 'react';
import {
  fixtureCursor,
  fixtureWindowTitle,
  watchFixtureWindow,
  type FixtureWindowRead,
} from '../../../kernel/fake/collection-search-window';
import {
  holdSearchResultWindow,
  searchWindowFinal,
  searchWindowGap,
  searchWindowKey,
  searchWindowPath,
  type SearchWindowDataset,
} from '../../../kernel/fake/search-result-windows';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { searchStoryResults, searchPageAction } from './search-results-story';

type StoryArgs = {
  dataset: SearchWindowDataset;
  onResultsRead: (read: FixtureWindowRead) => void;
};

function SearchWindow({ dataset, onResultsRead, offset = 0 }: StoryArgs & { offset?: number }) {
  const key = searchWindowKey(dataset);
  const prepareFixture = useCallback(() => watchFixtureWindow(key, onResultsRead), [key, onResultsRead]);
  return <PageStory visitor="Signed Out" path={searchWindowPath(dataset, offset)} prepareFixture={prepareFixture} />;
}

const meta = {
  title: 'Discover/Search/Result Windows',
  id: 'pages-discovery-search-result-windows',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Search results page reads fictional work summaries through the discovery endpoint. Controls choose the source size. Actions reports each native-shaped result request and its returned window.',
      },
    },
  },
  args: { dataset: 'sample', onResultsRead: fn<StoryArgs['onResultsRead']>() },
  argTypes: {
    dataset: {
      description: 'The source addressed by the search.',
      options: ['sample', 'hundreds', 'thousands'],
      control: 'select',
    },
    onResultsRead: { control: false },
  },
  render: (args) => <SearchWindow {...args} />,
} satisfies Meta<StoryArgs>;
export default meta;
type Story = StoryObj<typeof meta>;

const firstWindow: NonNullable<Story['play']> = async ({ args, canvasElement }) => {
  const region = await searchStoryResults(canvasElement);
  const small = args.dataset === 'sample';
  await expectWindow(args, region, 0, small ? 4 : 10, small ? null : 10);
  if (small) {
    const title = within(region).getByRole('heading', { name: fixtureWindowTitle(3) });
    expect(title.scrollHeight).toBeLessThanOrEqual(title.clientHeight);
  }
};

export const Sample: Story = { play: firstWindow };
export const RegionalArchive: Story = { args: { dataset: 'thousands' }, play: firstWindow };
export const PartialFinalWindow: Story = {
  args: { dataset: 'thousands' },
  parameters: { controls: { exclude: ['dataset'] } },
  render: (args) => <SearchWindow {...args} offset={searchWindowFinal} />,
  play: async ({ args, canvasElement }) => {
    const region = await searchStoryResults(canvasElement);
    const canvas = within(region);
    await canvas.findByRole('link', { name: fixtureWindowTitle(2426) });
    await expectWindow(args, region, searchWindowFinal, 7, null);
    await expect(canvas.queryByRole('link', searchPageAction(m.search_window_next()))).toBeNull();
  },
};

export const TemporarilyEmptyWindow: Story = {
  args: { dataset: 'sparse' },
  parameters: { controls: { exclude: ['dataset'] } },
  render: (args) => <SearchWindow {...args} offset={searchWindowGap} />,
  play: async ({ args, canvasElement }) => {
    const region = await searchStoryResults(canvasElement);
    await expect(within(region).findByText(m.search_recovery_sparse())).resolves.toBeVisible();
    await expectWindow(args, region, searchWindowGap, 0, 2 * searchWindowGap);
    await expect(within(region).getByRole('link', { name: m.discovery_restart_action() })).toBeVisible();
    await expect(within(region).queryByRole('link', searchPageAction(m.search_window_first()))).toBeNull();
    await expect(within(region).queryByRole('link', searchPageAction(m.search_window_next()))).toBeNull();
  },
};

async function expectWindow(args: StoryArgs, region: HTMLElement, start: number, count: number, next: number | null) {
  const key = searchWindowKey(args.dataset);
  await waitFor(() => {
    expect(args.onResultsRead).toHaveBeenLastCalledWith({
      method: 'POST',
      path: '/v1/subjects:search',
      cursor: start ? fixtureCursor(key, start) : null,
      limit: 10,
      returned: count,
      next: next === null ? null : fixtureCursor(key, next),
    });
    expect(region.querySelectorAll('[data-slot="discovery-results"] > li')).toHaveLength(count);
    if (count) expect(within(region).getByRole('link', { name: fixtureWindowTitle(start) })).toBeVisible();
  });
  const root = region.ownerDocument.documentElement;
  expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth);
}

export const WindowNavigation: Story = {
  tags: ['!dev'],
  args: { dataset: 'hundreds' },
  play: async ({ args, canvasElement }) => {
    const region = await searchStoryResults(canvasElement);
    const canvas = within(region);
    const page = within(canvasElement);
    const progress = { name: m.route_loading_page() };
    const title = { exact: true, selector: '[data-content-item-slot="title"]' };
    await expectWindow(args, region, 0, 10, 10);
    for (const start of [10, 20]) {
      const more = canvas.getByRole('link', searchPageAction(m.search_window_next()));
      more.focus();
      await expect(more).toHaveFocus();
      const release = holdSearchResultWindow(fixtureCursor(searchWindowKey(args.dataset), start));
      try {
        await expect(page.queryByRole('progressbar', progress)).toBeNull();
        await userEvent.keyboard('{Enter}');
        await expect(await page.findByRole('progressbar', progress)).toBeVisible();
        await expect(canvas.getByText(fixtureWindowTitle(start - 10), title)).toBeVisible();
        await expect(canvas.queryByText(fixtureWindowTitle(start), title)).toBeNull();
      } finally {
        release();
      }
      await expectWindow(args, region, start, 10, start + 10);
      await waitFor(() => expect(region.querySelector('[data-search-results]')).toHaveFocus());
      const first = canvas.queryByRole('link', searchPageAction(m.search_window_first()));
      if (start === 10) await expect(first).toBeNull();
      else await expect(first).toBeVisible();
      await expect(page.queryByRole('progressbar', progress)).toBeNull();
      await expect(canvas.queryByRole('link', { name: fixtureWindowTitle(start - 10) })).toBeNull();
    }
    const previous = canvas.getByRole('link', searchPageAction(m.search_window_previous()));
    await userEvent.click(previous);
    await waitFor(() => expect(canvas.getByRole('link', { name: fixtureWindowTitle(10) })).toBeVisible());
    expect(region.querySelectorAll('[data-slot="discovery-results"] > li')).toHaveLength(10);
  },
};
