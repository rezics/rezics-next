import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useId, useState, type ComponentProps } from 'react';
import { SubjectSourcesPage } from '../../../features/catalogue/subject-sources-page';
import {
  explainSubjectSources,
  readSubjectSources,
  type SourcesPageData,
} from '../../../features/catalogue/subject-sources';
import {
  catalogueSourcesFixture,
  citationUrl,
  sourceDefinitions,
  type SourcesScenario,
} from '../../../kernel/fake/catalogue-sources';
import { subjectSourcesPage } from '../../../kernel/fake/subject-sources';
import { subjectBody, type SubjectPageData } from '../../../features/pages/subject';
import { AppShell } from '../../../shell/shell';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { pagePaths, PatternStory } from '../../page';

const arabic = 'المؤلف ومعلومات الطبعة الأصلية والمراجع المرتبطة بالرحلة الطويلة عبر المكتبات والأرشيفات';
const japanese = '旅人の物語 — 長い道のりを越えて、ふたたび出会う人々と終わらない読書の記録';
const archive = 'https://archive.example.test/catalogue/second-citation-with-a-long-original-record-address';
const edition = 'https://catalogue.example.test/editions/original';

/** Finite supplied presentation data extending the canonical selected-facts recording, without a new reader. */
function richPage(page: SourcesPageData): SourcesPageData {
  const target = '00000000-0000-8000-8000-000000000042';
  const urlPart = (text: string, url: string) => ({
    label: { text, lang: 'fr' },
    snak: { property: { id: 'schema:url', data_type: 'url' }, value: { type: 'value', content: url } },
  });
  const pagePart = (content: string) => ({
    label: { text: 'Pages', lang: 'fr' },
    snak: { property: { id: 'schema:pagination', data_type: 'string' }, value: { type: 'value', content } },
  });
  return {
    ...page,
    related: { ...page.related, [target]: { labels: { ja: japanese } } },
    fields: [
      ...page.fields.map((field) =>
        field.property === 'schema:datePublished'
          ? {
              ...field,
              facts: field.facts.map((fact) => ({
                ...fact,
                citations: [
                  [
                    urlPart('Catalogue', citationUrl),
                    {
                      label: { text: 'Version', lang: 'fr' },
                      snak: {
                        property: { id: 'schema:version', data_type: 'string' },
                        value: { type: 'value', content: '1943' },
                      },
                    },
                  ],
                ],
              })),
            }
          : field,
      ),
      {
        property: 'schema:author',
        label: { text: arabic, lang: 'ar' },
        facts: [
          {
            snak: {
              property: { id: 'schema:author', data_type: 'wikibase-item' },
              value: { type: 'value', content: target },
            },
            qualifiers: [
              {
                label: { text: 'Édition', lang: 'fr' },
                snak: {
                  property: { id: 'schema:name', data_type: 'monolingualtext' },
                  value: {
                    type: 'value',
                    content: {
                      text: 'Édition originale conservée et vérifiée par les bibliothécaires',
                      language: 'fr',
                    },
                  },
                },
              },
              urlPart('Notice de l’édition originale', edition),
            ],
            citations: [
              [urlPart('Catalogue', citationUrl), pagePart('35')],
              [urlPart('Archive', archive)],
              [urlPart('Catalogue', citationUrl), pagePart('38–39')],
            ],
          },
          {
            snak: {
              property: { id: 'schema:name', data_type: 'monolingualtext' },
              value: { type: 'value', content: { text: arabic, language: 'ar' } },
            },
            qualifiers: [],
            citations: [],
          },
          ...(['somevalue', 'novalue'] as const).map((type) => ({
            snak: { property: { id: 'schema:name', data_type: 'monolingualtext' }, value: { type } },
            qualifiers: [],
            citations: [],
          })),
          ...(['document', 'media'] as const).map((display) => ({
            snak: {
              property: { id: display === 'document' ? 'schema:abstract' : 'schema:image', data_type: display },
              value: { type: 'somevalue' },
            },
            display,
            qualifiers: [],
            citations: [],
          })),
        ],
      },
      {
        property: 'schema:alternateName',
        label: { text: '', lang: undefined },
        facts: [
          {
            snak: {
              property: { id: 'schema:alternateName', data_type: 'monolingualtext' },
              value: { type: 'somevalue' },
            },
            qualifiers: [],
            citations: [],
          },
        ],
      },
    ],
    // Repeated recorded support remains repeated, including independent licence links and cover credit.
    sources: { ...page.sources, records: [...page.sources.records, ...page.sources.records] },
  };
}

type Scenario = SourcesScenario | 'loading' | 'missing';
type Result = ComponentProps<typeof SubjectSourcesPage>['result'];

