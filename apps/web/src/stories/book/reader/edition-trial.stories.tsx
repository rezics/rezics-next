import type { Meta, StoryObj } from '@storybook/react-vite';
import { chapterReaderId, prepareEditionTrial } from '../../../kernel/fake/library-checkpoint-story';
import type { ReaderEditionCase } from '../../../kernel/fake/book-alternate-editions';
import { PageStory } from '../../page';

const meta = {
  title: 'Book/Reader/Try another edition',
  id: 'pages-book-edition-trial',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

function trial(mode: ReaderEditionCase): StoryObj<typeof meta> {
  return {
    render: () => (
      <PageStory
        visitor="Signed In"
        accountId={chapterReaderId}
        credentialMode="session"
        path="/library/continue"
        prepareFixture={() => prepareEditionTrial(mode)}
      />
    ),
  };
}

export const TwoReturns = trial('available');
export const SingleEdition = trial('single');
export const Interrupted = trial('interrupted');
export const OriginalWithdrawn = trial('withdrawn');
