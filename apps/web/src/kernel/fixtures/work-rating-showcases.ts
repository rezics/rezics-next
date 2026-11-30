import type { WorkRatingSource, WorkRatingSources } from '../../features/pages/work-rating-sources';
import { book, bookId, bookRealm } from './book-showcase';
import { game, gameId } from './game-showcase';
import type { RatingQuestion } from '../../ratings/question-contract';

/** Illustrative editorial and community votes for the two Library showcase works. */
const books = [
  { id: bookId(9220), name: 'Quayside Book Review', units: [14, 16, 18, 18, 18, 20] },
  { id: bookRealm, name: 'The Tide Archive reading group', units: [15, 16, 17, 18, 18, 19, 20] },
];
const games = [
  { id: gameId(9220), name: 'Checkpoint Journal', units: [12, 14, 15, 16, 17, 18, 20] },
  { id: gameId(9221), name: 'Narrative Game Club', units: [15, 16, 18, 19, 19, 20] },
];

export function showcaseRatingRealm(id: string | undefined) {
  return [...books, ...games].find((realm) => realm.id === id);
}

export function libraryShowcaseRatings(
  subjectId: string,
  locale: string,
  member: boolean,
  question: RatingQuestion,
): WorkRatingSources {
  const votes = subjectId === book.id ? books : subjectId === game.id ? games : [];
  const sources = votes.map(({ id, name, units }): WorkRatingSource => {
    const histogram = Array<number>(21).fill(0);
    for (const unit of units) histogram[unit]!++;
    return {
      id,
      name,
      href: `/${locale}/realms/${id}`,
      question,
      figure: {
        population: id,
        count: units.length,
        mean: units.reduce((total, unit) => total + unit, 0) / units.length,
        histogram,
        freshness: { asOf: null, updating: false },
      },
    };
  });
  return { subjectId, press: sources[0] ?? null, realms: member ? sources.slice(1) : [] };
}
