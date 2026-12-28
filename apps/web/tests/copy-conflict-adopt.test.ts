import { expect, test } from 'bun:test';
import { adoptCopyConflictDraft } from '../src/library/copy-conflict-review';
import type { CopyDraft } from '../src/library/copy-fields';
import type { CopyItem } from '../src/library/copies-read';

const draft = (note: string, location = 'Study'): CopyDraft => ({
  platformId: '',
  externalItemId: '',
  platformAccount: '',
  status: 'owned',
  location,
  source: 'Shop',
  purchase: 'purchased',
  acquiredOn: '2020-02-29',
  disposedOn: '',
  mediaCondition: '',
  packagingCondition: '',
  note,
});

const copy = (note: string, revision = 9): CopyItem => ({
  id: 'copy-1',
  status: 'owned',
  kind: 'print',
  revision,
  location: 'Shelf',
  source: 'Shop',
  purchase: 'other',
  acquiredOn: '2020-02-29',
  disposedOn: null,
  note,
  subject: null,
  idempotencyKey: 'key',
});

test('conflict review keeps local field edits and adopts newly read values for untouched fields', () => {
  const baseline = { draft: draft('Original note'), kind: 'print' };
  const local = { draft: draft('My draft'), kind: 'print' };
  const adopted = adoptCopyConflictDraft(baseline, local, copy('Current note', 10));
  expect(adopted.draft.note).toBe('My draft');
  expect(adopted.draft.location).toBe('Shelf');
  expect(adopted.copy.revision).toBe(10);
  expect(adopted.copy.note).toBe('Current note');
  expect(adopted.copy.location).toBe('Shelf');
  expect(adopted.kind).toBe('print');
});

test('a local clear stays local while untouched fields adopt newer saved values', () => {
  const baseline = { draft: draft('Original note', 'Study'), kind: 'print' };
  const local = { draft: { ...draft('Original note', ''), purchase: '' }, kind: 'print' };
  const adopted = adoptCopyConflictDraft(baseline, local, copy('Current note', 10));
  expect(adopted.draft.location).toBe('');
  expect(adopted.draft.purchase).toBe('');
  expect(adopted.copy.purchase).toBe('other');
  expect(adopted.copy.location).toBe('Shelf');
  expect(adopted.draft.note).toBe('Current note');
  expect(adopted.copy.revision).toBe(10);
});

test('untouched drafts take every newly read field including a blank stored value', () => {
  const baseline = { draft: draft('Original note', 'Study'), kind: 'print' };
  const adopted = adoptCopyConflictDraft(baseline, baseline, { ...copy('Current note'), location: null });
  expect(adopted.draft).toEqual({
    platformId: '',
    externalItemId: '',
    platformAccount: '',
    status: 'owned',
    location: '',
    source: 'Shop',
    purchase: 'other',
    acquiredOn: '2020-02-29',
    disposedOn: '',
    mediaCondition: '',
    packagingCondition: '',
    note: 'Current note',
  });
  expect(adopted.copy.location).toBeNull();
});

test('repeated adoption compares the dirty draft against each clean server baseline', () => {
  const original = { draft: draft('Original note'), kind: 'print' };
  const incoming = copy('Another device', 10);
  const first = adoptCopyConflictDraft(original, { ...original, draft: draft('My note', '') }, incoming);
  expect(first.copy).toBe(incoming);
  const second = adoptCopyConflictDraft(
    { draft: { ...original.draft, note: incoming.note!, location: incoming.location! }, kind: incoming.kind! },
    { draft: first.draft, kind: first.kind },
    { ...incoming, note: 'Newest server note', location: 'New shelf', source: 'Gift', revision: 11 },
  );
  expect(second.draft).toMatchObject({ note: 'My note', location: '', source: 'Gift' });
  expect(second.copy).toMatchObject({ note: 'Newest server note', location: 'New shelf', revision: 11 });
});

test('conflict adoption never moves private item and account references between platforms', () => {
  const original = { ...draft(''), platformId: 'steam', platformAccount: 'home', externalItemId: '123' };
  const adopted = adoptCopyConflictDraft(
    { draft: original, kind: 'digital' },
    { draft: { ...original, platformId: 'gog', platformAccount: '', externalItemId: '' }, kind: 'digital' },
    { ...copy(''), platformId: 'steam', platformAccount: 'work', externalItemId: '321' },
  );
  expect(adopted.draft).toMatchObject({ platformId: 'gog', platformAccount: '', externalItemId: '' });
  expect(adopted.copy.platformAccount).toBe('work');
});
