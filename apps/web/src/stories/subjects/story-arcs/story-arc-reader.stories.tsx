import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages';
import { StoryArcReader } from '../../../features/catalogue/story-arc-reader/view';
import { arcExample, arcAddress, type ArcExample } from '../../../features/catalogue/story-arc-reader/examples';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { MangaShowcase } from '../manga/manga-showcase';

function ArcStory({ scenario = 'admitted' }: { scenario?: ArcExample }) {
  const locale = getLocale();
  const fixture = useMemo(() => arcExample(scenario, locale), [scenario, locale]);
  return (
    <PatternStory path={`/subjects/${arcAddress.id}/harbour-arc`} visitor="Signed Out">
      <AppShell>
        <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
          <h1 className="text-3xl font-semibold">Harbour arc</h1>
          <StoryArcReader
            arcSubject
            {...arcAddress}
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
  title: 'Subjects/Story Arcs/Members and appearances',
  id: 'pages-catalogue-story-arc-details',
  component: ArcStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Browse works and their character appearances, including missing relationships and interrupted page loads.',
      },
    },
  },
} satisfies Meta<typeof ArcStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const OrderedWorksAndQualifiedAppearances: Story = { render: () => <MangaShowcase entry="arc" /> };
export const SpoilerBoundaries: Story = {
  play: async ({ canvasElement }) => {
    const reader = within(await within(canvasElement).findByRole('region', { name: m.arc_reader_works() }));
    const toggle = await reader.findByRole('button', { name: m.subject_spoiler_show() });
    const preview = () => canvasElement.querySelector('[data-slot="spoiler-blur-placeholder"]');
    await expect(preview()?.getBoundingClientRect().width).toBeGreaterThan(0);
    await userEvent.click(toggle);
    const work = reader.getByRole('link', { name: 'Earlier title' });
    await userEvent.click(within(work.closest('li')!).getByRole('button', { name: m.arc_reader_characters() }));
    await expect(reader.findByRole('button', { name: m.subject_spoiler_show() })).resolves.toBeVisible();
    await userEvent.click(toggle);
    await expect(reader.queryByRole('button', { name: m.arc_reader_back() })).toBeNull();
    await expect(work).not.toBeInTheDocument();
    await expect(preview()?.getBoundingClientRect().width).toBeGreaterThan(0);
  },
};
export const MissingConfiguration: Story = { args: { scenario: 'unsupported' } };
export const UnavailableContinuation: Story = {
  render: () => <MangaShowcase entry="arc" interruption="unavailable" />,
};
