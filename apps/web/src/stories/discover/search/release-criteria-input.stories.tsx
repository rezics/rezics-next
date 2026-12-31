import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pageReady, type PageStoryContext } from '../../page';
import { prepareGameShowcase } from '../../../kernel/fake/game-showcase';
import { gameReleaseType, prepareReleaseSearch } from '../../../kernel/fake/release-search';
import { game, gameReleases } from '../../../kernel/fixtures/game-showcase';
import { subjectHref } from '../../../subject/subject-href';

const platform = {
  id: '018f0000-0000-7000-8000-000000000002',
  type: 'schema:GamePlatform',
  labels: { en: 'Nintendo Switch' },
  summary: null,
};
const as_of = '2026-11-04T00:00:00Z';
const path =
  '/search/releases?' +
  new URLSearchParams({
    subtype: gameReleaseType,
    q: '作品集',
    platform: platform.id,
    language: 'ja',
    gte: '2024-02',
    lte: '2024-03',
    sort: 'relevance',
  });

function prepareReleases() {
  const release = prepareStoryServerRequests();
  const reset = prepareReleaseSearch({ kind: 'criteria', platform: platform.id });
  const previous = globalThis.fetch;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const suggestions = url.origin === window.location.origin && url.pathname === '/api/search/suggestions';
    if (suggestions || (url.origin === storyKernelOrigin && url.pathname === '/v1/subjects:suggest')) {
      const q = url.searchParams.get('q') ?? '';
      return Response.json({
        ...(suggestions ? { types: { [platform.type]: { ja: 'ゲーム機', en: 'Game platform' } } } : {}),
        subjects: q === platform.id || platform.labels.en.toLowerCase().includes(q.toLowerCase()) ? [platform] : [],
        as_of,
      });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    reset();
    release();
  };
}

const meta = {
  title: 'Discover/Search/Release Criteria Input',
  id: 'patterns-search-release-criteria-input',
  parameters: { layout: 'fullscreen' },
  render: () => <PageStory prepareSessionOnEntry path={path} prepareFixture={prepareReleases} />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const JapaneseReleaseCriteria: Story = {
  globals: { locale: 'ja' },
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: '海辺の作品集' });
    expect(canvas.getByRole('link', { name: '星の作品集' })).toBeVisible();
    expect(canvas.queryByText(m.release_search_related_releases())).toBeNull();
    await userEvent.click(await canvas.findByText(m.search_edit_criteria(), { exact: false, selector: 'summary' }));
  },
};

const groupPath =
  '/search/releases?' +
  new URLSearchParams({
    subtype: gameReleaseType,
    q: game.label,
    language: 'en',
    gte: '2023-10',
    lte: '2025-05',
    sort: 'relevance',
  });

function prepareGroup() {
  const resetGame = prepareGameShowcase('rich');
  const resetSearch = prepareReleaseSearch({ kind: 'harbour' });
  return () => {
    resetSearch();
    resetGame();
  };
}

let visit: PageStoryContext | undefined;
function rememberVisit(current: PageStoryContext) {
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}

export const GroupedReleases: Story = {
  globals: { locale: 'en' },
  render: () => (
    <PageStory prepareSessionOnEntry path={groupPath} prepareFixture={prepareGroup} onReady={rememberVisit} />
  ),
};

export const GroupedReleaseReturn: Story = {
  ...GroupedReleases,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const group = () => canvas.findByText(m.release_search_related_releases(), { selector: 'summary' });
    const summary = await group();
    const { router } = visit!;
    const origin = router.state.location.publicHref;
    const href = (id: string, label: string) => subjectHref({ id, label }, 'en').href;
    expect(canvas.getByRole('link', { name: game.label })).toHaveAttribute('href', href(game.id, game.label));
    await userEvent.click(summary);
    const children = within(summary.closest('details')!);
    const choice = (index: number, date: string) => {
      const release = gameReleases[index]!;
      const label = release.labels.en!;
      const link = children.getByRole('link', { name: label });
      expect(link).toHaveAttribute('href', href(release.id, label));
      expect(link.closest('li')).toHaveTextContent(date);
      return link;
    };
    choice(0, 'October 12, 2023');
    choice(2, 'August 2024');
    const page = (page: number) => ({
      name: (name: string) => name.includes(m.library_window_number({ page })) && name.includes(game.label),
    });
    await userEvent.click(children.getByRole('button', page(2)));
    const retry = await children.findByRole('button', { name: m.search_facet_retry() });
    choice(0, 'October 12, 2023');
    await userEvent.click(retry);
    await waitFor(() => expect(choice(1, 'May 23, 2025')).toBeVisible());
    await userEvent.click(children.getByRole('button', page(1)));
    const reissue = choice(3, 'February 20, 2025');
    const target = reissue.getAttribute('href');
    await userEvent.click(reissue);
    await waitFor(() => {
      expect(router.state.location.publicHref).toBe(target);
      expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(gameReleases[3]!.labels.en!);
      expect(context.canvasElement).toHaveTextContent('February 20, 2025');
    });
    router.history.back();
    const returned = await group();
    expect(router.state.location.publicHref).toBe(origin);
    expect(returned.closest('details')).not.toHaveAttribute('open');
  },
};
