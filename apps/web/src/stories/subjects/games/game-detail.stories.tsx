import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { GameDetail } from '../../../features/catalogue/game-reader/view';
import { WorkReadingBinding } from '../../../features/pages/work-reading-binding';
import { gameExample, type GameExample } from '../../../features/catalogue/game-reader/examples';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

function GameDetailStory({ scenario = 'work' }: { scenario?: GameExample }) {
  const locale = getLocale();
  const fixture = useMemo(() => gameExample(scenario, locale), [scenario, locale]);
  return (
    <PatternStory path={`/subjects/${fixture.address.id}/harbour-game`} visitor="Signed Out">
      <AppShell>
        <main className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
          <h1 className="text-3xl font-semibold">Harbour game</h1>
          <WorkReadingBinding>
            <GameDetail {...fixture.address} locale={locale} source={fixture} reader={null} transport={fixture.read} />
          </WorkReadingBinding>
        </main>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Subjects/Games/Game Detail Sections',
  tags: ['api-owner'],
  id: 'pages-catalogue-game-facts',
  component: GameDetailStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Focused examples for catalogue facts, platform support, release evidence, and unavailable pages. The complete visit is in Game Details.',
      },
    },
  },
} satisfies Meta<typeof GameDetailStory>;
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
