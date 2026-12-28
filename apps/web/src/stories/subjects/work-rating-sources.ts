import type { WorkRatingSource, WorkRatingSources } from '../../features/pages/work-rating-sources';
import { ratingsFixtures, standardRatingQuestion } from '../../kernel/fake/ratings';
import { anime, animeRealm, screenQuestion } from '../../kernel/fixtures/anime-showcase';

/** Showcase projections use synthetic vote bins on the installed question and aggregate contracts. */
export function animeWorkRatingSources(realm = false): WorkRatingSources {
  const [club] = ratingsFixtures['subject-ratings-realms'].aggregate.figures.slice(1);
  const source = (id: string, name: string, figure: WorkRatingSource['figure']): WorkRatingSource => ({
    id,
    name,
    question: standardRatingQuestion,
    figure: { ...figure, population: id },
  });
  const press = source(screenQuestion.realmId, 'Screen Journal', {
    population: screenQuestion.realmId,
    mean: 4 + 4 / 12,
    histogram: [0, 1, 1, 3, 7],
    count: 12,
    freshness: { asOf: '2026-10-20T12:00:00Z', updating: false },
  });
  press.question = screenQuestion;
  press.answerTarget = anime.id;
  if (realm) {
    const contextual = source(animeRealm, 'Observatory night visitors', club!);
    return { subjectId: anime.id, contextual, place: { id: contextual.id, name: contextual.name } };
  }
  return { subjectId: anime.id, prompt: press };
}
