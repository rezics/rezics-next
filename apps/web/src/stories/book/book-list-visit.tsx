import { useCallback, type ComponentProps } from 'react';
import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { selectBookListReview, type BookListScenario } from '../../kernel/fake/a-collection-review';
import { classicCatalogueBooks, reviewBooks, reviewId } from '../../kernel/fixtures/collection-showcase';
import { PageStory } from '../page';

const themes = { id: reviewId(7600), label: 'Story themes' };
const coast = { id: reviewId(7601), label: 'Coast', scheme: themes };
const archives = { id: reviewId(7602), label: 'Archives', scheme: themes };
const letters = { id: reviewId(7603), label: 'Letters', scheme: themes };
const journeys = { id: reviewId(7604), label: 'Journeys', scheme: themes };
const crafts = { id: reviewId(7605), label: 'Crafts', scheme: themes };

// Only the invented titles carry measurements. The classics have no recorded character counts.
export const browseBooks = {
  catalogue: [
    ...classicCatalogueBooks,
    { ...reviewBooks[0]!, characters: 710400, keywords: [coast, archives] },
    { ...reviewBooks[1]!, characters: 168000, keywords: [letters, archives] },
    { ...reviewBooks[2]!, characters: 200000, keywords: [journeys] },
    { ...reviewBooks[3]!, characters: 500000, keywords: [crafts] },
    { ...reviewBooks[5]!, characters: 99999, keywords: [coast, journeys] },
    { ...reviewBooks[6]!, characters: 1000000, keywords: [archives, letters] },
  ],
};

/** The actual entry, Search, Subject and Library routes share one router for the whole visit. */
export function BookListVisit({
  path = '/books?view=catalogue',
  scenario = 'ready',
  ...visit
}: Pick<ComponentProps<typeof PageStory>, 'onReady'> & {
  path?: string;
  scenario?: BookListScenario;
}) {
  const prepareFixture = useCallback(() => {
    const release = prepareStoryServerRequests();
    selectBookListReview(scenario);
    return () => {
      selectBookListReview(undefined, false);
      release();
    };
  }, [scenario]);
  return <PageStory {...visit} previewNewTabs path={path} prepareFixture={prepareFixture} />;
}
