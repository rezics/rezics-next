import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageStory } from '../../page';
import { prepareGameShowcase } from '../../../kernel/fake/game-showcase';
import { prepareFootprints } from '../../../kernel/fake/footprints';
import { preparePlaylog } from '../../../kernel/fake/game-playlog';
import { setContinueStorySize } from '../../../kernel/fake/library-continue';
import { setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import { chapterReaderId } from '../../../kernel/fake/library-checkpoint-story';

const meta = {
  title: 'Library/Shelf/Game play log',
  id: 'pages-library-game-playlog',
  parameters: { layout: 'fullscreen', admitted: ['personal_library', 'reading_progress', 'collections'] },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function prepare(backlog = false) {
  const catalogue = prepareGameShowcase('rich');
  const shelf = preparePlaylog(backlog);
  const history = prepareFootprints('play')();
  setContinueStorySize(0);
  setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
  return () => {
    history();
    shelf();
    catalogue();
    setContinueStorySize(6);
    setLibraryNavigationStoryState({});
  };
}
function visit(query: string, backlog = false): Story {
  return {
    render: () => (
      <PageStory
        visitor="Signed In"
        accountId={chapterReaderId}
        credentialMode="session"
        path={'/library?' + query}
        prepareFixture={() => prepare(backlog)}
      />
    ),
  };
}

export const Releases = visit('type=wd%3AQ20631656');
export const Games = visit('type=schema%3AVideoGame');
export const Covers = visit('type=wd%3AQ20631656&layout=grid');
export const Empty = visit('type=schema%3AVideoGame&state=paused');

export const Backlog = visit('type=wd%3AQ20631656', true);
