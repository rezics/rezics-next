import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { MusicReleaseReader } from '../../../features/catalogue/music-release-reader/view';
import {
  musicReleaseExample,
  musicAddress,
  type MusicReleaseExample,
} from '../../../features/catalogue/music-release-reader/examples';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

function MusicReleaseStory({
  scenario = 'admitted',
  longTitle = false,
}: {
  scenario?: MusicReleaseExample;
  longTitle?: boolean;
}) {
  const locale = getLocale();
  const fixture = useMemo(() => {
    const example = musicReleaseExample(scenario, locale);
    if (longTitle)
      for (const row of example.first.relations) {
        if (row.summary?.label)
          row.summary.label.value =
            'Harbour at low tide — restoration from the original concert tapes · ' + '港の夜明け'.repeat(18);
      }
    return example;
  }, [scenario, locale, longTitle]);
  return (
    <PatternStory path={`/subjects/${musicAddress.id}/harbour-sessions`} visitor="Signed Out">
      <AppShell>
        <main className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
          <h1 className="text-3xl font-semibold">Harbour sessions · Japan CD edition</h1>
          <MusicReleaseReader
            {...musicAddress}
            locale={locale}
            source={fixture}
            reader={null}
            transport={fixture.read}
          />
        </main>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Subjects/Music/Music Release Reader',
  id: 'pages-catalogue-music-release-reader',
  component: MusicReleaseStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Configured source examples through the installed generated relations client. These examples do not publish a native Release or establish native/rendered acceptance.',
      },
    },
  },
} satisfies Meta<typeof MusicReleaseStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AdmittedEdition: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const occurrences = await canvas.findAllByRole('button', { name: new RegExp(m.music_release_inspect()) });
    await expect(occurrences).toHaveLength(2);
    const occurrence = occurrences[1]!;
    occurrence.focus();
    await userEvent.keyboard('{Enter}');
    const inspector = canvas.getByRole('region', { name: new RegExp(m.music_release_occurrence()) });
    await expect(within(inspector).getByRole('link', { name: m.album_tracks_open() })).toHaveAttribute(
      'target',
      '_blank',
    );
    await expect(inspector.closest('li')).toBe(occurrence.closest('li'));
    await expect(within(inspector).getByRole('heading', { level: 3 })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(occurrence).toHaveFocus();
    await expect(occurrence).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(canvas.getByRole('button', { name: m.work_parts_more() }));
    await canvas.findByText(m.album_tracks_complete());
    await userEvent.click(canvas.getByRole('button', { name: m.album_tracks_previous() }));
    await canvas.findAllByRole('button', { name: new RegExp(m.music_release_inspect()) });
  },
};
export const MissingConfiguration: Story = { args: { scenario: 'unconfigured' } };
export const UnavailableContinuation: Story = {
  args: { scenario: 'continuation-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const next = await canvas.findByRole('button', { name: m.work_parts_more() });
    await userEvent.click(next);
    await canvas.findByText(m.music_release_window_unavailable());
    await expect(canvas.getAllByRole('button', { name: new RegExp(m.music_release_inspect()) }).length).toBe(2);
  },
};
export const ExplicitTba: Story = { args: { scenario: 'tba' } };
export const EmptyAssociations: Story = { args: { scenario: 'empty' } };

export const LongRepeatedRecording: Story = {
  args: { longTitle: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const buttons = await canvas.findAllByRole('button', { name: /Harbour at low tide/ });
    await expect(buttons).toHaveLength(2);
    await userEvent.click(buttons[1]!);
    const row = buttons[1]!.closest('li')!;
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
    await expect(within(row).queryByRole('link', { name: m.album_tracks_correction() })).toBeNull();
  },
};
