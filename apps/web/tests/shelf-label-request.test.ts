import { expect, test } from 'bun:test';
import {
  captureShelfLabelEntry,
  executeShelfLabelRequest,
  inspectShelfLabel,
  labelReviewSkip,
  reviewShelfLabelTargets,
  type ShelfLabelRequest,
} from '../src/library/shelf/shelf-label-request';
import { createShelfLabelSelection, type ShelfLabelTarget } from '../src/library/shelf/shelf-label-selection';
import {
  shelfSelectionLimit,
  type ShelfLabelIntent,
  type ShelfLabelOutcome,
} from '../src/library/shelf/shelf-selection';
import type { PersonalLibraryEntry } from '../src/library/shelf/entries-read';

const entry = (id: string): PersonalLibraryEntry => ({
  subjectId: id,
  revision: 2,
  incarnationId: `life-${id}`,
  changeKey: `state-${id}`,
  removeKey: `remove-${id}`,
  state: 'reading',
  createdAt: '',
  updatedAt: '',
  subject: null,
});
const request = (kind: ShelfLabelRequest['kind'], rows: PersonalLibraryEntry[]): ShelfLabelRequest => ({
  id: 'operation',
  kind,
  label: { id: 'label', name: 'Revisit', revision: 4 },
  targets: rows.map((row) => ({ entry: captureShelfLabelEntry(row), title: row.subjectId })),
});
const target = (id: string, cursor: string | null): ShelfLabelTarget => ({
  entry: captureShelfLabelEntry(entry(id)),
  title: id,
  cursor,
});

test('label review reads each selected window once and preserves first selection order', async () => {
  const targets = [target('c', 'next'), target('a', null), { ...target('far', null), page: 20 }, target('b', 'next')];
  const reads: (string | number | null)[] = [];
  const reviewed = await reviewShelfLabelTargets(
    targets,
    () => true,
    async (cursor) => {
      reads.push(cursor);
      return cursor === null ? [entry('a')] : cursor === 20 ? [entry('far')] : [entry('b'), entry('c')];
    },
  );
  expect(reads).toEqual(['next', null, 20]);
  expect(reviewed).toEqual(['c', 'a', 'far', 'b']);
});

test('label review excludes withdrawn, stale and recreated entries and never adds an unrelated row', async () => {
  const targets = [
    target('withdrawn', null),
    target('moved', null),
    target('stale', null),
    target('recreated', null),
    target('expired-window', 'expired'),
    target('current', 'next'),
  ];
  const reviewed = await reviewShelfLabelTargets(
    targets,
    () => true,
    async (cursor) => {
      if (cursor === 'expired') return null;
      if (cursor === 'next') return [entry('moved'), entry('current')];
      return [
        { ...entry('stale'), revision: 3 },
        { ...entry('recreated'), incarnationId: 'new-incarnation' },
        entry('unrelated'),
      ];
    },
  );
  expect(reviewed).toEqual(['current']);
});

test('label review discards an in-flight batch after currentness is lost and leaves later windows unread', async () => {
  const targets = Array.from({ length: 5 }, (_, index) => target(`page-${index}`, `page-${index}`));
  const reads: (string | number | null)[] = [];
  let current = true;
  const reviewed = await reviewShelfLabelTargets(
    targets,
    () => current,
    async (cursor) => {
      reads.push(cursor);
      await Promise.resolve();
      if (cursor === 'page-0') current = false;
      return typeof cursor === 'string' ? [entry(cursor)] : [];
    },
  );
  expect(reviewed).toBeUndefined();
  expect(reads).toEqual(['page-0', 'page-1', 'page-2', 'page-3']);
});

test('label selection adds across windows up to the cap and keeps the first snapshot for a duplicate', () => {
  const selection = createShelfLabelSelection(
    { type: 'schema:Book', state: 'reading', orderBy: 'lastActivity', direction: 'desc', locale: 'en' },
    () => true,
  );
  const first = target('first', null);
  const duplicate = target('first', 'next');
  duplicate.entry.revision++;
  const later = Array.from({ length: shelfSelectionLimit }, (_, index) => target(`later-${index}`, 'next'));
  expect(selection.add([first])).toBe(false);
  expect(selection.add([duplicate, ...later])).toBe(true);
  expect(selection.snapshot()).toEqual([first, ...later.slice(0, shelfSelectionLimit - 1)]);
});

test('mixed review preserves exact removal evidence and separates absent, failed and full reads', async () => {
  const ids = ['present', 'absent', 'full', 'refused', 'last'];
  const progress: number[] = [];
  const membership = await inspectShelfLabel(
    ids,
    'label',
    () => true,
    async (subjectId) => {
      if (subjectId === 'refused') throw new Error('Read refused');
      return {
        ok: true,
        full: subjectId === 'full',
        assignment: subjectId === 'present' ? { id: 'original', revision: 6 } : null,
      };
    },
    (count) => progress.push(count),
  );
  expect(progress).toEqual([4, 5]);
  expect(ids.map((id) => labelReviewSkip('assign', membership!.get(id)!)?.status)).toEqual([
    'present',
    undefined,
    'failed',
    'failed',
    undefined,
  ]);
  const row = entry('present');
  const sent: ShelfLabelIntent[] = [];
  await executeShelfLabelRequest(
    { ...request('unassign', [row]), membership: membership! },
    {
      isCurrent: () => true,
      entry: () => row,
      readAssignment: async () => {
        throw new Error('A later assignment must not replace the reviewed one');
      },
      mutate: async (intent) => {
        sent.push(intent);
        return { status: 'removed' };
      },
      record: () => {},
    },
  );
  expect(sent[0]?.input).toMatchObject({ intent: 'unassign', assignmentId: 'original', revision: 6 });
});

