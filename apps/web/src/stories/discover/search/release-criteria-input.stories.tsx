import { calendarRangeMatches } from '@rezics/filter';
import { GLOBAL, QUESTION } from '../../../features/pages/subject-ratings';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pageReady } from '../../page';

const type = 'wd:Q20631656';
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
    subtype: type,
    q: '作品集',
    platform: platform.id,
    language: 'ja',
    gte: '2024-02',
    lte: '2024-03',
    sort: 'relevance',
  });

function prepareReleases() {
  const release = prepareStoryServerRequests();
  const previous = globalThis.fetch;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const suggestions = url.origin === window.location.origin && url.pathname === '/api/search/suggestions';
    if (suggestions || url.origin === storyKernelOrigin) {
      if (suggestions || url.pathname === '/v1/subjects:suggest') {
        const q = url.searchParams.get('q') ?? '';
        return Response.json({
          ...(suggestions ? { types: { [platform.type]: { ja: 'ゲーム機', en: 'Game platform' } } } : {}),
          subjects: q === platform.id || platform.labels.en.toLowerCase().includes(q.toLowerCase()) ? [platform] : [],
          as_of,
        });
      }
      if (url.pathname === '/v1/subjects:search' && request.method === 'POST') {
        const body = await request.clone().json();
        if (body.representation === 'release-groups-v1') {
          const clauses = body.filter.and ?? [body.filter];
          const range = clauses.find(
            (entry: { statement?: { property: string } }) => entry.statement?.property === 'schema:datePublished',
          )?.statement.range;
          const groups = ['海辺の作品集', '星の作品集'].flatMap((title, index) => {
            if (range && !calendarRangeMatches({ year: 2024, month: index + 2 }, range)) return [];
            if (body.text && !title.includes(body.text)) return [];
            const id = '018f0000-0000-7000-8000-00000000001' + index;
            return [
              {
                kind: 'release',
                id,
                workLink: 'missing',
                release: {
                  id,
                  type,
                  kind: type,
                  labels: { ja: title },
                  summary: { id, type, types: [type], label: null, creativeWork: true, cover: null },
                  figure: {
                    questionId: QUESTION,
                    populationId: GLOBAL,
                    scale: { min: 0, max: 10, displayStep: 1 },
                    count: 0,
                    state: 'insufficient_data',
                    mean: null,
                    score: null,
                  },
                  base: { id, kind: type, kindLabel: { language: 'ja', value: 'リリース' }, url: { id } },
                  facts: { 'schema:datePublished': [{ kind: 'time', year: 2024, month: 2 + index }] },
                },
              },
            ];
          });
          return Response.json({ groups, status: 'ready', next: null, as_of });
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
  title: 'Discover/Search/Release Criteria Input',
  id: 'patterns-search-release-criteria-input',
  parameters: { layout: 'fullscreen' },
  render: () => <PageStory prepareSessionOnEntry visitor="Signed Out" path={path} prepareFixture={prepareReleases} />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const JapaneseReleaseCriteria: Story = {
  globals: { locale: 'ja' },
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(await canvas.findByText(m.search_edit_criteria(), { exact: false, selector: 'summary' }));
  },
};
