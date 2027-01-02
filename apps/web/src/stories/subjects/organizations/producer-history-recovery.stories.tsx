import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { ProducerHistoryPage } from '../../../features/pages/producer-history';
import { producerRecoveryExample, type RecoveryExample } from '../../../kernel/fake/producer-history-recovery';
import { ProducerHistoryEntry } from '../../../features/catalogue/producer-history/entry';
import { ProducerHistoryOriginChoice } from '../../../features/catalogue/producer-history/session';
import { organizationHistoryVisitReturnFragment } from '../../../features/pages/subject-visit-navigation';
import { producerSimilarId, producerStudioId } from '../../../kernel/fake/producer-history';
import { CandidateReaderBoundary } from '../../../subject/candidate-lifetime';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';

function RecoveryStory({ scenario = 'later' }: { scenario?: RecoveryExample | 'sparse' }) {
  const locale = getLocale();
  const example = useMemo(() => {
    const value = producerRecoveryExample(scenario === 'sparse' ? 'later' : scenario, locale);
    if (scenario === 'sparse') value.first.rows = [];
    const row = value.first.rows[0];
    if (row?.summary?.label)
      row.summary.label.value +=
        ' · International Archive for Animation Production and Film Restoration — アニメーション制作・フィルム修復資料室';
    return value;
  }, [scenario, locale]);
  return (
    <PatternStory path={`/subjects/${example.fixture.id}/paper-lantern-studio/producer`} visitor="Signed In">
      <AppShell>
        <div className="mx-auto w-full min-w-0 px-4 py-8 sm:px-8">
          <CandidateReaderBoundary
            observed={{ state: 'signed-in', subject: 'producer-example-reader', csrfToken: 'example' }}
            address={`${example.fixture.id}:${locale}`}
          >
            <ProducerHistoryPage
              id={example.fixture.id}
              locale={locale}
              initial={example.first}
              transport={example.transport}
              search={async () => []}
            />
          </CandidateReaderBoundary>
        </div>
      </AppShell>
    </PatternStory>
  );
}

function UnsupportedContextStory() {
  const locale = getLocale();
  const id = '00000000-0000-4000-8000-00000000d811';
  const context = '00000000-0000-4000-8000-00000000d812';
  return (
    <PatternStory path={`/subjects/${id}/paper-lantern-studio/producer?context=${context}`} visitor="Signed In">
      <AppShell>
        <div className="mx-auto w-full min-w-0 px-4 py-8 sm:px-8">
          <ProducerHistoryOriginChoice
            id={id}
            locale={locale}
            returnTo={`/${locale}/subjects/${id}/paper-lantern-studio?context=${context}#connections`}
          />
        </div>
      </AppShell>
    </PatternStory>
  );
}

function OversizedHistoryReturnStory() {
  const locale = getLocale();
  const id = '00000000-0000-4000-8000-00000000d811';
  const context = '00000000-0000-4000-8000-00000000d812';
  const history = organizationHistoryVisitReturnFragment({
    holder: id,
    context,
    locale,
    property: 'wdt:P749',
    candidate: '00000000-0000-4000-8000-00000000d813',
    revision: 1,
    release: 'organization-release',
    focus: 'pointer',
  });
  const currentHref = `/${locale}/subjects/${id}/${'history-'.repeat(250)}?context=${context}${history}`;
  return (
    <PatternStory path={`/subjects/${id}`} visitor="Signed Out">
      <AppShell>
        <div className="mx-auto w-full min-w-0 px-4 py-8 sm:px-8">
          <ProducerHistoryEntry
            id={id}
            label="Paper Lantern Studio"
            locale={locale}
            context={context}
            currentHref={currentHref}
          />
        </div>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Organizations/Producer History Recovery',
  id: 'pages-catalogue-producer-history-recovery',
  component: RecoveryStory,
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        desktop1440: { name: 'Desktop 1440', styles: { width: '1440px', height: '1000px' }, type: 'desktop' },
      },
    },
    docs: {
      description: {
        component:
          'Mounted producer-history and RelationEditor with authored native-shaped responses. The global theme and locale controls apply. Controller execution owns browser and native acceptance.',
      },
    },
  },
} satisfies Meta<typeof RecoveryStory>;
export default meta;
type Story = StoryObj<typeof meta>;
async function historyReader(canvasElement: HTMLElement) {
  const article = await within(canvasElement).findByRole('article', { name: m.producer_history_title() });
  return within(article);
}

type Reader = Awaited<ReturnType<typeof historyReader>>;