test('a removal serializes captured assignment CAS, skips absent labels and leaves other personal facts alone', async () => {
  const rows = [entry('a'), entry('b'), entry('c')];
  const before = structuredClone(rows);
  const operation = request('unassign', rows);
  const mutations: ShelfLabelIntent[] = [];
  const outcomes: [string, ShelfLabelOutcome['status']][] = [];
  let active = 0;
  let max = 0;
  await executeShelfLabelRequest(operation, {
    isCurrent: () => true,
    entry: (id) => rows.find((row) => row.subjectId === id),
    readAssignment: async (id, labelId) => {
      expect(labelId).toBe('label');
      return { ok: true, assignment: id === 'b' ? null : { id: `assignment-${id}`, revision: 7 } };
    },
    mutate: async (intent) => {
      max = Math.max(max, ++active);
      await Promise.resolve();
      mutations.push(intent);
      active--;
      return { status: 'removed' };
    },
    record: (id, result) => outcomes.push([id, result.status]),
  });
  expect(mutations.map((intent) => intent.input)).toEqual(
    ['a', 'c'].map((subjectId) => ({
      intent: 'unassign',
      subjectId,
      labelId: 'label',
      assignmentId: `assignment-${subjectId}`,
      revision: 7,
      idempotencyKey: expect.any(String),
    })),
  );
  expect(mutations.every((intent) => intent.operationId === operation.id)).toBe(true);
  expect(new Set(mutations.map((intent) => intent.input.idempotencyKey)).size).toBe(2);
  expect(outcomes).toEqual([
    ['a', 'removed'],
    ['b', 'unchanged'],
    ['c', 'removed'],
  ]);
  expect(rows).toEqual(before);
  expect(max).toBe(1);
});

test('changed revisions stop removal after its read, and retirement drops old callbacks before a write', async () => {
  for (const retired of [false, true]) {
    const row = entry('a');
    const operation = request('unassign', [row, entry('b')]);
    let current = true;
    const outcomes: string[] = [];
    let writes = 0;
    await executeShelfLabelRequest(operation, {
      isCurrent: () => current,
      entry: () => row,
      readAssignment: async () => {
        if (retired) current = false;
        else row.revision++;
        return { ok: true, assignment: { id: 'assignment-a', revision: 7 } };
      },
      mutate: async () => {
        writes++;
        return { status: 'removed' };
      },
      record: (_, result) => outcomes.push(result.status),
    });
    expect(writes).toBe(0);
    expect(outcomes).toEqual(retired ? [] : ['conflicted']);
  }
});

test('an assignment uses only the captured targets and stops at uncertainty', async () => {
  const rows = [entry('a'), entry('b'), entry('c')];
  const selection = rows.slice(0, 2);
  const operation = request('assign', selection);
  selection.splice(0, 2, rows[2]!);
  const sent: string[] = [];
  const outcomes: string[] = [];
  await executeShelfLabelRequest(operation, {
    isCurrent: () => true,
    entry: (id) => rows.find((row) => row.subjectId === id),
    readAssignment: async () => {
      throw new Error('assign must not read assignments');
    },
    mutate: async (intent) => {
      sent.push(intent.input.subjectId);
      return { status: 'unknown' };
    },
    record: (_, result) => outcomes.push(result.status),
  });
  expect(sent).toEqual(['a']);
  expect(outcomes).toEqual(['unknown']);
  expect(operation.targets.map((target) => target.entry.subjectId)).toEqual(['a', 'b']);
});

test('a renamed label stops remaining writes without losing completed receipts', async () => {
  const rows = [entry('first'), entry('renamed'), entry('last')];
  const receipts: unknown[] = [];
  await executeShelfLabelRequest(request('assign', rows), {
    isCurrent: () => true,
    entry: (id) => rows.find((row) => row.subjectId === id),
    readAssignment: async () => {
      throw new Error('assign must use the reviewed revision');
    },
    mutate: async ({ input }) => {
      expect(input).toMatchObject({ labelId: 'label', expectedLabelRevision: 4 });
      return input.subjectId === 'first'
        ? { status: 'assigned' }
        : { status: 'conflicted', currentLabelName: 'Finished' };
    },
    record: (id, result) => receipts.push([id, result]),
  });
  expect(receipts).toEqual([
    ['first', { status: 'assigned' }],
    ['renamed', { status: 'conflicted', currentLabelName: 'Finished' }],
  ]);
});
