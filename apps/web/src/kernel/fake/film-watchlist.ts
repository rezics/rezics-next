import type { DiaryOccurrence } from '@rezics/client';

const films = [
  'Brazil',
  'Brazil',
  'The Last Tram',
  'A Late Return',
  'Three Crossings',
  'Coast Road',
  'Glass Harbour',
  'Clouds over the Yard',
  'Out of Season',
  'Two Farewells',
  'The Night Ferry',
  'Salt and Linen',
  'North of the Canal',
  'A Small Rain',
  'The Last Orchard',
  'Frost Line',
  'Near the Pier',
  'Across the Bay',
  'The Open Door',
  'Letters from Home',
  'Blue Station',
  'The Silent Harbour',
];

// The second Brazil is a constructed namesake, unrelated to either cut of the first.
export const watchlist = films.map((title, index) => ({
  title,
  id: '0192f3a0-6c1e-7b2a-9d4e-00000000' + (index ? 2700 + index : 2101),
  added: new Date(Date.UTC(2026, 10, 20 - index)).toISOString(),
}));

export function newViewing(
  body: { subjectId: string; versionSubjectId?: string; mode: string; unit: string },
  earlier: DiaryOccurrence[],
): DiaryOccurrence | undefined {
  const film = watchlist.find((item) => item.id === body.subjectId);
  if (!film || body.mode !== 'scalar_amount' || body.unit !== 'minute') return;
  const version = body.versionSubjectId
    ? earlier.find((row) => row.subjectId === film.id && row.versionSubject?.id === body.versionSubjectId)
        ?.versionSubject
    : null;
  if (body.versionSubjectId && !version) return;
  return {
    id: '0192f3a0-6c1e-7b2a-9d4e-' + String(3000 + earlier.length).padStart(12, '0'),
    subjectId: film.id,
    subject: { id: film.id, label: film.title, language: 'en', film: true },
    versionSubjectId: version?.id ?? null,
    versionSubject: version ?? null,
    recordedStartedAt: new Date().toISOString(),
    recordedCompletedAt: null,
    state: 'active',
    revision: 1,
    reportedDates: { availability: 'available', revision: 0, startDate: null, finishDate: null },
    assessment: { meaningRevision: 1, units: null },
  };
}
