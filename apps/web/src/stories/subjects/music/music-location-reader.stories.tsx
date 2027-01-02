import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { musicReleaseReturnHref } from '../../../features/catalogue/music-release-reader/navigation';
import { MusicLocationReader } from '../../../features/catalogue/music-location-reader/view';
import type { MusicLocationTransport } from '../../../features/catalogue/music-location-reader/model';
import { musicLocationExample, type MusicLocationExample } from './music-location-examples';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

type Scenario =
  | MusicLocationExample
  | 'returned-occurrence'
  | 'retained-failed-navigation'
  | 'current-refresh'
  | 'retired-reading';
function MusicLocationStory({ scenario = 'admitted-place' }: { scenario?: Scenario }) {
  const locale = getLocale();
  const [recovery, setRecovery] = useState<{ generation: number; stream?: string | undefined }>({ generation: 0 });
  const base =
    scenario === 'returned-occurrence' ||
    scenario === 'retained-failed-navigation' ||
    scenario === 'current-refresh' ||
    scenario === 'retired-reading'
      ? 'admitted-place'
      : scenario;
  const fixture = useMemo(() => musicLocationExample(base, locale), [base, locale, recovery.generation]);
  const transport = useMemo<MusicLocationTransport>(
    () => async (address) => {
      if (scenario === 'retained-failed-navigation' && address.stream === 'in:schema:location')
        return { ok: false, reason: 'unavailable' };
      if (scenario === 'current-refresh' && recovery.generation === 0 && address.stream === 'in:schema:location')
        return { ok: false, reason: 'stale' };
      if (scenario === 'returned-occurrence') {
        // A return must open the exact occurrence. Forward navigation later crosses an empty page.
        const sparse = 'opaque:music-location/events/sparse';
        const page = await fixture.read(address.cursor === sparse ? { ...address, cursor: undefined } : address);
        if (page.ok && page.next)
          return address.cursor === sparse ? { ...page, rows: [], session: 'after-empty' } : { ...page, next: sparse };
        if (address.cursor && address.session && address.session !== 'after-empty')
          return { ok: false, reason: 'invalid' };
        return page;
      }
      return fixture.read(address);
    },
    [fixture, scenario, recovery.generation],
  );
  const title = Object.values(fixture.public.subject.labels)[0] ?? 'Music context';
  // Restore an occurrence outside the five-row preview.
  const row = fixture.nextInverse.links.at(-1)!;
  const currentHref =
    scenario === 'returned-occurrence'
      ? musicReleaseReturnHref({
          address: {
            id: fixture.address.id,
            context: fixture.address.context,
            stream: 'in:schema:location',
            cursor: 'opaque:music-location/events/next',
          },
          locale,
          label: title,
          revision: fixture.address.revision,
          digest: fixture.address.release,
          focus: { holder: row.subject, statementId: row.statement },
        })
      : undefined;
  return (
    <PatternStory path={`/subjects/${fixture.address.id}/music-context`} visitor="Signed Out">
      <AppShell>
        <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
          <h1 className="text-3xl font-semibold">{title}</h1>
          <MusicLocationReader
            currentHref={currentHref}
            subject={fixture.public}
            context={fixture.address.context}
            source={fixture.source}
            reader={scenario === 'retired-reading' ? '00000000-0000-4000-8000-000000000099' : null}
            locale={locale}
            transport={transport}
            refresh={async (stream) => setRecovery({ generation: recovery.generation + 1, stream })}
            restoreStream={
              recovery.stream ?? (base === 'admitted-place' && !currentHref ? 'out:schema:containedInPlace' : undefined)
            }
          />
        </div>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Music/Places, Events and Instruments',
  id: 'pages-catalogue-music-location-details',
  component: MusicLocationStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Explore a venue, area, event or instrument and its related subjects.',
      },
    },
  },
} satisfies Meta<typeof MusicLocationStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const AdmittedPlace: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.music_context_place());
    await userEvent.click(await canvas.findByText(m.subject_relations_more()));
    await userEvent.click(await canvas.findByRole('button', { name: 'Venue for' }));
    const target = await canvas.findByRole('link', { name: /concert/i });
    await expect(target).toHaveAttribute('href', expect.stringContaining('/en/subjects/'));
    await expect(target).not.toHaveAttribute('target');
    const destination = new URL(target.getAttribute('href')!, 'https://rezics.invalid');
    const origin = new URL(destination.searchParams.get('via')!, 'https://rezics.invalid');
    await expect(origin.searchParams.get('musicReturnStream')).toBe('in:schema:location');
    await expect(origin.searchParams.get('musicReturnHolder')).toBe(destination.pathname.split('/')[3]);
    await expect(canvas.getByRole('button', { name: 'Venue for' })).toBeVisible();
    await expect(canvas.getByText(/2024/, { selector: '[data-time-state=supported] > span' })).toBeVisible();
  },
};
export const ReturnedOccurrence: Story = {
  args: { scenario: 'returned-occurrence' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await canvas.findByRole('link', { name: 'Winter recital' });
    await expect(row).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Harbour concert' })).toBeNull();
    const target = new URL(row.getAttribute('href')!, 'https://rezics.invalid');
    const origin = new URL(target.searchParams.get('via')!, 'https://rezics.invalid');
    await expect(origin.searchParams.get('musicReturnCursor')).toBe('opaque:music-location/events/next');
    const first = canvas.getByRole('button', { name: visitedPageName('first') });
    await expect(first).toBeEnabled();
    await expect(canvas.getByText(m.music_location_restored())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
  },
};
export const RevisitWithPreviousPage: Story = {
  args: { scenario: 'returned-occurrence' },
  tags: ['!dev'],
  play: async ({ canvas, userEvent }) => {
    const returned = await canvas.findByRole('link', { name: 'Winter recital' });
    await expect(returned).toHaveFocus();
    canvas.getByRole('button', { name: visitedPageName('first') }).focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('link', { name: 'Harbour concert' });
    await expect(canvas.getByRole('heading', { name: 'Venue for' })).toHaveFocus();

    canvas.getByRole('button', { name: visitedPageName('next') }).focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('link', { name: 'River concert' });
    await expect(canvas.getByRole('button', { name: visitedPageName('previous') })).toBeEnabled();
    await expect(canvas.queryByText(m.music_location_restored())).toBeNull();
    await expect(canvas.queryByRole('link', { name: 'Winter recital' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: visitedPageName('previous') }));
    await expect(await canvas.findByRole('link', { name: 'Harbour concert' })).toBeVisible();
  },
};
export const AdmittedEvent: Story = { args: { scenario: 'admitted-event' } };
export const AdmittedArea: Story = { args: { scenario: 'admitted-area' } };
export const AdmittedInstrument: Story = { args: { scenario: 'admitted-instrument' } };
export const SparseSubject: Story = { args: { scenario: 'sparse' } };
export const HiddenDestination: Story = { args: { scenario: 'hidden-target' } };
export const UnsupportedType: Story = { args: { scenario: 'unsupported' } };
export const RetiredObservation: Story = { args: { scenario: 'retired' } };

export const RetainedFailedNavigation: Story = {
  args: { scenario: 'retained-failed-navigation' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText(m.subject_relations_more()));
    await userEvent.click(await canvas.findByRole('button', { name: 'Venue for' }));
    await expect(canvas.getByRole('button', { name: m.music_location_retry() })).toBeVisible();
    await expect(canvas.getByText(m.music_location_retained_help())).toBeVisible();
  },
};
export const CurrentSubjectRefresh: Story = {
  args: { scenario: 'current-refresh' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText(m.subject_relations_more()));
    await userEvent.click(await canvas.findByRole('button', { name: 'Venue for' }));
    await expect(canvas.getByRole('button', { name: m.music_location_refresh() })).toBeVisible();
  },
};

export const RetiredReading: Story = { args: { scenario: 'retired-reading' } };