function Reader({
  scenario,
  rich,
  allRecords,
  coverUnknown,
}: {
  scenario: Scenario;
  rich: boolean;
  allRecords: boolean;
  coverUnknown: boolean;
}) {
  const locale = getLocale();
  const readerHeadingId = useId();
  const [fixture] = useState(() =>
    catalogueSourcesFixture(scenario === 'loading' || scenario === 'missing' ? 'selected-facts' : scenario),
  );
  const [result, setResult] = useState<Result>(() => {
    if (
      scenario === 'loading' ||
      scenario === 'missing' ||
      scenario === 'denied' ||
      scenario === 'invalid' ||
      scenario === 'conflict' ||
      scenario === 'unavailable'
    )
      return { kind: scenario };
    const page = explainSubjectSources(fixture.read, locale, sourceDefinitions);
    if (allRecords) {
      const recorded = subjectSourcesPage({ target: { subject: fixture.id } });
      const read = recorded && subjectBody(recorded as unknown as SubjectPageData);
      if (!read) throw new Error('Expected the canonical all-source-records story selection');
      page.sources = explainSubjectSources(read, locale, sourceDefinitions).sources;
    }
    if (coverUnknown) page.sources = { ...page.sources, credit: null };
    return { kind: 'ready', page: rich ? richPage(page) : page };
  });
  const [busy, setBusy] = useState(false);
  return (
    <SubjectSourcesPage
      readerHeadingId={readerHeadingId}
      result={result}
      locale={locale}
      busy={busy}
      onRetry={async () => {
        setBusy(true);
        fixture.recover();
        setResult(await readSubjectSources(fixture.client, fixture.id, locale, sourceDefinitions));
        setBusy(false);
      }}
    />
  );
}

function DetailJourney({
  scenario = 'selected-facts',
  allRecords = false,
  coverUnknown = false,
}: {
  scenario?: Scenario;
  allRecords?: boolean;
  coverUnknown?: boolean;
}) {
  return (
    <PatternStory path={`${pagePaths.subject}/sources${allRecords ? '?sourceRecords=all' : ''}`} visitor="Signed Out">
      <AppShell>
        <div className="min-w-0 space-y-12">
          <div dir="rtl" data-reader="first">
            <Reader
              key={`${getLocale()}:${scenario}:${allRecords}:${coverUnknown}:first`}
              scenario={scenario}
              rich={scenario === 'selected-facts'}
              allRecords={allRecords}
              coverUnknown={coverUnknown}
            />
          </div>
          <div data-reader="second">
            <Reader
              key={`${getLocale()}:${scenario}:${allRecords}:${coverUnknown}:second`}
              scenario={scenario}
              rich={false}
              allRecords={allRecords}
              coverUnknown={coverUnknown}
            />
          </div>
        </div>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Sources/Detailed Sources Family',
  id: 'pages-subjects-detailed-sources-family',
  component: DetailJourney,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'UNRUN: actual detailed readers using canonical recorded fixtures, at phone 390 and desktop 1280 in both themes and all launch locales. Supplied rich text/RTL, repeated citations and support retain their full order. O(supplied rows/text), constant presentation overhead per group, zero rendering IO or population/history traversal. Native, physical growth, browser geometry and original acceptance remain deferred.',
      },
    },
  },
} satisfies Meta<typeof DetailJourney>;
export default meta;
type Story = StoryObj<typeof meta>;

