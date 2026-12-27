import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import type { SerialVisit } from '../../../kernel/fake/book-catalogue-stress';
import { chapterReaderId, prepareSerialShelf } from '../../../kernel/fake/library-checkpoint-story';
import { prepareIndependentSession } from '../../../kernel/fake/library-continue';
import { PageStory } from '../../page';

const meta = {
  title: 'Library/Continue/Serial chapters',
  id: 'pages-library-serials',
  parameters: { layout: 'fullscreen', admitted: ['personal_library', 'reading_progress', 'collections'] },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function visit(mode: SerialVisit) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/library/continue"
      prepareFixture={() => {
        const closeBook = prepareBookShowcase();
        const closeShelf = prepareSerialShelf(mode);
        const closeProgress = prepareIndependentSession('measures');
        return () => {
          closeProgress();
          closeShelf();
          closeBook();
        };
      }}
    />
  );
}

export const Appended: Story = { name: 'Chapter five follows a saved ending', render: () => visit('appended') };
export const Waiting: Story = { name: 'Follow at the current end', render: () => visit('waiting') };
export const Withdrawn: Story = { name: 'Next chapter no longer available', render: () => visit('withdrawn') };
export const Interrupted: Story = { name: 'Retry an interrupted chapter check', render: () => visit('interrupted') };
