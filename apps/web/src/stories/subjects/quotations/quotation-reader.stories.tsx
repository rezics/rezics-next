import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within, userEvent } from 'storybook/test';
import { useMemo } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { SubjectRead } from '@rezics/client';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { QuotationView } from '../../../features/pages/quotation-view';
import type { QuotationRead, QuotationRow } from '../../../features/catalogue/quotation';
import recordedSubject from '../../../kernel/recorded/subject.json';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { chooseSelectValue, readSelectValue } from '../../support/select-option';
import { visitedPageName } from '../../support/visited-page-name';

type State =
  | 'sourced'
  | 'withheld'
  | 'unsupported'
  | 'later'
  | 'recovery'
  | 'stale'
  | 'spoiler'
  | 'languages'
  | 'comparison';
const quoteId = '00000000-0000-4000-8000-000000000921';
const textStatementId = '00000000-0000-4000-8000-000000000922';
const speakerId = '00000000-0000-4000-8000-000000000923';
const creditedId = '00000000-0000-4000-8000-000000000924';
const workId = '00000000-0000-4000-8000-000000000925';
const laterQuoteId = '00000000-0000-4000-8000-000000000926';
const secondQuoteId = '00000000-0000-4000-8000-000000000930';
const parallelId = '00000000-0000-4000-8000-000000000928';
const parallelSource = 'https://archive.example.test/records/clockwork-harbour/japanese/page/98';
const originalSource = 'https://archive.example.test/records/clockwork-harbour/english/page/113';
const sourceHash = 'sha256:recorded-quotation-reference';
const sourceUrl = 'https://archive.example.test/records/steins-gate/quotation-42';

function quotationFixture(state: State): Extract<QuotationRead, { ok: true }> {
  const publicSubject = structuredClone(recordedSubject) as unknown as SubjectRead;
  const comparing = state === 'comparison';
  const supplied = comparing || state === 'sourced' || state === 'spoiler' || state === 'languages';
  const title = comparing ? 'Clockwork Harbour' : 'Steins;Gate';
  const edition = comparing ? originalSource : sourceUrl;
  publicSubject.subject.id = workId;
  publicSubject.subject.labels = { en: title };
  const { context, release, revision } = publicSubject.subject;
  const row: QuotationRow = {
    id: quoteId,
    state: 'current' as const,
    observation: 'recorded quotation observation',
    contexts: [
      {
        kind: 'speaker' as const,
        status: 'current' as const,
        property: 'schema:spokenByCharacter',
        statementId: textStatementId,
        id: speakerId,
        label: comparing ? 'Aya Mori' : 'Okabe Rintaro',
        spoiler: state === 'spoiler',
      },
      {
        kind: 'credited' as const,
        status: 'current' as const,
        property: 'schema:creator',
        statementId: textStatementId,
        id: creditedId,
        label: comparing ? 'North Pier Press' : 'MAGES.',
      },
      {
        kind: 'work' as const,
        status: 'current' as const,
        property: 'schema:about',
        statementId: textStatementId,
        id: workId,
        label: title,
      },
      { kind: 'voice' as const, status: 'unknown' as const },
    ],
    statements: [
      {
        statementId: textStatementId,
        property: 'schema:text',
        assertion:
          state === 'sourced'
            ? {
                holder: quoteId,
                context,
                release,
                revision,
                statement: {
                  id: textStatementId,
                  rank: 'normal',
                  property: { id: 'schema:text', data_type: 'document' },
                  value: {
                    type: 'value',
                    content: {
                      document: '00000000-0000-4000-8000-000000000929',
                      digest: '7'.repeat(64),
                      language: 'en',
                    },
                  },
                  qualifiers: [
                    {
                      property: { id: 'schema:creator', data_type: 'wikibase-item' },
                      value: { type: 'value', content: creditedId },
                    },
                  ],
                  references: [
                    {
                      hash: sourceHash,
                      parts: [
                        {
                          property: { id: 'schema:url', data_type: 'url' },
                          value: { type: 'value', content: edition },
                        },
                        {
                          property: { id: 'schema:publisher', data_type: 'string' },
                          value: { type: 'value', content: 'Archive scan 42' },
                        },
                      ],
                    },
                  ],
                  rezics: { release, revision },
                },
              }
            : undefined,
        status: 'current' as const,
        text: comparing
          ? 'At midnight every clock on the pier stopped. The tide alone kept time.'
          : 'I will return. The source and the speaker remain distinct.',
        language: 'en',
        qualifiers: [
          {
            property: 'schema:creator',
            label: 'Credited person',
            status: 'current' as const,
            id: creditedId,
            value: comparing ? 'North Pier Press' : 'MAGES.',
          },
        ],
        references: [
          {
            statementId: textStatementId,
            hash: sourceHash,
            status: supplied ? ('current' as const) : ('withheld' as const),
            parts: supplied
              ? [
                  {
                    property: 'schema:url',
                    label: 'Source URL',
                    status: 'current' as const,
                    value: edition,
                    href: edition,
                  },
                  {
                    property: 'schema:publisher',
                    label: 'Edition',
                    status: 'current' as const,
                    value: comparing ? 'English edition, p. 113' : 'Archive scan 42',
                  },
                ]
              : [{ property: 'schema:url', label: 'Source URL', status: 'withheld' as const }],
          },
        ],
        sourceStatus: supplied ? ('current' as const) : ('withheld' as const),
        spoiler: state === 'spoiler',
      },
    ],
  };
  if (comparing)
    row.statements.push({
      statementId: parallelId,
      property: 'schema:text',
      language: 'ja',
      text: '真夜中、桟橋の時計はみな止まった。潮の満ち引きだけが時を刻んでいた。',
      status: 'current',
      qualifiers: [],
      references: [
        {
          statementId: parallelId,
          hash: 'sha256:recorded-japanese-reference',
          status: 'current',
          parts: [
            {
              property: 'schema:url',
              label: 'Source URL',
              status: 'current',
              value: parallelSource,
              href: parallelSource,
            },
            {
              property: 'schema:publisher',
              label: 'Edition',
              status: 'current',
              value: '日本語版、98ページ',
              language: 'ja',
            },
          ],
        },
      ],
      sourceStatus: 'current',
      spoiler: false,
    });
  if (state === 'languages')
    row.statements.push({
      statementId: '00000000-0000-4000-8000-000000000927',
      property: 'schema:text',
      language: 'ja',
      status: 'unavailable',
      qualifiers: [],
      references: [],
      sourceStatus: 'unknown',
      spoiler: false,
    });
  return {
    ok: true,
    public: publicSubject,
    admitted: state !== 'unsupported',
    rows: state === 'unsupported' ? [] : [row],
    selected: state === 'unsupported' ? null : row,
    next: null,
    observation: 'recorded work observation',
    unsupportedCount: 0,
  };
}

