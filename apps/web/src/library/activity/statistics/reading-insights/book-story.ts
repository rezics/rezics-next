import type { ReadingReportReader, ReadingObservation } from '@rezics/client/reading-report';

// A fourth-item boundary splits the leading genre. Only the final window contains audio.
export const exampleBookPortraitReader: ReadingReportReader = async ({
  cohort,
  detail,
  year,
  cursor,
  repeat,
  titles,
  scores,
}) => {
  const start = Number(cursor ?? 0);
  const size = cohort === 'planned' ? 14 : cohort === 'owned' ? 6 : cohort === 'abandoned' ? 5 : year === 2026 ? 10 : 7;
  const selected = cohort === 'read';
  const term = (label: string, n: number) => ({ label, id: '52a981de-f669-4ca9-b888-' + String(n).padStart(12, '0') });
  const rows: ReadingObservation[] = Array.from({ length: Math.min(4, size - start) }, (_, i) => {
    const n = start + i;
    const genre = (n + (selected ? 0 : 1)) % 3;
    const label = [
      'A forest at dusk',
      'The eastbound train',
      'A distant shore',
      'A distant shore',
      'Cloud castles',
      'The invitation',
      'Stone and clay',
      'Letters from the coast',
      'All this way',
      'Northern skies',
    ][n % 10]!;
    const work = n === 3 ? 2 : n;
    const edition = n % 4 ? term(label, 120 + n) : null;
    const language = n === 5 ? [] : [n % 4 === 0 ? 'fr' : n % 4 === 2 ? 'ja' : 'en'];
    const editionYear = edition ? 2000 + n : null;
    return {
      purchased: cohort === 'owned' ? (n % 3 === 0 ? null : n % 3 === 1) : null,
      editionCaption:
        edition && titles === 'show' && n !== 9 ? { edition, language, publishedYear: editionYear } : null,
      key: 'subject-' + n,
      title: titles === 'show' && n !== 9 ? label : null,
      repetition: selected && repeat && n !== 9 ? (n % 3 ? 'first' : 'again') : null,
      comparison:
        scores && n !== 3
          ? {
              questionId: '00000000-0000-7000-8000-000000000001',
              questionRevision: 1,
              ownUnits: 12 + 2 * (n % 3),
              globalMean: 7,
              globalCount: 104,
              voteRevision: 1,
              figureRevision: '15',
            }
          : null,
      month: selected ? (n < 2 ? 1 : n === 9 ? null : 3) : null,
      day: selected && n < 4 ? 15 + n : null,
      pages: selected && n < 8 ? String(120 + 24 * n) : null,
      seconds: selected && n === 8 ? '36810' : null,
      percent: selected && n === 9 ? '100' : null,
      totalPages: selected && n < 8 ? String(120 + 24 * n) : null,
      score: selected && n !== 4 ? ((n % 3) + 7) * 2 : null,
      dimensions:
        detail === 'catalogue' || detail === 'both'
          ? {
              book: term(label, 100 + work),
              edition,
              editionYear,
              country: work === 4 ? [] : [term(work % 2 ? 'Japan' : 'Canada', 145 + (work % 2))],
              translator: n % 4 === 2 ? [term('Maya Chang', 130)] : [],
              originalLanguage: work % 2 ? 'en' : 'fr',
              publishedYear: 1964 + 8 * work,
              publication: work % 2 ? 'ongoing' : work % 3 ? 'completed' : null,
              genre: n === 4 ? [] : [term(['Speculative fiction', 'Memoir', 'Mystery'][genre]!, genre)],
              tag: [term('Journeys', 5), ...(n % 2 ? [term('Found family', 6)] : [])],
              author: [term(['Nadia Yang', 'Jo Park', 'Devin Hill', 'Amelia Moon'][n % 4]!, 8 + (n % 4))],
              language,
              pages: String(145 + 65 * n),
              words: String(46000 + n * 12950),
              characters: n === 6 ? null : String(50000 * (n + 1)),
            }
          : null,
      feedback:
        detail === 'feedback' || detail === 'both'
          ? {
              reason: cohort === 'abandoned' ? [n % 2 ? 'timing' : 'lost_interest'] : [],
              mood: ['reflective', n % 2 ? 'dark' : 'hopeful'],
              pace: [n % 2 ? 'steady' : 'fast'],
              difficulty: ['moderate'],
              focus: ['plot'],
              warning: n > 6 ? [] : [n % 2 ? 'none' : 'violence'],
            }
          : null,
    };
  });
  const next = start + rows.length;
  return {
    cohort,
    detail,
    year,
    revision: 'storybook-reading',
    examined: rows.length,
    unsupported: 0,
    rows,
    next: next < size ? String(next) : null,
  };
};
