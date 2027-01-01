import { visitedPageName } from '../../support/visited-page-name';
import { LibraryApplicationBoundary } from '../../../session/library-application';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import type { ConceptWorksRouteState } from '../../../features/catalogue/concept-works/contract';
import { PatternStory } from '../../page';
import { expect, userEvent, within } from 'storybook/test';
import type { KernelClient, SubjectRead } from '@rezics/client';
import { bundledRelease } from '@rezics/definitions/bundled';
import { SourceConceptView } from '../../../features/pages/source-concept-view';
import { readSourceConcept, type ConceptRead } from '../../../features/catalogue/source-concept-explorer';
import { catalogueEntries } from '../../../features/catalogue/catalogue-entry';
import type {
  ConceptHierarchyAddress,
  ConceptVisitDescriptor,
} from '../../../features/pages/source-concept-reading/navigation';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';

const id = '00000000-0000-4000-8000-00000000c001';
const disclosed = '00000000-0000-4000-8000-00000000c002';
const withheld = '00000000-0000-4000-8000-00000000c003';
const plainSubject = '00000000-0000-4000-8000-00000000c004';
const originalRole = 'source:不明な役割/المصدر/00-A';
const originalRelease = `sha256:${'a'.repeat(64)}`;
const activeRelease = `sha256:${'b'.repeat(64)}`;
type State =
  | 'current'
  | 'spoiler'
  | 'loading'
  | 'not-concept'
  | 'unsupported'
  | 'preparing'
  | 'lagging'
  | 'empty'
  | 'unavailable'
  | 'retained'
  | 'recovery'
  | 'denied'
  | 'returning'
  | 'discovery'
  | 'membership'
  | 'membership-unavailable'
  | 'graph-node'
  | 'graph-edge';

/** Finite native response fixtures demonstrate caller states; they do not assert producer success. */
function fixture(state: State, locale: string) {
  type Statement = SubjectRead['subject']['statements'][string][number];
  const part = (
    property: string,
    content: string,
    data_type: Statement['property']['data_type'] = 'wikibase-item',
  ): Statement => ({
    id: crypto.randomUUID(),
    rank: 'normal' as const,
    property: { id: property, data_type },
    value: { type: 'value' as const, content },
    qualifiers: [],
    references: [],
    rezics: { release: originalRelease, revision: 1 },
  });
  const source: SubjectRead = {
    subject: {
      id,
      type: state === 'not-concept' ? 'schema:Book' : 'skos:Concept',
      revision: 1,
      release: state === 'discovery' ? activeRelease : originalRelease,
      context: disclosed,
      labels: { en: 'Time travel', ja: 'タイムトラベル', ar: 'السفر عبر الزمن' },
      descriptions: {
        en: 'Stories in which people or objects move between different points in time.',
        ja: '原本の定義を保持する。العربية — Définition originale — '.repeat(24),
      },
      aliases: { en: ['Travel through time', 'Time slip'], ja: ['時間旅行', 'タイムスリップ'] },
      statements: {
        'skos:inScheme': [part('skos:inScheme', disclosed), part('skos:inScheme', withheld)],
        'skos:broader': [part('skos:broader', plainSubject), part('skos:broader', withheld)],
        'source:original-code': [
          part('source:original-code', '00-A/原文المصدرCodeSansEspaces'.repeat(14), 'external-id'),
        ],
      },
      resolution: {},
      relationCounts: {},
      sourceRecords: [],
    },
    related: {
      [disclosed]: { type: 'skos:ConceptScheme', labels: { en: 'Original scheme', ja: '原本の体系' } },
      [plainSubject]: { type: 'schema:Book', labels: { en: 'Supplied broader subject', ja: '上位の主題' } },
    },
    account: null,
    summary: null,
  };
  const assertion = source.subject.statements['skos:inScheme']![0]!;
  assertion.references = [
    {
      hash: '1'.repeat(64),
      parts: [
        { property: { id: 'schema:url', data_type: 'url' }, value: { type: 'value', content: 'https://vndb.org/g1' } },
      ],
    },
  ];
  if (state === 'spoiler')
    assertion.qualifiers = [
      {
        property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
        value: { type: 'value', content: { amount: '1' } },
      },
    ];
  Object.assign(source, {
    viewerActions: { state: 'available', actions: [{ action: 'statement:propose', operations: ['subject.propose'] }] },
  });
  let calls = 0;
  return {
    read: async (input: { cursor?: string | undefined; session?: string | undefined }): Promise<ConceptRead> => {
      calls++;
      if (state === 'loading') return new Promise(() => {});
      if (state === 'denied') return { ok: false, reason: 'denied' };
      const failure = state === 'unavailable' || ((state === 'retained' || state === 'recovery') && calls === 2);
      const client = {
        subjects: () => ({
          get: async () => ({ status: 200, data: source, headers: { 'rezics-session-token': 'original-receipt' } }),
          links: {
            get: async ({ query }: { query: { property?: string; cursor?: string } }) => {
              const membership = query.property === 'schema:genre' || query.property === 'schema:keywords';
              if (state === 'membership-unavailable' && membership)
                return { status: 503, data: { code: 'dependency_unavailable' } };
              if ((failure || (state === 'preparing' && calls === 1)) && !membership)
                return {
                  status: 503,
                  headers: { 'Retry-After': '1' },
                  data: { code: state === 'preparing' ? 'semantic_not_ready' : 'dependency_unavailable' },
                };
              if (state === 'membership' && !query.cursor)
                return {
                  status: 200,
                  data: {
                    links: [{ subject: id, summary: null }],
                    next: query.property + '-private',
                    freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
                  },
                };
              if (membership) {
                const work = '00000000-0000-4000-8000-00000000c010';
                return {
                  status: 200,
                  data: {
                    links:
                      state === 'empty' || state === 'membership-unavailable'
                        ? []
                        : [
                            {
                              subject: work,
                              property: query.property,
                              statement: work,
                              related: {},
                              assertion: {
                                id: work,
                                rank: 'normal',
                                property: { id: query.property, data_type: 'wikibase-item' },
                                value: { type: 'value', content: id },
                                qualifiers: [],
                                references: [
                                  {
                                    parts: [
                                      {
                                        property: { id: 'schema:url', data_type: 'url' },
                                        value: { type: 'value', content: 'https://vndb.org/v17' },
                                      },
                                    ],
                                  },
                                ],
                              },
                              summary: {
                                id: work,
                                type: 'schema:VideoGame',
                                types: ['schema:VideoGame'],
                                creativeWork: true,
                                cover: null,
                                label: { value: 'Clockwork Harbour', language: 'en' },
                              },
                            },
                          ],
                    next: null,
                    freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
                    count: { value: state === 'empty' ? 0 : 1, exact: true },
                  },
                };
              }
              return {
                status: 200,
                data: {
                  links:
                    state === 'empty'
                      ? []
                      : [
                          {
                            subject: disclosed,
                            property: 'skos:broader',
                            statement: disclosed,
                            related: {},
                            summary: {
                              id: disclosed,
                              type: 'skos:Concept',
                              types: ['skos:Concept'],
                              creativeWork: false,
                              cover: null,
                              label: {
                                value: input.cursor
                                  ? '次の階層 — الصفحة التالية'
                                  : '元の下位概念 — Concept plus spécifique',
                                language: 'ja',
                              },
                            },
                          },
                        ],
                  next: input.cursor || state === 'empty' ? null : 'native-next',
                  freshness: { consistency: 'eventual', target_seconds: 10, caught_up: state !== 'lagging' },
                  ...(state === 'empty' ? { count: { value: 0, exact: true } } : {}),
                },
              };
            },
          },
        }),
      } as unknown as KernelClient;
      const { relation: _inverse, ...withoutInverse } = bundledRelease.properties['skos:broader']!;
      const release =
        state === 'unsupported'
          ? {
              ...bundledRelease,
              properties: {
                ...bundledRelease.properties,
                'skos:broader': withoutInverse,
              },
            }
          : bundledRelease;
      return readSourceConcept(client, undefined, { ...release, digest: activeRelease }, id, locale, {
        ...input,
        role: originalRole,
      });
    },
  };
}