export const IndependentReaders: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(canvas.getAllByRole('heading', { level: 2, name: m.sources_selected() })).toHaveLength(2),
    );
    const readers = [...canvasElement.querySelectorAll<HTMLElement>('[data-slot="subject-sources-detail"]')];
    expect(readers).toHaveLength(2);
    const ids: string[] = [];
    for (const reader of readers) {
      const title = within(reader).getByRole('heading', { level: 1, name: m.subject_sources() });
      expect(title.ownerDocument.getElementById(title.id)).toBe(title);
      ids.push(title.id);
      const selected = within(reader).getByRole('heading', { level: 2, name: m.sources_selected() });
      expect(selected.closest('section')).toHaveAttribute('aria-labelledby', selected.id);
      const groups = [...reader.querySelectorAll<HTMLElement>('[data-slot="source-property"]')];
      for (const group of groups) {
        const heading = group.querySelector('h3')!;
        expect(group.closest('section')).toHaveAttribute('aria-labelledby', heading.id);
        ids.push(heading.id);
      }
      ids.push(selected.id);
    }
    expect(new Set(ids).size).toBe(ids.length);
    const first = readers[0]!;
    const summary = within(first).getByText(m.candidate_choose_field());
    await userEvent.click(summary);
    expect(summary.closest('details')).toHaveAttribute('open');
    const index = within(within(first).getByRole('navigation', { name: m.candidate_choose_field() }));
    const linksToFields = index.getAllByRole('link');
    expect(linksToFields).toHaveLength(first.querySelectorAll('[data-slot="source-property"]').length);
    for (const link of linksToFields) {
      const target = first.ownerDocument.getElementById(link.getAttribute('href')!.slice(1));
      expect(first).toContainElement(target);
    }
    expect(within(readers[1]!).queryByRole('navigation', { name: m.candidate_choose_field() })).toBeNull();
    const value = within(first).getByRole('heading', { level: 4, name: japanese });
    const row = value.closest<HTMLElement>('[data-slot="source-statement"]')!;
    expect(within(value).getByRole('link', { name: japanese }).closest('[lang]')).toHaveAttribute('lang', 'ja');
    expect(within(first).getByRole('heading', { level: 3, name: arabic })).toHaveAttribute('lang', 'ar');
    expect([...row.querySelectorAll<HTMLLIElement>('ol > li')].map((li) => li.value)).toEqual([2, 3, 2]);
    expect(row.querySelector('a a, a button')).toBeNull();
    const links = within(row).getAllByRole('link');
    expect(links).toHaveLength(5);
    links[0]!.focus();
    for (const [index, link] of links.entries()) {
      await expect(link).toHaveFocus();
      const bounds = link.getBoundingClientRect();
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      if (index < links.length - 1) await userEvent.tab();
    }
    expect(first.scrollWidth).toBeLessThanOrEqual(first.clientWidth + 1);
    expect(within(first).getByText(m.sources_rights_scope())).toBeVisible();
    expect(within(first).getAllByRole('link', { name: 'CC0-1.0' })).toHaveLength(2);
    expect(within(first).getByRole('link', { name: 'Generated fixture' })).toHaveAttribute(
      'href',
      'https://rezics.com',
    );
    expect(index.getAllByText(m.wikievidence_cited())).toHaveLength(2);
    expect(index.getByText(m.wikievidence_none())).toBeVisible();
    const search = within(first).getByRole('searchbox', { name: m.wikievidence_find() });
    const control = (name: string) => within(first).getByRole('button', { name });
    const targets = (links: HTMLElement[]) => links.map((link) => link.getAttribute('href'));
    await userEvent.click(control(m.rwsourcepick_every()));
    expect(targets(index.getAllByRole('link'))).toEqual(targets(linksToFields.slice(0, 2)));
    expect(value).toBeVisible();
    await userEvent.click(control(m.wikievidence_none()));
    expect(index.getByRole('link')).toHaveAttribute('href', linksToFields[3]!.getAttribute('href')!);
    expect(index.getByRole('link')).toHaveAccessibleDescription(m.wikievidence_none());
    expect(first.querySelectorAll('[data-slot="source-property"]')).toHaveLength(linksToFields.length);
    await userEvent.click(control(m.rwsourcepick_partial()));
    expect(index.getByRole('link')).toHaveAccessibleName(arabic);
    expect(control(m.rwsourcepick_partial())).toHaveAttribute('aria-pressed', 'true');
    await userEvent.type(search, 'no match');
    expect(index.getByRole('status')).toHaveTextContent(m.search_no_results());
    expect(value).toBeVisible();
    await userEvent.clear(search);
    await userEvent.type(search, 'المؤلف');
    const match = index.getByRole('link', { name: arabic });
    expect(match).toHaveAccessibleDescription(m.sources_coverage_cited({ cited: '1', total: '6' }));
    await userEvent.tab();
    expect(match).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const field = within(first).getByRole('heading', { level: 3, name: arabic });
    expect(field).toHaveFocus();
    await userEvent.tab();
    const jump = within(field.closest('section')!).getByRole('button', { name: m.wikievidence_providers() });
    expect(jump).toHaveFocus();
    expect(jump).toHaveAccessibleDescription(arabic);
    await userEvent.keyboard('{Enter}');
    const providers = within(first).getByRole('group', { name: m.sources_metadata() });
    expect(providers).toHaveFocus();
    expect(providers).toHaveAccessibleDescription(m.sources_rights_scope());
    expect(within(providers).getAllByRole('link', { name: 'Reviewed bibliography' })).toHaveLength(2);
    await userEvent.tab();
    const back = within(providers).getByRole('button', { name: `${m.wikievidence_return()} ${arabic}` });
    expect(back).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(field).toHaveFocus();
    expect(search).toHaveValue('المؤلف');
    const returnToIndex = within(field.closest('section')!).getByRole('button', { name: m.rwsourcepick_return() });
    expect(returnToIndex).toHaveAccessibleDescription(arabic);
    returnToIndex.focus();
    await userEvent.keyboard('{Enter}');
    expect(match).toHaveFocus();
    expect(control(m.rwsourcepick_partial())).toHaveAttribute('aria-pressed', 'true');
    expect(search).toHaveValue('المؤلف');
    await userEvent.click(control(m.wikievidence_none()));
    expect(index.getByRole('status')).toHaveTextContent(m.search_no_results());
    expect(field).toBeVisible();
    await userEvent.click(control(m.refinement_clear()));
    expect(search).toHaveFocus();
    expect(search).toHaveValue('');
    expect(control(m.rwsourcepick_all())).toHaveAttribute('aria-pressed', 'true');
    expect(index.getAllByRole('link')).toHaveLength(linksToFields.length);
    expect(first.scrollWidth).toBeLessThanOrEqual(first.clientWidth + 1);

    // Two editions at one address stay distinct. Page locators still point back to their own uses.
    await userEvent.click(control(m.sources_by_source()));
    const bibliography = within(first).getByRole('region', { name: m.sources_references() });
    const sources = [...bibliography.querySelectorAll<HTMLElement>('ol > li')];
    expect(sources.map((entry) => entry.querySelector('a')?.getAttribute('href'))).toEqual([
      citationUrl,
      citationUrl,
      archive,
    ]);
    const uses = within(sources[1]!);
    await userEvent.click(sources[1]!.querySelector('summary')!);
    expect(await uses.findByText('35')).toBeVisible();
    expect(uses.getByText('38–39')).toBeVisible();
    expect(uses.getByText('9780156012195')).toBeVisible();
    const inspect = uses.getAllByRole('button', { name: m.sources_view_fact() })[2]!;
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    expect(value).toHaveFocus();
    expect(control(m.sources_by_fact())).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(control(m.sources_return_reference({ number: '2' })));
    expect(inspect).toHaveFocus();
    expect(within(readers[1]!).getByRole('heading', { name: m.sources_selected() })).toBeVisible();
  },
};

