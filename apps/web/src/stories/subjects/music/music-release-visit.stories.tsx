import { visitedPageName } from '../../support/visited-page-name';
import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { MusicReleaseReader } from '../../../features/catalogue/music-release-reader/view';
import { musicReleaseExample, musicAddress, releaseId, type MusicReleaseExample } from './music-release-examples';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

function MusicReleaseVisit({
  scenario = 'admitted',
  visitor = 'Signed Out',
  changed = false,
}: {
  scenario?: MusicReleaseExample;
  visitor?: 'Signed In' | 'Signed Out';
  changed?: boolean;
}) {
  const locale = getLocale();
  const fixture = useMemo(() => {
    const current = musicReleaseExample(scenario, locale);
    if (changed) current.publicRead.subject.revision = 2;
    return current;
  }, [scenario, locale, changed]);
  const address = changed
    ? {
        ...musicAddress,
        stream: 'forward:schema:track',
        expectedRevision: 1,
        expectedDigest: fixture.release.digest,
      }
    : undefined;
  const transport = useMemo(
    () => async (current: Parameters<typeof fixture.read>[0]) => {
      const result = await fixture.read(current);
      if (scenario === 'stream-unavailable' && !result.ok && result.reason === 'unavailable') fixture.recover();
      return result;
    },
    [fixture, scenario],
  );
  return (
    <PatternStory path={`/subjects/${releaseId}/harbour-sessions`} visitor={visitor}>
      <AppShell>
        <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
          <h1 className="break-words text-3xl font-semibold">Harbour sessions · Japan CD edition</h1>
          <MusicReleaseReader
            {...musicAddress}
            locale={locale}
            source={fixture}
            reader={null}
            transport={transport}
            {...(address ? { address } : {})}
          />
        </div>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Music/Music Release Visit',
  id: 'pages-catalogue-music-release-visit',
  component: MusicReleaseVisit,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Uses the retained Definition and existing Subject relation response shape. Medium and disc membership stay unavailable until their native descriptor and relation are released.',
      },
    },
  },
} satisfies Meta<typeof MusicReleaseVisit>;
export default meta;
type Story = StoryObj<typeof meta>;

export const MediumGroupingUnavailable: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).findByText(m.music_release_unconfigured())).resolves.toBeTruthy();
  },
};
export const QualifiedRecordingCredit: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const occurrences = await canvas.findAllByRole('button', { name: new RegExp(m.music_release_inspect()) });
    await userEvent.click(occurrences[1]!);
    const missingRole = await canvas.findByText(m.subject_value_unlabelled());
    await expect(missingRole.closest('a')).toBeNull();
    await expect(canvas.queryByText('lead vocals')).toBeNull();
    await userEvent.click(occurrences[0]!);
    await canvas.findByText('Mina Kato');
    await canvas.findByText('lead vocals');
    await expect(canvas.getByText(m.subject_credit_role())).toBeVisible();
    await expect(canvas.getByText(m.subject_credit_named())).toBeVisible();
    const inspection = canvasElement.querySelector<HTMLElement>('[data-slot="music-release-inspection"]')!;
    const details = await openResourceDetails(inspection, m.catalogue_technical_details());
    await expect(details.getByText(m.music_release_pinned_release())).toBeVisible();
  },
};
export const PartialDate: Story = {};
export const TbaDate: Story = { args: { scenario: 'tba' } };
export const ConcealedAssociation: Story = {
  args: { scenario: 'concealed' },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(m.music_release_withheld());
    const row = canvasElement.querySelectorAll<HTMLElement>('[data-slot="music-release-row"]')[0]!;
    await expect(row.textContent).toContain(m.music_release_withheld());
    await expect(row.querySelector('a, button, details')).toBeNull();
    await expect(row.hasAttribute('data-holder')).toBe(false);
  },
};
export const SourceUnavailable: Story = { args: { scenario: 'source-unavailable' } };
export const ExactContextReturn: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const occurrences = await canvas.findAllByRole('button', { name: new RegExp(m.music_release_inspect()) });
    await userEvent.click(occurrences[0]!);
    const target = await canvas.findByRole('link', { name: m.album_tracks_open() });
    const url = new URL(target.getAttribute('href')!, window.location.origin);
    await expect(url.searchParams.get('context')).toBe(musicAddress.context);
    await expect(url.searchParams.get('via')).toContain('musicReturnStream');
  },
};
export const ChangedReleaseOnReturn: Story = {
  args: { changed: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.music_release_changed());
    await expect(canvasElement.querySelectorAll('[data-slot="music-release-row"]').length).toBe(0);
    const current = canvas.getByRole('link', { name: m.music_release_recover() });
    const url = new URL(current.getAttribute('href')!, window.location.origin);
    await expect(url.searchParams.get('context')).toBe(musicAddress.context);
    await expect(url.searchParams.has('musicReturnRevision')).toBe(false);
  },
};
export const IndependentStreamRetryAndPrevious: Story = {
  args: { scenario: 'stream-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findAllByRole('button', { name: new RegExp(m.music_release_inspect()) });
    const inverse = canvasElement.querySelector<HTMLButtonElement>('[data-stream-key="inverse:wdt:P361"]');
    if (!inverse) throw new Error('Missing inverse recording stream');
    const toggle = inverse.closest('details')?.querySelector('summary');
    if (toggle) await userEvent.click(toggle);
    await userEvent.click(inverse);
    await canvas.findByText(m.music_release_window_unavailable());
    await expect(canvasElement.querySelectorAll('[data-slot="music-release-row"]').length).toBe(2);
    await userEvent.click(canvas.getByRole('button', { name: m.album_tracks_retry() }));
    await canvas.findByText(m.album_tracks_complete());
    await expect(canvas.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
    await expect(canvasElement.querySelectorAll('[data-slot="music-release-row"]')).toHaveLength(1);
    await expect(inverse).toHaveAttribute('aria-pressed', 'true');
  },
};

export const OrdinarySignedIn: Story = { args: { visitor: 'Signed In' } };
export const TraditionalChinese: Story = {
  globals: { locale: 'zh-Hant' },
};
export const Japanese: Story = {
  globals: { locale: 'ja' },
};
