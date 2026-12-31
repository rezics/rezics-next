import { gameGenreScheme } from '@rezics/definitions/reviewed-vocabulary';
import { readReviewedChoices, type ChoiceDependencies } from './reviewed-choices.ts';

export function readGameGenres(deps: ChoiceDependencies, deadline: number) {
  return readReviewedChoices(
    deps,
    gameGenreScheme,
    (release) =>
      release.types['schema:VideoGame']?.facets.includes('schema:genre') === true &&
      release.properties['schema:genre']?.datatype === 'wikibase-item',
    deadline,
  );
}
