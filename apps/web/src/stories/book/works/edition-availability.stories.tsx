import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { chapterReaderId, prepareEditionChapters } from '../../../kernel/fake/library-checkpoint-story';
import { book } from '../../../kernel/fixtures/book-showcase';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

const meta = {
  title: 'Book/Works/Edition availability',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

function prepare() {
  const release = prepareBookShowcase('edition-find');
  const close = prepareEditionChapters(false);
  return () => {
    close();
    release();
  };
}

export const SavedPrinting: StoryObj<typeof meta> = {
  name: 'A saved paperback, a fresh Web serial and a print listing',
  parameters: {
    docs: {
      description: {
        story:
          'Choose an edition. Filter to Japanese and apply the filter to the next page. Select all three printings under Compare editions. Check reading options. The Web serial starts from its opening, the bunko edition has a saved passage and the first printing has no confirmed text. Continue the bunko edition and use Change editions to return.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path={subjectViewHref(book, getLocale(), 'overview')}
      prepareFixture={prepare}
    />
  ),
};
