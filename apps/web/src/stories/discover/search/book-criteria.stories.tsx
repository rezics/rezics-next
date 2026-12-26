import type { Meta, StoryObj } from '@storybook/react-vite';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { useCallback, useRef } from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory, type PageStoryContext } from '../../page';
import { lanternBooks } from './book-namesakes';
import { searchStoryResults } from './search-results-story';

const as_of = '2026-12-19T00:00:00Z';
const scheme = { id: '018f0000-0000-7000-8000-000000000011', label: 'Themes' };
const setting = { id: '018f0000-0000-7000-8000-000000000012', label: 'Settings' };
const tags = [
  { id: '018f0000-0000-7000-8000-000000000021', label: 'Journeys', schemes: [scheme] },
  { id: '018f0000-0000-7000-8000-000000000022', label: 'Deserts', schemes: [scheme, setting] },
  { id: '018f0000-0000-7000-8000-000000000023', label: 'Friendship', schemes: [scheme] },
];

/** A plain title finds two namesakes. Combined filters reach a terminal empty page. */
function prepareBooks() {
  const release = prepareStoryServerRequests();
  const previous = globalThis.fetch;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input instanceof Request ? input.clone() : input, init);
    const url = new URL(request.url);
    if (
      url.origin === location.origin &&
      url.pathname === '/api/search/suggestions' &&
      url.searchParams.has('digest')
    ) {
      const concept = tags.find(({ id }) => id === url.searchParams.get('concept'));
      if (concept) return Response.json({ status: 'ready', ...concept });
      const query = url.searchParams.get('q')?.toLowerCase() ?? '';
      const subjects = tags
        .filter(({ label }) => label.toLowerCase().includes(query))
        .map(({ id, label }) => ({
          id,
          type: 'skos:Concept',
          labels: { en: label },
          summary: null,
        }));
      return Response.json({ subjects, as_of, types: { 'skos:Concept': { en: 'Tag' } } });
    }
    if (url.origin === storyKernelOrigin) {
      const item = [...tags, scheme, setting].find(({ id }) => url.pathname === '/v1/subjects/' + id);
      if (item)
        return Response.json({ subject: { id: item.id, labels: { en: item.label }, context: PAGE_GLOBAL_CONTEXT } });
      if (url.pathname === '/v1/subjects:search' && request.method === 'POST') {
        const body = await request.clone().json();
        if (body.text === 'The Lantern Ferry' && !body.representation) {
          return Response.json({
            subjects: lanternBooks.map(({ id, type, labels, facts }) => ({
              id,
              type,
              labels,
              facts,
              summary: {
                id,
                type,
                types: [type],
                creativeWork: true,
                label: { language: 'en', value: labels.en },
                cover: null,
              },
            })),
            next: null,
            as_of,
          });
        }
        if (body.representation === 'discovery-v1') {
          return Response.json({
            as_of,
            hits: [],
            next: null,
            kinds: { values: [], next: null },
            applicability: { type: 'all', statement: 'all' },
          });
        }
      }
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    release();
  };
}

const meta = {
  title: 'Discover/Search/Book Criteria',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Open Length & tags or choose Edit search in Search options. Enter 1000000 or paste 100 万字 in the character minimum. Try Journeys, Friendship and Deserts. The last tag has two schemes. Combined filters return a completed empty page so each constraint can be removed independently.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Namesakes: Story = {
  render: () => (
    <PageStory
      prepareSessionOnEntry
      visitor="Signed Out"
      path="/search?q=The+Lantern+Ferry&type=schema%3ABook"
      prepareFixture={prepareBooks}
    />
  ),
  play: async ({ canvasElement, userEvent }) => {
    const page = within(await searchStoryResults(canvasElement));
    await page.findByRole('button', { name: (name) => name.includes(m.search_book_length_tags()) });
    const options = page.getByText(m.search_context_about(), { selector: 'summary' });
    const feed = await page.findByText(m.feeds_search_save(), { selector: 'a' });
    await expect(feed).not.toBeVisible();
    await userEvent.click(options);
    await expect(feed).toBeVisible();
    const href = feed.getAttribute('href')!;
    const returnTo = new URL(href, location.origin).searchParams.get('return_to')!;
    const search = new URL(returnTo, location.origin);
    await expect(search.searchParams.get('q')).toBe('The Lantern Ferry');
    await expect(search.searchParams.get('type')).toBe('schema:Book');
    await expect(page.getByRole('button', { name: m.search_edit_criteria() })).toBeVisible();
    await expect(page.getByText(m.search_analysis())).toBeVisible();
    await userEvent.click(options);
  },
};

export const TitleAndTags: Story = {
  render: () => (
    <PageStory
      prepareSessionOnEntry
      visitor="Signed Out"
      path="/search?q=Prince&type=schema%3ABook"
      prepareFixture={prepareBooks}
    />
  ),
};

const visits = new WeakMap<HTMLDivElement, PageStoryContext>();
const selected = new URLSearchParams({
  q: 'Prince',
  type: 'schema:Book',
  language: 'en',
  filter: JSON.stringify({ saved: 'book/before-2000' }),
  'r.rezics:characterCount': JSON.stringify({ type: 'quantity', unit: '1', gte: '1000000' }),
  'r.rezics:chapterCount': JSON.stringify({ type: 'quantity', unit: '1', gte: '100' }),
  condition: JSON.stringify({
    and: [
      { statement: { property: 'schema:keywords', in: [tags[0]!.id], concept: { scheme: scheme.id } } },
      { not: { statement: { property: 'schema:keywords', in: [tags[1]!.id], concept: { scheme: setting.id } } } },
    ],
  }),
});
function EmptyVisit() {
  const host = useRef<HTMLDivElement>(null);
  const onReady = useCallback((visit: PageStoryContext) => {
    const element = host.current;
    if (!element) return;
    visits.set(element, visit);
    return () => {
      visits.delete(element);
    };
  }, []);
  return (
    <div ref={host} data-book-search-visit>
      <PageStory
        prepareSessionOnEntry
        visitor="Signed Out"
        prepareFixture={prepareBooks}
        path={'/search?' + selected}
        onReady={onReady}
      />
    </div>
  );
}

export const RemoveOne: Story = {
  render: () => <EmptyVisit />,
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: m.search_no_results() });
    const { router } = visits.get(canvasElement.querySelector<HTMLDivElement>('[data-book-search-visit]')!)!;
    const original = router.state.location.publicHref;
    const excluded = m.search_book_tag_excluded({ tag: 'Deserts · Settings' });
    await userEvent.click(await canvas.findByText(excluded));
    await waitFor(() => expect(router.state.location.publicHref).not.toBe(original));
    const remaining = new URL(router.state.location.publicHref, location.origin).searchParams;
    for (const key of ['q', 'type', 'language', 'filter', 'r.rezics:chapterCount', 'r.rezics:characterCount'])
      await expect(remaining.get(key)).toBe(selected.get(key));
    await expect(JSON.parse(remaining.get('condition')!)).toEqual(JSON.parse(selected.get('condition')!).and[0]);
    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(original));
    await expect(await canvas.findByText(excluded)).toBeVisible();
  },
};
