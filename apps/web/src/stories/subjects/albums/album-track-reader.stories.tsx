import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { AlbumTrackReader } from '../../../features/catalogue/album-track-reader/view';
import {
  albumTrackExample,
  exampleAddress,
  type AlbumTrackExample,
} from '../../../features/catalogue/album-track-reader/examples';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

function AlbumContentsStory({ scenario = 'admitted' }: { scenario?: AlbumTrackExample }) {
  const locale = getLocale();
  const fixture = useMemo(() => albumTrackExample(scenario, locale), [scenario, locale]);
  return (
    <PatternStory path={`/subjects/${exampleAddress.id}/harbour-sessions`} visitor="Signed Out">
      <AppShell>
        <div className="mx-auto min-w-0 max-w-5xl space-y-6">
          <h1 className="text-3xl font-semibold">Harbour sessions</h1>
          <AlbumTrackReader
            {...exampleAddress}
            locale={locale}
            source={fixture}
            reader={null}
            transport={fixture.read}
          />
        </div>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Subjects/Albums/Album Contents Reader',
  id: 'pages-catalogue-album-contents-reader',
  component: AlbumContentsStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Configured source examples through the installed generated relations client. These examples do not publish a native Release or establish native/rendered acceptance.',
      },
    },
  },
} satisfies Meta<typeof AlbumContentsStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AdmittedMemberships: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const memberships = await canvas.findAllByRole('button', { name: new RegExp(m.album_tracks_inspect()) });
    await expect(memberships.length).toBe(3);
    const chosen = memberships[2]!;
    await expect(chosen.closest('li')).toHaveTextContent('Disc 2');
    chosen.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvasElement.querySelector('[data-slot="album-track-inspection"]')?.closest('li')).toBe(
      chosen.closest('li'),
    );
    const credit = await canvas.findByRole('link', { name: /Mara Lin/ });
    await expect(credit.closest('li')).toBe(chosen.closest('li'));
    await expect(credit).toHaveAttribute('target', '_blank');
    await expect(credit).toHaveAttribute('rel', 'noopener');
    credit.addEventListener('click', (event) => event.preventDefault(), { once: true });
    credit.focus();
    await userEvent.keyboard('{Enter}');
    credit.blur();
    window.dispatchEvent(new Event('focus'));
    await expect(credit).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(chosen).toHaveFocus();
    await userEvent.click(chosen);
    const target = await canvas.findByRole('link', { name: m.album_tracks_open() });
    await expect(target).toHaveAttribute('target', '_blank');
    await expect(canvasElement.querySelector('[data-slot="album-track-inspection"]')).not.toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.work_parts_more() }));
    await canvas.findByText(m.album_tracks_complete());
    await expect(canvasElement.querySelector('[data-slot="album-track-inspection"]')).toBeNull();
  },
};
export const MissingConfiguration: Story = { args: { scenario: 'unconfigured' } };
export const UnavailableContinuation: Story = {
  args: { scenario: 'continuation-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const membership = (await canvas.findAllByRole('button', { name: new RegExp(m.album_tracks_inspect()) }))[0]!;
    await userEvent.click(membership);
    const next = await canvas.findByRole('button', { name: m.work_parts_more() });
    await userEvent.click(next);
    await canvas.findByText(m.album_tracks_next_unavailable());
    await expect(canvas.getAllByRole('link', { name: m.album_tracks_open() }).length).toBe(1);
    await expect(canvasElement.querySelector('[data-slot="album-track-inspection"]')).not.toBeNull();
  },
};
export const Withheld: Story = { args: { scenario: 'withheld' } };
