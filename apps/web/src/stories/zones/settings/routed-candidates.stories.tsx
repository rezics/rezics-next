import type { Meta } from '@storybook/react-vite';
import animeStarter from '../../../../../../packages/definitions/presentation/anime/zone.json';
import characterStarter from '../../../../../../packages/definitions/presentation/character/zone.json';
import recipeStarter from '@rezics/definitions/presentation/recipe/zone.json';
import seriesStarter from '@rezics/definitions/presentation/series/zone.json';
import visualNovelStarter from '../../../../../../packages/definitions/presentation/visual-novel/zone.json';
import { animeCandidateIds } from '../../../kernel/fake/zone-candidates/anime';
import { BOOK_CANDIDATE_SAVED_SCOPES, BOOK_CANDIDATE_ZONE_IDS } from '../../../kernel/fake/zone-candidates/book';
import { characterCandidateZoneIds } from '../../../kernel/fake/zone-candidates/character';
import { videoGameCandidate, videoGameZoneIds } from '../../../kernel/fake/zone-candidates/game';
import { mangaCandidateConfiguration, mangaCandidateIds } from '../../../kernel/fake/zone-candidates/manga';
import { RECIPE_ZONE_IDS } from '../../../kernel/fake/zone-candidates/recipe';
import { SERIES_CANDIDATE_IDS } from '../../../kernel/fake/zone-candidates/series';
import { visualNovelZoneIds } from '../../../kernel/fake/zone-candidates/visual-novel';
import { savedReaderJourney, settingsStory } from './routed-settings';

const meta = {
  title: 'Zones/Settings/Routed Candidates',
  id: 'zones-settings-routed-candidates',
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Zone settings route with fake native responses and fictional catalogue data. Choose a configured page, preview the saved version, or open the same recorded public reader. Changes last for this story visit. Existing sample reads illustrate the configured sources while live source access remains gated.',
      },
    },
  },
} satisfies Meta;
export default meta;

const books = { id: BOOK_CANDIDATE_ZONE_IDS.admitted, scope: BOOK_CANDIDATE_SAVED_SCOPES };
const games = { id: videoGameZoneIds.admittedPreview, scope: videoGameCandidate.savedScopeIds };
const anime = { id: animeCandidateIds.admittedPreview, scope: animeStarter.scope };
const manga = {
  id: mangaCandidateIds.preview,
  scope: mangaCandidateConfiguration.scope,
};
const series = { id: SERIES_CANDIDATE_IDS.preview, scope: seriesStarter.scope };
const characters = { id: characterCandidateZoneIds.preview, scope: characterStarter.scope };
const visualNovels = { id: visualNovelZoneIds.preview, scope: visualNovelStarter.scope };
const recipes = { id: RECIPE_ZONE_IDS.admitted, scope: recipeStarter.scope };

export const Books = settingsStory(books);
export const Games = settingsStory(games);
export const Anime = settingsStory(anime);
export const Manga = settingsStory(manga);
export const Series = settingsStory(series);
export const Characters = settingsStory(characters);
export const VisualNovels = settingsStory(visualNovels);
export const Recipes = settingsStory(recipes);
export const BooksSavedHome = savedReaderJourney(books, '', 'All books', /^A House in Transit/);
export const AnimeSavedCatalogue = savedReaderJourney(anime, 'catalogue', 'Anime catalogue', /^Moss and Meteors/);
export const VisualNovelsSavedReleases = savedReaderJourney(visualNovels, 'releases', 'Releases');
