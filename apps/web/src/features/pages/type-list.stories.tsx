import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { PatternStory } from '../../stories/page';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { PageData } from './data';
import { TypeList } from './type-list';
import { TypeListPage } from './type-list-page';
import { subjectPageMessages } from './route-support';

const document: CompositionDocument = {
  root: { props: {} },
  content: [
    {
      type: 'TypeList',
      props: {
        id: 'selected-books',
        types: ['schema:Book'],
        sort: 'name',
        limit: 5,
        title: {
          de: 'Lange Bücher',
          en: 'Long books',
          es: 'Libros largos',
          fr: 'Livres longs',
          ja: '長い本',
          ko: '긴 책',
          'zh-Hans': '长篇书籍',
          'zh-Hant': '長篇書籍',
        },
        filter: { statement: { property: 'schema:wordCount', range: { gte: 80000, unit: '1' } } },
      },
    },
  ],
};
const target = { route: '/selected-books' };
const node = 'selected-books';
const first = {
  id: '018f0000-0000-7000-8000-00a000000001',
  type: 'schema:Book',
  labels: { en: 'The Crossing' },
  summary: null,
};
const last = { ...first, id: '018f0000-0000-7000-8000-00a000000002', labels: { en: 'White Teeth' } };
const previewRows = [
  { ...first, facts: { 'schema:datePublished': [{ kind: 'time', year: 1994 }] } },
  {
    ...first,
    id: '018f0000-0000-7000-8000-00a000000006',
    facts: { 'schema:datePublished': [{ kind: 'time', year: 2015 }] },
  },
  ...['The Left Hand of Darkness', 'The Long Way to a Small, Angry Planet', 'The Name of the Rose'].map(
    (title, index) => ({
      ...first,
      id: `018f0000-0000-7000-8000-00a00000000${index + 3}`,
      labels: { en: title },
    }),
  ),
];

function State({ state }: { state: 'preview' | 'continued' | 'sparse' | 'unavailable' }) {
  const continuation = state === 'continued' || state === 'sparse' ? { node, cursor: 'native-page-two' } : undefined;
  const plan = planReads(platformRegistry, document, { subject: null, ...(continuation ? { continuation } : {}) });
  const page = {
    subject: null,
    profile: 'sha256:story',
    template: { scope: 'route' as const, key: target.route },
    document,
    reads: {
      [plan.nodes[node]!]:
        state === 'unavailable'
          ? { status: 503, body: { code: 'index_not_ready' } }
          : {
              status: 200,
              body: {
                subjects: state === 'continued' ? [last] : state === 'sparse' ? [] : previewRows,
                next: state === 'continued' ? null : state === 'sparse' ? 'native-page-three' : 'native-page-two',
                as_of: '2026-10-31T00:00:00.000Z',
              },
            },
    },
    ...(continuation ? { continuation } : {}),
  };
  return (
    <PatternStory>
      <main className="mx-auto max-w-5xl p-6">
        {state === 'preview' ? (
          <PageData {...page} locale={getLocale()} listTarget={target} messages={subjectPageMessages()}>
            <TypeList {...document.content[0]!.props} />
          </PageData>
        ) : (
          <TypeListPage
            page={page}
            target={target}
            node={node}
            locale={getLocale()}
            {...(continuation && { cursor: continuation.cursor })}
          />
        )}
      </main>
    </PatternStory>
  );
}

const meta = {
  title: 'Lists/Type Lists/Configured Preview and Continuation',
  tags: ['api-owner'],
  id: 'discovery-browse-lists-configured-type-list',
  component: State,
  parameters: {
    docs: {
      description: {
        component:
          'The configured Type List renders prepared native search windows using the same preview and continuation components as composed pages and Zones. Each supplied card mounts once across viewport changes.',
      },
    },
  },
} satisfies Meta<typeof State>;
export default meta;
type Story = StoryObj<typeof meta>;

export const FilteredPreview: Story = {
  args: { state: 'preview' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const list = await view.findByRole('list');
    const rows = within(list).getAllByRole('listitem');
    await expect(rows).toHaveLength(previewRows.length);
    for (const [index, entry] of previewRows.entries()) {
      await expect(within(rows[index]!).getByRole('heading')).toHaveTextContent(entry.labels.en);
    }
    await expect(rows[0]).toHaveTextContent('1994');
    await expect(rows[1]).toHaveTextContent('2015');
    const more = await view.findByRole('link', { name: m.library_next_page() });
    const url = new URL(more.getAttribute('href')!, 'https://rezics.com');
    await expect(url.pathname.endsWith('/search/list')).toBe(true);
    await expect(JSON.parse(url.searchParams.get('page')!)).toEqual(target);
    await expect(url.searchParams.get('list')).toBe(node);
    await expect(url.searchParams.get('cursor')).toBe('native-page-two');
    await expect(within(view.getByRole('heading', { level: 2 })).getByRole('link')).toHaveAttribute(
      'href',
      url.pathname + '?' + new URLSearchParams({ list: node, page: JSON.stringify(target) }),
    );
  },
};

export const ContinuedFullList: Story = {
  args: { state: 'continued' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const heading = await view.findByRole('heading', { level: 1 });
    const region = view.getByRole('region', { name: heading.textContent ?? '' });
    await expect(region).toHaveAttribute('data-slot', 'type-list');
    await expect(region).toHaveAttribute('tabindex', '-1');
    await view.findByRole('link', { name: /White Teeth/ });
    await expect(view.queryByRole('link', { name: m.library_next_page() })).toBeNull();
  },
};

export const Unavailable: Story = {
  args: { state: 'unavailable' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByRole('alert');
    await view.findByRole('link', { name: m.subject_section_retry() });
    await expect(view.queryByText(m.search_no_results())).toBeNull();
  },
};

export const SparseContinuation: Story = {
  args: { state: 'sparse' },
  beforeEach: () => {
    const previous = globalThis.fetch;
    const fixture = (async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      if (url.origin === storyKernelOrigin && url.pathname === '/v1/pages:read') {
        const body = await (input instanceof Request ? input.clone() : new Request(input, init)).json();
        if (
          body.target?.route === target.route &&
          body.continuation?.node === node &&
          body.continuation.cursor === 'native-page-three'
        ) {
          const plan = planReads(platformRegistry, document, { subject: null, continuation: body.continuation });
          return Response.json({
            template: { scope: 'route', key: target.route },
            profile: 'sha256:story',
            document,
            continuation: body.continuation,
            reads: {
              [plan.nodes[node]!]: {
                status: 200,
                body: { subjects: [last], next: null, as_of: '2026-10-31T00:00:00.000Z' },
              },
            },
          });
        }
      }
      return previous(input, init);
    }) as typeof fetch;
    globalThis.fetch = fixture;
    return () => {
      if (globalThis.fetch === fixture) globalThis.fetch = previous;
    };
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('heading', { name: last.labels.en }, { timeout: 4000 })).toBeVisible();
    await expect(view.queryByText(m.search_no_results())).toBeNull();
    await expect(view.queryByRole('link', { name: m.library_next_page() })).toBeNull();
  },
};
