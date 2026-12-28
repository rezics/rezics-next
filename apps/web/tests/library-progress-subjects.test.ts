import { expect, test } from 'bun:test';
import { progressIndexSubjects, progressSubjects } from '../src/library/activity/progress/progress-subjects';
import type { PublishedLogPage } from '../src/library/activity/logs/logs-read';
import type { ProgressSessionCore, ProgressSessionPage } from '../src/library/activity/progress/progress-reads';
import type { LibrarySubject } from '../src/library/subject-summary';

const book: LibrarySubject = {
  id: 'book',
  type: 'book',
  types: ['schema:Book'],
  label: 'Night watch',
  typeLabel: 'Book',
  cover: {
    media: 'cover',
    width: 640,
    height: 960,
    placeholder: { thumbhash: '', color: '#547080' },
    variants: [{ format: 'webp', width: 640 }],
    focalPoint: null,
    credit: null,
  },
};

// Only the reference fields are relevant to summary resolution.
const session = (subject: LibrarySubject | null) =>
  ({ subjectId: book.id, versionSubjectId: null, subject, versionSubject: null }) as ProgressSessionCore;
const page = (subject: LibrarySubject | null): ProgressSessionPage => ({
  signedIn: true,
  idempotencyKey: 'key',
  session: { ...session(subject), changes: [], changesNext: null, units: [], unitsNext: null },
});
const logs = (subject: LibrarySubject): PublishedLogPage => ({
  signedIn: true,
  next: null,
  logs: [
    {
      id: 'log',
      subject,
      account: null,
      sessionState: 'active',
      startedAt: '',
      completedAt: null,
      publishedAt: '',
      note: null,
    },
  ],
});

test('a withheld session summary stays withheld even when a log names the same subject', () => {
  const resolved = progressSubjects(page(null), logs(book));
  expect(resolved.progress.signedIn && resolved.progress.session.subject).toBeNull();
  expect(resolved.logs.logs[0]?.subject?.cover).toEqual(book.cover);
  const unrelated = progressSubjects(page(null), logs({ ...book, id: 'another-book' }));
  expect(unrelated.progress.signedIn && unrelated.progress.session.subject).toBeNull();
});

test('the session cover wins when another read carries a different cover for that subject', () => {
  const resolved = progressSubjects(page(book), logs({ ...book, cover: { ...book.cover!, media: 'older-cover' } }));
  expect(resolved.logs.logs[0]?.subject?.cover).toEqual(book.cover);
});

test('index rows reuse covers only for disclosed subjects and retain the current label', () => {
  const placeholder = { ...book, label: 'Current title', cover: null };
  const rows = progressIndexSubjects([session(null), session(placeholder), session(book)]);
  expect(rows[0]?.subject).toBeNull();
  expect(rows[1]?.subject).toEqual({ ...placeholder, cover: book.cover });
});
