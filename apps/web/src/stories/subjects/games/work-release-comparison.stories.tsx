import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import {
  longCitation,
  longPublisher,
  longReleaseTitle,
  longVersion,
  workReleaseComparisonExample,
  type ComparisonExample,
} from './work-release-comparison-example';
import type { GameReaderTransport } from '../../../features/catalogue/game-reader/model';
import { GameWork } from '../../../features/catalogue/game-reader/view';
import { WorkReadingBinding } from '../../../features/pages/work-reading-binding';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

function WorkReleaseComparisonStory({ scenario = 'partial' }: { scenario?: ComparisonExample }) {
  const locale = getLocale();
  const fixture = useMemo(() => workReleaseComparisonExample(scenario, locale), [scenario, locale]);
  const transport = useMemo<GameReaderTransport>(
    () => async (address) => {
      if (scenario === 'sparse' && address.cursor === 'current-release')
        return workReleaseComparisonExample('partial', locale).read(address);
      if (scenario === 'retirement' && address.cursor)
        fixture.respond({ ...fixture.last, workReleaseCards: { state: 'available', cards: [] } });
      return fixture.read(address);
    },
    [fixture, locale, scenario],
  );
  return (
    <PatternStory path={`/subjects/${fixture.address.id}/harbour-game`} visitor="Signed Out">
      <AppShell>
        <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
          <h1 className="text-3xl font-semibold">Harbour game</h1>
          <WorkReadingBinding>
            <GameWork {...fixture.address} locale={locale} source={fixture} reader={null} transport={transport} />
          </WorkReadingBinding>
        </div>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Games/Release Comparison',
  id: 'pages-catalogue-work-release-comparison',
  component: WorkReleaseComparisonStory,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof WorkReleaseComparisonStory>;
export default meta;
type Story = StoryObj<typeof meta>;

// Storybook dispatches untrusted keys. Exercise real tab order and activate the native control
// with a click. Browser review separately covers both trusted Enter and Space default actions.
async function openDisclosure(summary: HTMLElement) {
  const details = summary.closest('details')!;
  await expect(details).not.toHaveAttribute('open');
  await expect(summary).toBeVisible();
  summary.focus();
  await expect(summary).toHaveFocus();
  await userEvent.click(summary);
  await expect(details).toHaveAttribute('open');
  return details;
}

async function editions(canvasElement: HTMLElement) {
  const summary = await within(canvasElement).findByText(m.subject_releases(), {
    selector: '[data-slot="game-release-destination"] > summary',
  });
  const details = await openDisclosure(summary);
  const canvas = within(details);
  await expect(canvas.getByRole('region', { name: m.subject_releases() })).toBeVisible();
  return canvas;
}

async function compare(canvasElement: HTMLElement) {
  const releases = await editions(canvasElement);
  const summary = await releases.findByText(m.game_reader_compare_title(), { selector: 'summary' });
  const row = summary.closest<HTMLElement>('[data-slot="game-release-membership"]')!;
  const preview = row.querySelector<HTMLElement>('[data-slot="game-release-attributes"]')!;
  await expect(preview).toBeVisible();
  await expect(preview).toHaveTextContent('Windows');
  const facts = summary.closest('details')!.querySelector<HTMLElement>('[data-slot="fact-rows"]')!;
  await expect(facts).not.toBeVisible();
  const details = await openDisclosure(summary);
  await expect(facts).toBeVisible();
  summary.focus();
  await userEvent.tab();
  await expect(within(facts).getByRole('link', { name: 'Windows' })).toHaveFocus();
  await userEvent.tab({ shift: true });
  await expect(summary).toHaveFocus();
  return { row, preview, facts, details };
}

async function inspectAssociation(row: HTMLElement) {
  const scope = within(row);
  const inspect = scope.getByRole('button', { name: m.game_reader_inspect() });
  await expect(inspect).toHaveAttribute('aria-expanded', 'false');
  inspect.focus();
  await userEvent.keyboard('{Enter}');
  const panel = await scope.findByRole('region', { name: m.game_reader_inspection() });
  await expect(inspect).toHaveAttribute('aria-expanded', 'true');
  await expect(inspect).toHaveAttribute('aria-controls', panel.id);
  await expect(within(panel).getByRole('heading', { name: m.game_reader_inspection() })).toHaveFocus();
  return { inspect, panel };
}

async function assertFits(element: HTMLElement) {
  await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
}

export const PartialReleaseDate: Story = {
  play: async ({ canvasElement }) => {
    const { row, preview, facts, details } = await compare(canvasElement);
    for (const section of [preview, facts]) {
      const date = section.querySelector('time')!;
      await expect(date).toBeVisible();
      await expect(date).toHaveAttribute('datetime', '2024-05');
    }
    await expect(within(facts).getByRole('link', { name: 'Harbour Digital' })).toBeVisible();
    await assertFits(row);
    const { inspect, panel } = await inspectAssociation(row);
    const close = within(panel).getByRole('button', { name: m.game_reader_close_inspection() });
    close.focus();
    await userEvent.keyboard('{Enter}');
    await expect(inspect).toHaveFocus();
    await expect(inspect).toHaveAttribute('aria-expanded', 'false');
    await expect(within(row).queryByRole('region', { name: m.game_reader_inspection() })).toBeNull();
    await expect(details).toHaveAttribute('open');
    await expect(facts).toBeVisible();
  },
};

export const LongReleaseEvidence: Story = {
  args: { scenario: 'long' },
  play: async ({ canvasElement }) => {
    const { row, facts } = await compare(canvasElement);
    const title = within(row).getByRole('heading', { name: longReleaseTitle });
    const publisher = () => within(facts).getByRole('link', { name: longPublisher });
    await expect(publisher()).toBeVisible();
    const { panel, inspect } = await inspectAssociation(row);
    const summary = within(panel).getByText(m.game_reader_evidence(), { selector: 'summary' });
    const evidence = await openDisclosure(summary);
    await expect(evidence).toHaveTextContent(longVersion);
    const citation = within(evidence).getByRole('link', { name: longCitation });
    await expect(citation).toHaveAttribute('href', longCitation);
    for (const element of [row, title, publisher(), panel, evidence, citation]) {
      await expect(element).toBeVisible();
      await assertFits(element);
    }
    await userEvent.click(inspect);
    await expect(within(row).queryByRole('region', { name: m.game_reader_inspection() })).toBeNull();
    await expect(inspect).toHaveAttribute('aria-expanded', 'false');
    await expect(evidence).toHaveAttribute('open');
    await expect(within(evidence).getByRole('link', { name: longCitation })).toBeVisible();
    await expect(publisher()).toBeVisible();
  },
};

export const TbaReleaseDate: Story = {
  args: { scenario: 'tba' },
  play: async ({ canvasElement }) => {
    const { preview, facts } = await compare(canvasElement);
    for (const section of [preview, facts]) {
      await expect(within(section).getByText(m.release_fidelity_date_tba())).toBeVisible();
      await expect(section.querySelector('time')).toBeNull();
    }
  },
};
export const WithheldAgeRating: Story = {
  args: { scenario: 'withheld' },
  play: async ({ canvasElement }) => {
    const { facts } = await compare(canvasElement);
    const age = within(facts).getByText(m.game_reader_compare_age_label()).closest('[data-slot="fact-row"]')!;
    await expect(age).toHaveTextContent(m.game_reader_compare_withheld());
    await expect(age.querySelector('a,summary')).toBeNull();
    await expect(within(facts).getByRole('link', { name: 'Harbour Digital' })).toBeVisible();
  },
};
export const UnavailableViewerAdvice: Story = {
  args: { scenario: 'advice-unavailable' },
  play: async ({ canvasElement }) => {
    const { facts } = await compare(canvasElement);
    await expect(within(canvasElement).getByText(m.game_reader_advice_unavailable())).toBeVisible();
    await expect(within(facts).getByRole('link', { name: 'Harbour Digital' })).toBeVisible();
  },
};
export const SparseReleaseWindow: Story = {
  args: { scenario: 'sparse' },
  play: async ({ canvasElement }) => {
    const releases = await editions(canvasElement);
    await expect(await releases.findByRole('button', { name: m.game_reader_inspect() })).toBeVisible();
    await expect(releases.queryByText(m.game_reader_editions_empty())).toBeNull();
    await expect(releases.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
  },
};
export const RetiredComparisonAfterContinuation: Story = {
  args: { scenario: 'retirement' },
  play: async ({ canvasElement }) => {
    const { row } = await compare(canvasElement);
    const { panel } = await inspectAssociation(row);
    const releases = within(row.closest<HTMLDetailsElement>('details[data-slot="game-release-destination"]')!);
    await userEvent.click(releases.getByRole('button', { name: visitedPageName('next') }));
    await expect(await releases.findByText(m.game_reader_editions_empty())).toBeVisible();
    await expect(panel).not.toBeInTheDocument();
    await expect(row).not.toBeInTheDocument();
    await expect(releases.queryByText(m.game_reader_compare_title())).not.toBeInTheDocument();
  },
};
export const ReleaseDetailReturn: Story = {
  play: async ({ canvasElement }) => {
    const { row, details } = await compare(canvasElement);
    const detail = within(row).getByRole('link', { name: m.game_reader_release_detail() });
    await expect(detail).not.toHaveAttribute('target');
    const url = new URL(detail.getAttribute('href')!, document.baseURI);
    await expect(url.pathname).toMatch(/\/release$/);
    await expect(url.searchParams.get('via')).toContain('#game-item-release-');
    await expect(details).toHaveAttribute('open');
    await expect(within(row).getByText(m.game_reader_compare_title())).toBeVisible();
  },
};