function Example({ state = 'sourced' }: { state?: State }) {
  const locale = getLocale();
  const initial = useMemo<QuotationRead>(
    () =>
      state === 'recovery'
        ? { ok: false, reason: 'unavailable' }
        : state === 'stale'
          ? { ok: false, reason: 'stale' }
          : { ...quotationFixture(state), next: state === 'later' ? 'fixture-page-two' : null },
    [state],
  );
  const client = useMemo(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }), []);
  const path = `/subjects/${workId}/${state === 'comparison' ? 'clockwork-harbour' : 'steins-gate'}`;
  const returnTo = `/${locale}${path}/relations`;
  return (
    <PatternStory path={path + '/quotations'}>
      <AppShell>
        <QueryClientProvider client={client}>
          <div className="mx-auto w-full max-w-4xl p-4 sm:p-6">
            <QuotationView
              id={workId}
              locale={locale}
              returnTo={returnTo}
              transport={{
                read: async (input) => {
                  if (state !== 'later') return quotationFixture(state === 'comparison' ? state : 'sourced');
                  const result = quotationFixture(state);
                  if (!input.cursor) return { ...result, next: 'fixture-page-two' };
                  if (input.cursor === 'fixture-page-three') return { ...result, rows: [], selected: null };
                  if (input.cursor !== 'fixture-page-two') return { ok: false, reason: 'stale' };
                  const original = result.selected!;
                  const other = {
                    ...original,
                    id: secondQuoteId,
                    observation: 'second quotation on the later page',
                    statements: [
                      { ...original.statements[0]!, text: 'The clock in the station was four minutes slow.' },
                    ],
                  };
                  result.rows = [
                    { ...original, id: laterQuoteId, observation: 'later native quotation observation' },
                    other,
                  ];
                  result.selected = input.quote === secondQuoteId ? other : result.rows[0]!;
                  result.next = 'fixture-page-three';
                  return result;
                },
              }}
              initial={initial}
            />
          </div>
        </QueryClientProvider>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Quotations/Quotation Details',
  id: 'pages-subjects-quotation-details',
  component: Example,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SourcedQuotation: Story = {
  args: { state: 'sourced' },
  play: async (context) => {
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText('I will return. The source and the speaker remain distinct.')).toBeTruthy();
    const speaker = canvas.getByRole('link', { name: 'Okabe Rintaro' });
    await expect(speaker).toHaveAccessibleDescription(m.quotation_speaker());
    const credits = canvas.getAllByRole('link', { name: 'MAGES.' });
    await expect(credits).toHaveLength(2);
    for (const link of [speaker, ...credits]) {
      const address = new URL(link.getAttribute('href')!, window.location.origin);
      const origin = new URL(address.searchParams.get('via')!, window.location.origin);
      await expect(origin.searchParams.get('quote')).toBe(quoteId);
      await expect(origin.searchParams.has('quotationReturn')).toBe(true);
    }
    const source = canvas.getByRole('link', { name: sourceUrl });
    await expect(source).toHaveAttribute('href', sourceUrl);
    await expect(source).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(source).toHaveAccessibleDescription(`Source URL ${m.catalogue_context_new_tab()}`);
    await expect(canvas.getByText('Archive scan 42')).toBeVisible();
    const back = canvas.getByRole('button', { name: m.rwquoteplace_back({ number: 1 }) });
    back.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('heading', { name: m.quotation_selected({ id: '1' }), level: 2 })).toHaveFocus();
    await expect(canvas.getByText(m.quotation_return())).toBeTruthy();
  },
};

