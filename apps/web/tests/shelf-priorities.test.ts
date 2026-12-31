import { expect, test } from 'bun:test';
import { matchesHandoff } from '@rezics/operations/agent-handoff';
import { priorityChanges, priorityContext, stagePriorities } from '../src/library/selected-entry-correction/priorities';
import type { ShelfLabelTarget } from '../src/library/shelf/shelf-label-selection';

function edition(number: number): ShelfLabelTarget {
  const subjectId = 'subject-' + number;
  return {
    title: 'Kokoro',
    cursor: 'private-page-' + number,
    entry: {
      subjectId,
      incarnationId: 'entry-' + number,
      revision: 7,
      changeKey: 'private-write-key',
      removeKey: 'private-removal-key',
    },
    inventory: {
      subjectId,
      title: 'Kokoro',
      edition: 'Edition ' + number,
      type: 'bf:Instance',
      added: 'private timestamp',
      finished: '',
      lastActivity: '',
      status: 'planned',
    },
  };
}

test('a later checked edition keeps its exact identity through reordered, partial and continued suggestions', () => {
  const targets = [edition(2), edition(18), edition(33)];
  const drafts = stagePriorities([], {
    kind: 'library',
    edits: [
      { number: 3, priority: 1, note: 'Compare the ending.' },
      { number: 1, priority: 2, note: 'Unrequested replacement.' },
      { number: 2, priority: 3 },
    ],
  });
  drafts[0]!.priorityValue = '7';
  drafts[1]!.priority = 'preserve';
  drafts[2]!.note = 'set';
  drafts[2]!.noteValue = 'My private correction.';
  const context = priorityContext(targets, drafts);
  expect(context.items).toEqual([
    { number: 1, title: 'Kokoro', edition: 'Edition 2', revision: 7, draftPriority: 7 },
    { number: 2, title: 'Kokoro', edition: 'Edition 18', revision: 7 },
    { number: 3, title: 'Kokoro', edition: 'Edition 33', revision: 7, draftPriority: 1 },
  ]);
  const revised = stagePriorities(drafts, {
    kind: 'library',
    edits: [{ number: 3, priority: 8, note: 'Another replacement.' }],
  });
  expect(priorityChanges(targets, revised)?.items).toEqual([
    {
      subjectId: 'subject-2',
      incarnationId: 'entry-2',
      currentRevision: 7,
      priority: { op: 'set', value: 7 },
      note: { op: 'preserve' },
    },
    {
      subjectId: 'subject-33',
      incarnationId: 'entry-33',
      currentRevision: 7,
      priority: { op: 'set', value: 8 },
      note: { op: 'set', value: 'My private correction.' },
    },
  ]);
});

test('assistant edits cannot alias an entry, name an excluded one or substitute a native target', () => {
  const context = priorityContext([edition(2), edition(18)], []);
  const first = { number: 1, priority: 1 };
  for (const edit of [
    { ...first, priority: 10 },
    { number: 3, priority: 2 },
    { number: 2, priority: 2, note: 'Untrusted\u202eoperand' },
    { number: 2, priority: 2, subjectId: 'subject-33' },
  ]) {
    expect(matchesHandoff(context, { kind: 'library', edits: [first, edit] })).toBe(false);
  }
});
