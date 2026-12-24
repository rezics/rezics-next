import type { WorkRatingSource, WorkRatingSources } from '../../features/pages/work-rating-sources';
import { ratingPopulationRealms, ratingsFixtures, standardRatingQuestion } from '../../kernel/fake/ratings';
import { anime, animeId, animeRealm } from '../../kernel/fixtures/anime-showcase';

/** Showcase projections use synthetic vote bins on the installed question and aggregate contracts. */
export function animeWorkRatingSources(member: boolean): WorkRatingSources {
  const [club, translators] = ratingsFixtures['subject-ratings-realms'].aggregate.figures.slice(1);
  const source = (id: string, name: string, figure: WorkRatingSource['figure']): WorkRatingSource => ({
    id,
    name,
    question: standardRatingQuestion,
    figure: { ...figure, population: id },
  });
  const press = source(animeId(9220), 'Screen Journal', {
    population: animeId(9220),
    mean: 4 + 4 / 12,
    histogram: [0, 1, 1, 3, 7],
    count: 12,
    freshness: { asOf: '2026-10-20T12:00:00Z', updating: false },
  });
  press.question = {
    ...standardRatingQuestion,
    id: animeId(9221),
    realmId: press.id,
    lifecycle: { state: 'active', revision: 1 },
    label: 'How well does the animation convey movement?',
    scale: { min: 1, max: 5, displayStep: 1 },
  };
  return {
    subjectId: anime.id,
    press: null,
    questions: [press],
    realms: member
      ? [
          source(animeRealm, 'Observatory night visitors', club!),
          source(ratingPopulationRealms[1]!.id, ratingPopulationRealms[1]!.name, translators!),
        ]
      : [],
  };
}
