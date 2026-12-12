import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { pickText } from '@rezics/composition';
import { CandidateStory } from '../../../subject/candidate-story';
import { m } from '../../../paraglide/messages.js';
import definitions from '../../../kernel/recorded/definitions-release.json';
import { AppShell } from '../../../shell/shell';
import { pagePaths, PatternStory } from '../../page';
import { getLocale } from '../../../paraglide/runtime.js';
import { selectSharedOption } from '../../support/shared-select-interaction';

const meta = {
  title: 'Catalogue/Changes and Corrections/Review on Subject Page',
  id: 'pages-subjects-candidate-review',
  component: CandidateStory,
  args: { page: true },
  decorators: [
    (Story) => (
      <PatternStory visitor="Signed In" path={pagePaths.subject}>
        <AppShell>
          <Story />
        </AppShell>
      </PatternStory>
    ),
  ],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof CandidateStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ReviewImportedSuggestion: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const region = within(await canvas.findByRole('region', { name: m.candidate_title() }));
    await userEvent.click(region.getByRole('button', { name: m.candidate_entry() }));
    await selectSharedOption(
      await region.findByRole('combobox', { name: m.candidate_field() }),
      pickText(definitions.release.properties['schema:datePublished'].labels, getLocale()).text,
    );
    await userEvent.click(await region.findByRole('button', { name: m.candidate_review() }));
    expect(region.getByRole('heading', { name: m.candidate_current() })).toBeTruthy();
    expect(canvas.getByRole('heading', { level: 1 })).toBeTruthy();
  },
};

// Page states reuse the review pattern's interactions and the ordinary subject shell.
import {
  RejectSuggestion as reject,
  RankedSelection as ranked,
  StaleRankedSelection as stale,
} from './subject-candidate-review.stories';
export const RejectSuggestion: Story = { ...reject, args: { ...reject.args, page: true } };
export const RankedSelection: Story = { ...ranked, args: { ...ranked.args, page: true } };
export const StaleRankedSelection: Story = { ...stale, args: { ...stale.args, page: true } };
