import { useMemo, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { SubjectRead } from '@rezics/client';
import { candidateContext } from '../../../features/catalogue/candidate-context';
import {
  mergeGraphPage,
  type GraphPage,
  type GraphBrowserRouteState,
  type GraphRead,
} from '../../../features/pages/graph-browser';
import { verifySelection, type GraphReview } from '../../../features/pages/graph-browser/evidence';
import { GraphBrowserPage, type GraphBrowserTransport } from '../../../features/pages/graph-browser/view';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const anchor = '00000000-0000-4000-8000-00000000a001';
const neighbour = '00000000-0000-4000-8000-00000000a002';
const second = '00000000-0000-4000-8000-00000000a003';
const continued = '00000000-0000-4000-8000-00000000a004';
const statement = '00000000-0000-4000-8000-00000000e001';
const secondStatement = '00000000-0000-4000-8000-00000000e002';
const property = 'wdt:P737';

type StoryState =
  | 'branch'
  | 'expired'
  | 'relations'
  | 'long'
  | 'edge'
  | 'sparse'
  | 'pending'
  | 'failure'
  | 'returned'
  | 'review'
  | 'changed'
  | 'retry';

function reviewing(state: StoryState) {
  return state === 'review' || state === 'changed' || state === 'retry';
}

const relatedBooks = [
  ['00000000-0000-4000-8000-00000000a005', 'A Winter Crossing'],
  ['00000000-0000-4000-8000-00000000a006', 'Saltwater Maps'],
  ['00000000-0000-4000-8000-00000000a007', 'An Autumn Tide'],
  ['00000000-0000-4000-8000-00000000a008', 'Winter Letters'],
] as const;

type StoryQuery = Parameters<GraphBrowserTransport['read']>[0];
type GraphSuccess = Extract<GraphRead, { ok: true }>;

const longLabels = {
  en: 'The atlas of remembered journeys, revised and expanded with correspondence from the northern islands',
  de: 'Der Atlas der erinnerten Reisen mit überarbeiteten Aufzeichnungen und Briefen von den nördlichen Inseln',
  es: 'El atlas de los viajes recordados, revisado y ampliado con correspondencia de las islas del norte',
  fr: 'L’atlas des voyages remémorés, révisé et augmenté de la correspondance des îles du Nord',
  ja: '北の島々から届いた手紙と旅の記憶を集めた地図帳・増補改訂版「海を越えて受け継がれる物語」',
  ko: '북쪽 섬에서 도착한 편지와 여행의 기억을 모은 지도책 증보 개정판: 바다를 건너 이어지는 이야기',
  'zh-Hans': '记忆中的旅程地图集：收录北方群岛来信与跨越海洋的故事之增订修订版',
  'zh-Hant': '記憶中的旅程地圖集：收錄北方群島來信與跨越海洋的故事之增訂修訂版',
};

function subject(id: string, label: string): SubjectRead {
  return {
    subject: {
      id,
      type: 'schema:Book',
      revision: 1,
      release: 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      context: candidateContext,
      labels: { en: label },
      descriptions: { en: 'A coastal novel told through letters between two island keepers.' },
      aliases: {},
      statements: {},
      resolution: {},
      relationCounts: {},
      sourceRecords: [],
    },
    account: null,
    related: {},
    summary: null,
  };
}

/** Illustrative contract-shaped responses; these are not recorded native evidence. */
function reading(query: StoryQuery = {}, state: StoryState = 'relations', locale = 'en'): GraphSuccess {
  const long = state === 'long';
  const labelOf = (id: string) =>
    id === continued
      ? 'The Last Island Post'
      : id === anchor
        ? 'Letters from the Inland Sea'
        : id === neighbour
          ? long
            ? longLabels[locale as keyof typeof longLabels]
            : 'The Lighthouse Keeper'
          : (relatedBooks.find(([key]) => key === id)?.[1] ?? 'A Winter Crossing');
  const selectedEdge = query.edge
    ? { from: query.from!, property: query.edgeProperty!, to: query.to!, statement: query.edge }
    : undefined;
  const detailId = query.node ?? selectedEdge?.from;
  const detailStatement: NonNullable<GraphSuccess['detail']>['statement'] = selectedEdge
    ? {
        id: selectedEdge.statement,
        property: { id: selectedEdge.property, data_type: 'wikibase-item' },
        value: { type: 'value' as const, content: selectedEdge.to },
        rank: 'normal' as const,
        rezics: { release: 'sha256:' + 'b'.repeat(64), revision: 1 },
        qualifiers: [
          {
            property: { id: 'schema:description', data_type: 'string' },
            value: {
              type: 'value' as const,
              content: 'The author cited the keeper’s letters in the 1932 preface.',
            },
          },
        ],
        references: [
          {
            hash: '1'.repeat(64),
            parts: [
              {
                property: { id: 'schema:url', data_type: 'url' },
                value: { type: 'value' as const, content: 'https://example.org/illustrative-correspondence' },
              },
            ],
          },
        ],
      }
    : undefined;
  const detailSubject = detailId ? subject(detailId, labelOf(detailId)) : undefined;
  if (detailSubject && detailId === continued)
    detailSubject.subject.descriptions = {
      en: 'A mail carrier recalls the last crossing before the island post office closed.',
    };
  if (detailSubject && detailStatement) detailSubject.subject.statements[property] = [detailStatement];
  const sparse = state === 'sparse' && query.expansion?.cursor !== 'second-page';
  const empty = query.property === 'wdt:P101';
  const incoming = { from: second, property, to: anchor, statement: '00000000-0000-4000-8000-00000000e003' };
  const outgoing = { from: anchor, property, to: neighbour, statement };
  const edges =
    sparse || empty
      ? []
      : [
          ...(query.direction === 'in' ? [] : [outgoing]),
          ...(query.depth === 1 ? [] : [{ from: neighbour, property, to: second, statement: secondStatement }]),
          ...(query.direction === 'out' ? [] : [incoming]),
        ];
  if (reviewing(state) && !empty && query.direction !== 'in') {
    for (const [i, [to]] of relatedBooks.entries())
      edges.push({
        from: anchor,
        property,
        to,
        statement: '00000000-0000-4000-8000-00000000e00' + (5 + i),
      });
  }
  const nodeIds = new Set([anchor, ...edges.flatMap(({ from, to }) => [from, to])]);
  const node = (id: string) => ({
    id,
    type: 'schema:Book',
    label: labelOf(id),
    summary: { id, type: 'schema:Book', label: null },
  });
  const branching = state === 'branch' || state === 'expired' || reviewing(state);
  let graph: GraphPage = {
    nodes: [...nodeIds].map(node),
    edges,
    truncated: [],
  };
  if (!empty && query.direction !== 'in' && (branching || !query.expansion))
    graph.truncated.push({ node: anchor, property, direction: 'out', cursor: 'illustrative-native-page-cursor' });
  if (sparse && query.expansion)
    graph.truncated.push({ node: anchor, property, direction: 'out', cursor: 'second-page' });
  if (!empty && branching && query.direction !== 'out')
    graph.truncated.push({ node: anchor, property, direction: 'in', cursor: 'illustrative-incoming-cursor' });
  const branch = query.expansion;
  if (branch && branching) {
    const outgoing = branch.direction === 'out';
    graph = mergeGraphPage(
      graph,
      {
        nodes: outgoing ? [node(continued)] : [],
        edges: outgoing
          ? [{ from: anchor, property, to: continued, statement: '00000000-0000-4000-8000-00000000e004' }]
          : [],
        truncated: [],
      },
      branch,
    );
  }
  return {
    ok: true,
    public: subject(anchor, 'Letters from the Inland Sea'),
    relations: [
      {
        id: property,
        label: {
          text: long
            ? 'Influenced by / 着想と表現に影響を与えた作品・人物との関係 / durch Briefwechsel beeinflusst'
            : 'Influenced by',
          lang: 'en',
        },
        inverse: { text: 'Influenced', lang: 'en' },
        group: 'related',
      },
      { id: 'wdt:P101', label: { text: 'Field of work', lang: 'en' }, inverse: null, group: 'related' },
    ],
    query: {
      property: typeof query.property === 'string' ? query.property.split(',') : [property],
      direction: query.direction === 'in' || query.direction === 'out' ? query.direction : 'both',
      depth: query.depth === 1 ? 1 : 2,
    },
    graph,
    detail: detailSubject
      ? {
          subject: detailSubject,
          ...(detailStatement ? { statement: detailStatement } : {}),
          labels: {
            [property]: { text: 'Influenced by', lang: 'en' },
            'schema:description': { text: 'Relationship context', lang: 'en' },
            'schema:url': { text: 'Source', lang: 'en' },
          },
        }
      : null,
    cost: { nativeCalls: 4, valuesProcessed: 8, bytesRetained: 256, paths: [] },
    session: 'illustrative-session-token',
  };
}

function initialRouteFor(state: StoryState): GraphBrowserRouteState {
  const filter = { property, direction: 'both', depth: 2 };
  if (state === 'branch' || state === 'expired') return { ...filter, node: neighbour };
  if (state === 'edge') return { ...filter, edge: statement, from: anchor, to: neighbour, edgeProperty: property };
  if (state === 'returned' || state === 'pending' || state === 'failure') return { ...filter, node: neighbour };
  return filter;
}

function GraphBrowserStory({ state }: { state: StoryState }) {
  const locale = getLocale();
  return <GraphBrowserFixture key={`${state}:${locale}`} state={state} locale={locale} />;
}

function GraphBrowserFixture({ state, locale }: { state: StoryState; locale: string }) {
  const [route, setRoute] = useState(() => initialRouteFor(state));
  const transport = useMemo<GraphBrowserTransport>(
    () => ({
      read: async (query) => {
        if (state === 'pending') return new Promise<GraphRead>(() => {});
        if (state === 'branch' || state === 'expired' || reviewing(state)) {
          const branch = query.expansion;
          if (
            branch &&
            (branch.node !== anchor ||
              branch.property !== property ||
              branch.cursor !==
                (branch.direction === 'out' ? 'illustrative-native-page-cursor' : 'illustrative-incoming-cursor'))
          )
            return { ok: false, reason: 'stale' };
          if (query.node === continued || query.to === continued) {
            if (branch?.direction !== 'out') return { ok: false, reason: 'stale' };
            if (state === 'expired') return { ok: false, reason: 'invalid' };
          }
        }
        return reading(query, state, locale);
      },
    }),
    [state, locale],
  );
  const review = useMemo<GraphReview | undefined>(() => {
    if (!reviewing(state)) return;
    let attempts = 0;
    return {
      current: () => true,
      verify: async (input, signal) => {
        const attempt = ++attempts;
        if (state === 'retry' && attempt === 2) return { ok: false, reason: 'unavailable' };
        const page = reading({ ...input, property: input.property.join(',') }, state, locale);
        return verifySelection(
          page,
          input,
          async (id) => {
            const label = (node: string) => page.graph.nodes.find((n) => n.id === node)!.label!;
            const source = subject(id, label(id));
            source.subject.statements[property] = input.edges
              .filter((edge) => edge.from === id)
              .map((edge) => {
                const detail = reading(
                  { edge: edge.statement, from: edge.from, to: edge.to, edgeProperty: edge.property },
                  state,
                  locale,
                ).detail!;
                const statement = detail.statement!;
                if (state === 'changed' && attempt > 1) statement.rezics.revision = 2;
                source.related[edge.to] = { labels: { en: label(edge.to) } };
                return statement;
              });
            return source;
          },
          signal,
        );
      },
    };
  }, [state, locale]);
  const initial = useMemo(() => {
    if (state === 'pending' || state === 'returned') return undefined;
    if (state === 'failure') return { ok: false as const, reason: 'unavailable' as const };
    return reading(initialRouteFor(state), state, locale);
  }, [state, locale]);
  const path = `/subjects/${anchor}/letters-from-the-inland-sea/graph`;
  return (
    <PatternStory path={path}>
      <AppShell>
        <GraphBrowserPage
          id={anchor}
          locale={locale}
          {...route}
          graphPath={`/${locale}${path}`}
          publicReturnHref={`/${locale}/subjects/${anchor}/letters-from-the-inland-sea#subject-heading`}
          transport={transport}
          review={review}
          initial={initial}
          onNavigate={setRoute}
        />
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Relationships/Graph Browser',
  id: 'pages-subjects-graph-browser',
  component: GraphBrowserStory,
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' }, type: 'desktop' },
      },
    },
    docs: {
      description: {
        component:
          'Illustrative contract-shaped fixtures rendered by the default GraphBrowserPage. The first story follows a statement and returns to the table. Compare phone and desktop layouts across locales. Source assertions and fixtures establish caller rendering only; native and visual acceptance remain separate.',
      },
    },
  },
  args: { state: 'relations' },
  globals: { locale: 'en' },
} satisfies Meta<typeof GraphBrowserStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MeaningfulRelations: Story = {
  args: { state: 'relations' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole('table');
    const diagram = canvas.getByRole('button', { name: m.graph_explore_diagram() });
    await userEvent.click(diagram);
    await expect(table).not.toBeVisible();
    const region = await canvas.findByRole('region', { name: m.graph_explore_diagram() });
    const start = within(region).getByRole('button', { name: 'Letters from the Inland Sea' });
    start.focus();
    await userEvent.keyboard('{ArrowRight}');
    const edge = region.querySelector(`[data-graph-selection="edge:${statement}"]`);
    await expect(edge).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(edge).toHaveAttribute('aria-pressed', 'true'));
    await userEvent.tab();
    await expect(within(region).getByRole('button', { name: m.rwgraphfact_review() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const evidence = canvas.getByRole('group', { name: m.graph_explore_statement_number({ number: '1' }) });
    await expect(evidence).toHaveFocus();
    await userEvent.click(within(evidence).getByRole('button', { name: m.rwgraphfact_back({ number: '1' }) }));
    await expect(edge).toHaveFocus();
    await userEvent.click(canvas.getByRole('button', { name: m.graph_explore_inspect() }));
    await expect(canvas.getByRole('heading', { name: m.graph_explore_inspect() })).toHaveFocus();
    await expect(canvas.getByRole('link', { name: m.graph_explore_correct() })).toHaveAttribute(
      'href',
      expect.stringContaining(statement),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.rw_relations_back_selection() }));
    await expect(edge).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(within(region).getByRole('button', { name: 'The Lighthouse Keeper' })).toHaveFocus();
    await userEvent.click(canvas.getByRole('button', { name: m.graph_explore_list() }));
    await expect(table).toBeVisible();
    await expect(table.querySelector(`[data-graph-selection="edge:${statement}"]`)).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
};
export const LongMultilingualLabels: Story = { args: { state: 'long' } };

export const ExactEdgeInspection: Story = {
  args: { state: 'edge' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: m.graph_explore_inspect() })).toBeVisible();
    const table = canvas.getByRole('table');
    await userEvent.click(within(table).getByRole('button', { name: m.rwgraphfact_review() }));
    const evidence = canvas.getByRole('group', { name: m.graph_explore_statement_number({ number: '1' }) });
    await expect(evidence).toHaveFocus();
    await expect(
      within(evidence).getByText('The author cited the keeper’s letters in the 1932 preface.'),
    ).toBeVisible();
    const citations = within(evidence).getByRole('region', { name: m.sources_citations() });
    await expect(within(citations).getByRole('link')).toHaveAttribute(
      'href',
      'https://example.org/illustrative-correspondence',
    );
    await userEvent.click(within(evidence).getByRole('button', { name: m.rwgraphfact_back({ number: '1' }) }));
    await expect(table.querySelector(`[data-graph-selection="edge:${statement}"]`)).toHaveFocus();
    await expect(canvas.getByRole('link', { name: m.graph_explore_correct() })).toBeVisible();
  },
};