async function turnPage(reader: Reader, name: ReturnType<typeof visitedPageName>, key = '{Enter}') {
  const navigation = await reader.findByRole('navigation', { name: m.producer_history_title() });
  const button = within(navigation).getByRole('button', { name });
  await expect(button).toBeEnabled();
  button.focus();
  await expect(button).toHaveFocus();
  await userEvent.keyboard(key);
}

async function currentContinuation(reader: Reader) {
  const position = await reader.findByText(m.producer_history_later_page());
  const page = within(position.closest('section')!);
  await expect(page.getByRole('heading', { level: 2, name: m.producer_history_parent() })).toHaveFocus();
  const organization = page.getByRole('link', {
    name: /^(Lantern Studio Inc|灯籠スタジオ株式会社)$/,
  }) as HTMLAnchorElement;
  await expect(organization.pathname).toContain('/subjects/' + producerSimilarId + '/');
  await expect(organization.pathname).toMatch(/\/producer$/);
  const navigation = within(page.getByRole('navigation', { name: m.producer_history_title() }));
  await expect(navigation.getByRole('button', { name: visitedPageName('previous') })).toBeEnabled();
  await expect(navigation.queryByRole('button', { name: visitedPageName('next') })).toBeNull();
  await expect(page.queryByText(m.producer_history_incomplete())).toBeNull();
  const back = reader.getByRole('link', { name: m.producer_history_back() }) as HTMLAnchorElement;
  await expect(back).toBeVisible();
  await expect(back.pathname).toContain('/subjects/' + producerStudioId + '/');
}

export const FirstReadableHistory: Story = {
  args: { scenario: 'sparse' },
  play: async ({ canvasElement }) => {
    const reader = await historyReader(canvasElement);
    await expect(
      await reader.findByRole('link', { name: /^(Lantern Studio Inc|灯籠スタジオ株式会社)$/ }),
    ).toBeVisible();
    await expect(reader.queryByText(m.producer_history_empty())).toBeNull();
    await expect(reader.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
  },
};
export const CurrentLaterPage: Story = {
  play: async ({ canvasElement }) => {
    const reader = await historyReader(canvasElement);
    await reader.findByText(m.producer_history_first_page());
    await turnPage(reader, visitedPageName('next'));
    await currentContinuation(reader);
    await turnPage(reader, visitedPageName('previous'), ' ');
    await reader.findByText(m.producer_history_first_page());
    await expect(reader.getByRole('heading', { level: 2, name: m.producer_history_parent() })).toHaveFocus();
    await turnPage(reader, visitedPageName('next'));
    await currentContinuation(reader);
  },
};
export const FailedReadWithRecovery: Story = {
  args: { scenario: 'failed' },
  play: async ({ canvasElement }) => {
    const reader = await historyReader(canvasElement);
    await turnPage(reader, visitedPageName('next'));
    await expect(await reader.findByRole('alert')).toHaveTextContent(m.producer_history_unavailable());
    await expect(reader.queryByRole('navigation', { name: m.producer_history_title() })).toBeNull();
    await expect(reader.queryByRole('list')).toBeNull();
    const retry = reader.getByRole('button', { name: m.producer_history_retry() });
    await expect(retry).toBeVisible();
    await expect(reader.getByRole('button', { name: m.producer_history_restart() })).toBeVisible();
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await currentContinuation(reader);
    await expect(reader.queryByRole('alert')).toBeNull();
  },
};
export const CorrectionReaderRetired: Story = {
  name: 'Return from a changed correction',
  args: { scenario: 'retired' },
  play: async ({ canvasElement }) => {
    const reader = await historyReader(canvasElement);
    const row = within(await reader.findByRole('listitem'));
    await userEvent.click(row.getByRole('button', { name: m.producer_history_correct() }));
    const correction = within(await reader.findByRole('region', { name: m.producer_history_correction_context() }));
    await userEvent.click(await correction.findByRole('button', { name: m.relation_open() }));
    await turnPage(reader, visitedPageName('next'));
    await correction.findByRole('heading', { name: m.producer_history_correction_retired() });
    await expect(reader.queryByRole('region', { name: m.relation_title() })).toBeNull();
    const dismiss = correction.getByRole('button', { name: m.producer_history_retired_close() });
    await expect(dismiss).toBeVisible();
    await userEvent.click(dismiss);
    await expect(reader.queryByRole('region', { name: m.producer_history_correction_context() })).toBeNull();
    await expect(reader.getByRole('alert')).toHaveTextContent(m.producer_history_unavailable());
  },
};

export const UnsupportedContextOffersPublicReturnAndGlobal: Story = {
  render: () => <UnsupportedContextStory />,
};

export const OversizedHistoryReturnUsesOverview: Story = {
  render: () => <OversizedHistoryReturnStory />,
};