function Example({ state }: { state: State }) {
  const locale = getLocale();
  const transport = useMemo(() => fixture(state, locale), [state, locale]);
  const [works, setWorks] = useState<ConceptWorksRouteState>({});
  const graph = catalogueEntries.graph({ id: plainSubject, label: 'Classification', locale }).href;
  const origin =
    state === 'graph-node' || state === 'graph-edge'
      ? `${graph}?${new URLSearchParams({
          property: 'skos:broader',
          direction: 'in',
          depth: '2',
          ...(state === 'graph-node'
            ? { node: id }
            : { edge: disclosed, from: plainSubject, to: id, edgeProperty: 'skos:broader' }),
        })}`
      : graph;
  const hierarchyAddress: ConceptHierarchyAddress | undefined =
    state === 'returning'
      ? {
          subject: id,
          role: originalRole,
          current: { release: originalRelease, revision: 1, context: disclosed, type: 'skos:Concept' },
          addresses: [null, 'native-next'],
          index: 1,
          truncated: false,
          focus: { section: 'hierarchy', row: disclosed },
        }
      : undefined;
  const conceptVisit: ConceptVisitDescriptor | undefined =
    state === 'returning'
      ? {
          version: 1,
          subject: plainSubject,
          role: originalRole,
          current: { release: originalRelease, revision: 1, context: disclosed, type: 'skos:Concept' },
          addresses: [null, 'native-next'],
          index: 1,
          truncated: false,
          focus: { section: 'hierarchy', row: disclosed },
          works: { property: 'schema:genre', scheme: disclosed, includeChildren: true, spoilerThreshold: 1 },
        }
      : undefined;
  return (
    <PatternStory path={`/subjects/${id}/time-travel/concepts`}>
      <LibraryApplicationBoundary>
        <main className="mx-auto min-w-0 max-w-screen-xl px-4 py-6 sm:px-8">
          <SourceConceptView
            key={state}
            id={id}
            locale={locale}
            role={originalRole}
            worksRoute={works}
            onWorksChange={(patch) => {
              const { condition, ...changes } = patch;
              setWorks((previous) => ({
                ...previous,
                ...changes,
                ...('condition' in patch ? { conditionText: condition ? JSON.stringify(condition) : undefined } : {}),
              }));
            }}
            returnTo={origin}
            {...(hierarchyAddress ? { hierarchyAddress } : {})}
            {...(conceptVisit ? { conceptVisit } : {})}
            pinUnsupported={state === 'current'}
            transport={transport}
          />
        </main>
      </LibraryApplicationBoundary>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Sources/Source Concept Reading',
  id: 'catalogue-files-and-evidence-source-concept-reading',
  component: Example,
  args: { state: 'current' },
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
export const CurrentHierarchy: Story = {};
export const GraphSelectedNode: Story = { args: { state: 'graph-node' } };
export const GraphExactEdge: Story = { args: { state: 'graph-edge' } };

export const ChooseWorkScope: Story = {
  args: { state: 'discovery' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText(m.thread_inspect_sections()));
    const jump = await canvas.findByRole('button', { name: m.rw_works_search() });
    jump.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('group', { name: m.rw_works_search() })).toHaveFocus();
    const property = canvas.getByRole('combobox', { name: m.concept_tagged_works_property() });
    const type = canvas.getByRole('combobox', { name: m.concept_tagged_works_type() });
    await expect(type).toBeDisabled();
    await chooseSelectValue(property, 'schema:genre');
    await expectSelectValue(canvas.getByRole('combobox', { name: m.concept_tagged_works_property() }), 'schema:genre');
    await expect(canvas.getByRole('combobox', { name: m.concept_tagged_works_type() })).toBeEnabled();
    await expect(canvas.getByText(m.rw_works_choose())).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot=concept-tagged-works-results]')).toBeNull();
  },
};
export const CurrentMembership: Story = {
  args: { state: 'membership' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText(m.thread_inspect_sections()));
    const jump = await canvas.findByRole('button', { name: m.concept_tagged_works_title() });
    jump.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('heading', { level: 2, name: m.concept_tagged_works_title() })).toHaveFocus();
    for (const name of [m.rw_works_genre(), m.rw_works_keywords()]) {
      const stream = within(canvas.getByRole('region', { name }));
      await expect(await stream.findByRole('link', { name: 'Clockwork Harbour' })).toHaveAttribute(
        'href',
        expect.stringContaining('00000000-0000-4000-8000-00000000c010'),
      );
      await expect(stream.getByRole('link', { name: 'https://vndb.org/v17' })).toHaveAttribute(
        'href',
        'https://vndb.org/v17',
      );
    }
  },
};