export const SourceWithheld: Story = {
  args: { state: 'withheld' },
  play: async (context) => {
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText('I will return. The source and the speaker remain distinct.')).toBeTruthy();
    await expect(canvas.getByText(m.quotation_concealed_context())).toBeTruthy();
    await expect(canvas.queryByRole('link', { name: sourceUrl })).toBeNull();
  },
};

export const DefinitionUnavailable: Story = {
  args: { state: 'unsupported' },
  play: async (context) => {
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.quotation_unsupported())).toBeTruthy();
    await expect(canvas.getByRole('link', { name: m.quotation_facts() })).toBeTruthy();
  },
};

export const LaterPageSelection: Story = {
  args: { state: 'later' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const openPage = async (number: number) => {
      const button = await canvas.findByRole('button', { name: visitedPageName(number) });
      button.focus();
      await userEvent.keyboard('{Enter}');
      await expect(canvasElement.querySelector('[aria-current="page"]')).toHaveAttribute(
        'aria-label',
        m.library_window_number({ page: number }),
      );
    };
    await openPage(2);
    await expect(canvasElement.querySelector('[data-quotation-id]')).toHaveAttribute('data-quotation-id', laterQuoteId);
    await userEvent.click(canvas.getByRole('button', { name: m.quotation_open({ number: 2 }) }));
    await openPage(3);
    await expect(canvas.getByText(m.quotation_empty())).toBeVisible();
    await openPage(2);
    await expect(canvasElement.querySelector('[data-quotation-id]')).toHaveAttribute(
      'data-quotation-id',
      secondQuoteId,
    );
    await expect(canvas.getByRole('heading', { name: m.quotation_selected({ id: '2' }) })).toHaveFocus();
  },
};
export const ExplicitFailureRecovery: Story = {
  args: { state: 'recovery' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: m.quotation_return() })).toBeTruthy();
    await userEvent.click(canvas.getByRole('button', { name: m.quotation_retry() }));
    await expect(await canvas.findByText('I will return. The source and the speaker remain distinct.')).toBeTruthy();
  },
};
export const StaleReturn: Story = {
  args: { state: 'stale' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.quotation_reading_changed())).toBeTruthy();
    await userEvent.click(canvas.getByRole('button', { name: m.quotation_restart() }));
    await expect(await canvas.findByText('I will return. The source and the speaker remain distinct.')).toBeTruthy();
  },
};

export const IndependentSpoilers: Story = {
  args: { state: 'spoiler' },
};
export const LanguageBodyUnavailable: Story = {
  args: { state: 'languages' },
};

export const CompareVersions: Story = {
  args: { state: 'comparison' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const primary = await canvas.findByRole('combobox', { name: m.quotation_language() });
    const compare = canvas.getByRole('combobox', { name: m.rw_works_compare() });
    await chooseSelectValue(compare, readSelectValue(primary) === textStatementId ? parallelId : textStatementId);
    for (const [id, language, source] of [
      [textStatementId, 'en', originalSource],
      [parallelId, 'ja', parallelSource],
    ] as const) {
      const column = canvasElement.querySelector<HTMLElement>(`[data-quotation-version="${id}"]`)!;
      await expect(column.querySelector('blockquote')).toHaveAttribute('lang', language);
      await expect(within(column).getByRole('link', { name: source })).toHaveAttribute('href', source);
      await expect(column.scrollWidth).toBeLessThanOrEqual(column.clientWidth + 1);
    }
    await expect(canvasElement.querySelectorAll('blockquote')).toHaveLength(2);
  },
};
