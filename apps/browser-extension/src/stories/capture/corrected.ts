import type { SavedClip } from '../../capture/saved';
import { saved } from './fixtures';

const source =
  'North station · 08:15\nThe lamp flashed twice.\n\nEast station · 19:30\nThe lamp flashed twice.\nThe last ferry sailed at nine.\nThe signal was retired.';
const corrected =
  'North station · 08:15\nThe lamp flashed twice.\n\nSouth station · 13:20\nThe lamp flashed twice.\n\nEast station · 19:45\nThe lamp flashed twice.\nThe last ferry sailed at ten.';

function mark(words: string, note: string) {
  const start = source.lastIndexOf(words);
  return { start, end: start + words.length, note };
}

const survey: SavedClip = {
  ...saved[3]!,
  id: 'corrected',
  url: 'https://survey.example/pier?year=2026#/east',
  title: 'Harbor survey',
  originalTitle: 'Harbor survey',
  site: 'Field station',
  author: 'Nora Hai',
  note: '',
  tags: '',
  captured: '2026-06-01T08:00:00.000Z',
  markdown: corrected,
};

export const correctedCopies: SavedClip[] = [
  survey,
  {
    ...survey,
    id: 'west',
    title: 'West station',
    originalTitle: 'West station',
    url: 'https://survey.example/pier?year=2026#/west',
    markdown: source,
  },
  ...Array.from({ length: 6 }, (_, i) => ({
    ...survey,
    id: 'log-' + i,
    captured: new Date(Date.UTC(2026, 4, i + 3)).toISOString(),
    markdown: 'Day ' + (i + 1) + ' of the survey',
  })),
  {
    ...survey,
    id: 'evening',
    captured: '2026-05-01T08:00:00.000Z',
    markdown: source,
    note: 'Check the harbor log.',
    highlights: [
      mark('The lamp flashed twice.', 'Evening watch only.'),
      mark('nine', 'Check time with the pier office.'),
      mark('signal was retired', 'Obsolete?'),
    ],
  },
];
