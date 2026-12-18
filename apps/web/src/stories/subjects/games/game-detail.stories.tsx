import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { GameWork } from '../../../features/catalogue/game-reader/view';
import { WorkReadingBinding } from '../../../features/pages/work-reading-binding';
import { gameExample, type GameExample } from '../../../features/catalogue/game-reader/examples';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

function GameWorkStory({ scenario = 'work' }: { scenario?: GameExample }) {
  const locale = getLocale();
  const fixture = useMemo(() => gameExample(scenario, locale), [scenario, locale]);
  return (
    <PatternStory path={`/subjects/${fixture.address.id}/harbour-game`} visitor="Signed Out">
      <AppShell>
        <main className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
          <h1 className="text-3xl font-semibold">Harbour game</h1>
          <WorkReadingBinding>
            <GameWork {...fixture.address} locale={locale} source={fixture} reader={null} transport={fixture.read} />
          </WorkReadingBinding>
        </main>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Subjects/Games/Game Work Sections',
  tags: ['api-owner'],
  id: 'pages-catalogue-game-facts',
  component: GameWorkStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Focused examples for catalogue facts, platform support, release evidence, and unavailable pages. Open Works for the complete game page.',
      },
    },
  },
} satisfies Meta<typeof GameWorkStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const WorkFacts: Story = { name: 'Work facts and exact release', args: { scenario: 'work' } };
export const VisualNovelUnsupportedPlatform: Story = {
  name: 'Visual novel with unsupported platform',
  args: { scenario: 'visual-novel' },
};
export const ExplicitTba: Story = { name: 'Explicit TBA', args: { scenario: 'tba' } };
export const Empty: Story = { name: 'Empty', args: { scenario: 'empty' } };
export const MissingConfiguration: Story = {
  name: 'Missing configuration',
  args: { scenario: 'unconfigured' },
};
export const UnavailableContinuation: Story = {
  name: 'Unavailable continuation',
  args: { scenario: 'continuation-unavailable' },
};