export const UnavailableMembership: Story = { args: { state: 'membership-unavailable' } };
export const SpoilerAssociation: Story = { args: { state: 'spoiler' } };
export const InitialLoading: Story = { args: { state: 'loading' } };
export const NoAdmittedConcept: Story = { args: { state: 'not-concept' } };
export const UnsupportedInverse: Story = { args: { state: 'unsupported' } };
export const Preparing: Story = {
  args: { state: 'preparing' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.search_collection_check_stop() })).toBeVisible();
    await expect(
      await canvas.findByRole('link', { name: '元の下位概念 — Concept plus spécifique' }, { timeout: 4000 }),
    ).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.search_collection_check_stop() })).toBeNull();
  },
};
export const Lagging: Story = { args: { state: 'lagging' } };
export const ExactEmpty: Story = { args: { state: 'empty' } };
export const UnavailablePage: Story = { args: { state: 'unavailable' } };
export const Denied: Story = { args: { state: 'denied' } };
export const ReturningFromAChild: Story = { args: { state: 'returning' } };
export const ReturningFromAChildJapanese: Story = {
  args: { state: 'returning' },
  globals: { locale: 'ja' },
};
export const RetainedAfterFailure: Story = {
  args: { state: 'retained' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('元の下位概念 — Concept plus spécifique');
    await userEvent.click(canvas.getByRole('button', { name: visitedPageName('next') }));
    await expect(canvas.getByRole('alert')).toHaveTextContent(m.concept_explore_hierarchy_unavailable());
    await expect(canvas.getByText('元の下位概念 — Concept plus spécifique')).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="retained-hierarchy"]')).toBeVisible();
  },
};
export const Recovery: Story = {
  args: { state: 'recovery' },
  play: async (context) => {
    await RetainedAfterFailure.play!(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.concept_explore_retry() }));
    await expect(await canvas.findByText('次の階層 — الصفحة التالية')).toBeVisible();
    await expect(canvasElementStatus(context.canvasElement)).toHaveFocus();
    await expect(canvasElementStatus(context.canvasElement)).toHaveTextContent(m.concept_explore_page_ready());
  },
};
function canvasElementStatus(element: HTMLElement) {
  return element.querySelector('[aria-live="polite"]')!;
}
