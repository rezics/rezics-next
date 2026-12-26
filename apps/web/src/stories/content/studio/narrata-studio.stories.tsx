import type { Meta, StoryObj } from '@storybook/react-vite';
import { within } from 'storybook/test';
import { getLocale } from '../../../paraglide/runtime.js';
import { choiceCopy } from '../../../studio/narrata-choice-copy';
import { NarrataStudioReview } from './narrata-studio-review';
import { PageStory } from '../../page';
import { author, placedChapterPath, prepareManuscript } from './studio-manuscript-fixture';

const meta = {
  title: 'Content/Studio/Interactive Choices',
  id: 'connected-studio-narrata-choices',
  component: NarrataStudioReview,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findAllByRole('button', { name: choiceCopy[getLocale()].edit }, { timeout: 10_000 });
  },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof NarrataStudioReview>;
export default meta;
type Story = StoryObj<typeof meta>;

const prepareChoices = prepareManuscript('branching');

export const OriginalChapter: Story = {
  name: 'An original chapter with two crossings',
  render: () => (
    <PageStory
      path={placedChapterPath}
      visitor="Signed In"
      accountId={author.accountId}
      credentialMode="session"
      prepareFixture={prepareChoices}
    />
  ),
};

export const LargeInteractiveBook: Story = {
  name: 'A reused Post in a thousand-chapter Book',
  parameters: {
    docs: {
      description: {
        story:
          'Edit the first choice in the keeper’s chapter, or insert a new one at the cursor. The English and Simplified Chinese drafts use matching choice and option identities. Save the chapter before switching languages or browsing the eight districts. The fixture serves chapter revisions and a paged table of contents in memory.',
      },
    },
  },
};
