import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { PageStory } from '../../page';
import { visualNovel } from '../../../kernel/fixtures/game-showcase';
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

function prepare(backlog = false, sparse = false) {
  const requests = prepareStoryServerRequests();
  const catalogue = prepareGameShowcase('rich');
  const shelf = preparePlaylog(backlog, sparse);
  const history = prepareFootprints('play')();
  setContinueStorySize(0);
  setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
  return () => {
    requests();
    history();
    shelf();
    catalogue();
    setContinueStorySize(6);
    setLibraryNavigationStoryState({});
  };
}
function visit(path: string, options: { backlog?: boolean; sparse?: boolean } = {}): Story {
  return {
    render: () => (
      <PageStory
        visitor="Signed In"
        accountId={chapterReaderId}
        credentialMode="session"
        path={path}
        prepareFixture={() => prepare(options.backlog, options.sparse)}
      />
    ),
  };
}

export const Releases = visit('/library?type=wd%3AQ20631656');
export const Games = visit('/library?type=schema%3AVideoGame');
export const Covers = visit('/library?type=wd%3AQ20631656&layout=grid');
export const Empty = visit('/library?type=schema%3AVideoGame&state=paused');
export const Backlog = visit('/library?type=wd%3AQ20631656', { backlog: true });
export const VisualNovels = visit('/library/visual-novels');
export const SparseVisualNovels = visit('/library/visual-novels', { sparse: true });
export const GameMeasures = visit(`/library/progress?subjectId=${visualNovel.id}`);