export const TwoBranches: Story = { args: { state: 'branch' }, globals: { viewport: { value: 'phone390' } } };
export const ExpiredPreview: Story = { args: { state: 'expired' }, globals: { locale: 'zh-Hans' } };

export const SparseExpansion: Story = {
  args: { state: 'sparse' },
  play: async ({ canvasElement }) => {
    await waitFor(
      () => expect(canvasElement.querySelector(`[data-graph-selection="node:${neighbour}"]`)).toBeVisible(),
      { timeout: 6000 },
    );
    await expect(within(canvasElement).queryByRole('button', { name: m.graph_explore_continue() })).toBeNull();
  },
};

export const PendingSelection: Story = {
  args: { state: 'pending' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.graph_explore_loading())).toBeVisible();
  },
};

export const FailureRecovery: Story = {
  args: { state: 'failure' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.graph_explore_unavailable());
    await userEvent.click(canvas.getByRole('button', { name: m.graph_explore_retry() }));
    await expect(await canvas.findByRole('heading', { name: 'The Lighthouse Keeper' })).toBeVisible();
  },
};

export const ReturnedSelection: Story = {
  args: { state: 'returned' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: m.graph_explore_inspect() })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'The Lighthouse Keeper' })).toBeVisible();
  },
};

export const ReviewRelationships: Story = { args: { state: 'review' } };
export const ChangedStatement: Story = { args: { state: 'changed' } };
export const RetrySelection: Story = { args: { state: 'retry' } };
