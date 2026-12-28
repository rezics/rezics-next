import type { Meta, StoryObj } from '@storybook/react-vite';
import { watchlist } from '../../../kernel/fake/film-watchlist';
import { setLibraryEntriesStoryMode, setLibraryMemberStoryState } from '../../../kernel/fake/library-entries-story';
import { setPrivateDiaryScenario } from '../../../kernel/fake/private-diary';
import { lookupFixture } from '../../support/subject-lookup';
import { PageStory } from '../../page';

const meta = {
  title: 'Library/Private Data/Film Transfer',
  id: 'pages-library-film-transfer',
  parameters: { layout: 'fullscreen', admitted: ['personal_library', 'reading_progress', 'collections'] },
  render: () => <PageStory visitor="Signed In" path="/library/history" />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function setup(loseReply: boolean) {
  setPrivateDiaryScenario('film', loseReply);
  setLibraryMemberStoryState('watchlist');
  const movies = watchlist.map(({ id, title }, index) => ({
    id,
    labels: { en: title },
    type: 'schema:Movie',
    facts: { 'schema:datePublished': [{ kind: 'time', year: index === 0 ? 1985 : 2021 }] },
  }));
  const reset = lookupFixture(false, movies);
  return () => {
    reset();
    setPrivateDiaryScenario();
    setLibraryEntriesStoryMode('recorded');
  };
}

export const Diary: Story = {
  beforeEach: () => setup(false),
  parameters: {
    docs: {
      description: {
        story:
          'Choose Import Letterboxd. Use a constructed diary.csv with Brazil (1985), a later rewatch and a fictional namesake (2021). Keep the first two drafts. Try Clear and keep working. Save a different rewatch, choose Open session and download progress before leaving.',
      },
    },
  },
};
export const LostReply: Story = {
  beforeEach: () => setup(true),
  parameters: {
    docs: {
      description: {
        story:
          'Keep a draft for Brazil (1985) and a second screening. Save the first. Its journal write lands but loses the reply. Download progress and retry the original change. Clear, reorder the CSV and resume with the downloaded file. Check the saved session and confirm the second screening.',
      },
    },
  },
};