export const NoCitations: Story = {
  args: { scenario: 'no-citations' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getAllByText(m.sources_no_citations())).toHaveLength(4));
    expect(canvas.queryByRole('button', { name: m.wikievidence_providers() })).toBeNull();
    expect(canvas.getAllByText(m.sources_metadata_unavailable())).toHaveLength(2);
  },
};
export const PartialMetadata: Story = {
  args: { scenario: 'partial-metadata' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const groups = await canvas.findAllByRole('group', { name: m.sources_metadata() });
    for (const group of groups) {
      expect(group).toHaveTextContent(m.sources_licence_unknown());
      expect(group).toHaveTextContent(m.sources_attribution_unknown());
      expect(within(group).getByRole('link', { name: 'Reviewed bibliography' })).toHaveAttribute('href', citationUrl);
    }
  },
};
export const UnknownCoverRights: Story = { args: { scenario: 'partial-metadata', coverUnknown: true } };
export const AllRecordedAttribution: Story = {
  args: { allRecords: true },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(within(canvasElement).getAllByRole('heading', { name: m.sources_selected() })).toHaveLength(2),
    );
    const reader = within(canvasElement.querySelector<HTMLElement>('[data-reader="second"]')!);
    const sources = within(reader.getByRole('region', { name: m.sources_metadata() }));
    expect(sources.getByRole('link', { name: 'CC-BY-4.0' })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by/4.0/',
    );
    expect(sources.getByText('ODbL-1.0', { exact: true })).toBeVisible();
    expect(sources.getByText('The Museum Research Team')).toBeVisible();
    expect(sources.getByRole('link', { name: 'Generated fixture' })).toHaveAttribute('href', 'https://rezics.com');
  },
};
export const Empty: Story = { args: { scenario: 'empty' } };
export const Loading: Story = { args: { scenario: 'loading' } };
export const Missing: Story = { args: { scenario: 'missing' } };
export const Denied: Story = { args: { scenario: 'denied' } };
export const Invalid: Story = { args: { scenario: 'invalid' } };
export const Conflict: Story = { args: { scenario: 'conflict' } };
export const IndependentRetries: Story = {
  args: { scenario: 'unavailable' },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(within(canvasElement).getAllByRole('button', { name: m.sources_retry() })).toHaveLength(2),
    );
    const first = within(canvasElement.querySelector<HTMLElement>('[data-reader="first"]')!);
    const second = within(canvasElement.querySelector<HTMLElement>('[data-reader="second"]')!);
    await userEvent.click(first.getByRole('button', { name: m.sources_retry() }));
    expect(await first.findByRole('heading', { name: m.sources_selected() })).toBeVisible();
    expect(second.getByRole('alert')).toHaveTextContent(m.sources_unavailable());
    await userEvent.click(second.getByRole('button', { name: m.sources_retry() }));
    expect(await second.findByRole('heading', { name: m.sources_selected() })).toBeVisible();
  },
};
