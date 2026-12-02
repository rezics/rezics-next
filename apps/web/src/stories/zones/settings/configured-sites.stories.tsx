import type { Meta } from '@storybook/react-vite';
import { editions, zoneEditionDirectoryPath } from '../../../kernel/fake/zone-static-editions';
import { exploreZonePreviewId } from '../../../kernel/fake/zone-explore';
import {
  configuredStaticEmptyFake,
  configuredStaticZoneHomeFake,
  staticZoneHomeFake,
} from '../../../zones/static-fakes';
import { SiltglassEncyclopedia } from '../../work-encyclopedia/siltglass-encyclopedia';
import { archiveZone, readSiltglassPage } from '../../work-encyclopedia/siltglass-fixture';
import { installRoutedZoneFixture } from './routed-fixture';
import { enableFixtureWriting, savedReaderJourney, settingsStory } from './routed-settings';

const meta = {
  title: 'Zones/Settings/Configured Sites',
  id: 'zones-settings-configured-sites',
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Zone settings route with fake native responses and the authored pages from the static and wiki readers. Preview uses the saved composition. Open reader link visits the same configured route in Storybook. Changes last for this story visit.',
      },
    },
  },
} satisfies Meta;
export default meta;

const tideglass = { id: configuredStaticZoneHomeFake.zone.id };
const siltglass = { id: archiveZone.id, recordedPage: readSiltglassPage };

export const TideglassAtlas = settingsStory(tideglass);
export const QuietCabinet = {
  ...settingsStory({ id: configuredStaticEmptyFake.zone.id }),
  parameters: {
    docs: {
      description: {
        story: 'Quiet Cabinet has saved names and a home route with an intentionally empty page composition.',
      },
    },
  },
};
export const FieldNotes = settingsStory({ id: staticZoneHomeFake.zone.id });
export const SiltglassArchive = {
  render: () => (
    <SiltglassEncyclopedia
      visitor="Signed In"
      initialPath={`/my/zones/${siltglass.id}/edit`}
      previewNewTabs
      onReady={enableFixtureWriting}
      prepareFixture={() => installRoutedZoneFixture(siltglass)}
    />
  ),
};

function historicalSettings(id: string) {
  return { ...settingsStory({ id }), tags: ['!dev', '!autodocs'] };
}

export const ExplorePrototype = historicalSettings(exploreZonePreviewId);
export const ReadingRoom = historicalSettings(zoneEditionDirectoryPath.split('/').at(-1)!);
export const ReadingRoomBooks = historicalSettings(editions.book.id);
export const ReadingRoomGames = historicalSettings(editions.game.id);
export const ReadingRoomAnime = historicalSettings(editions.anime.id);
export const ReadingRoomManga = historicalSettings(editions.manga.id);
export const ReadingRoomSeries = historicalSettings(editions.series.id);
export const ReadingRoomCharacters = historicalSettings(editions.character.id);
export const ReadingRoomVisualNovels = historicalSettings(editions.visualNovel.id);
export const ReadingRoomRecipes = historicalSettings(editions.recipe.id);

export const TideglassSavedGuide = savedReaderJourney(tideglass, 'guide', 'Reading the atlas');
