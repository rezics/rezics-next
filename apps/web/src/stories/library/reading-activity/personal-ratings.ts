import type { PersonalAnswer, PersonalDefinition } from '@rezics/client';
import type { PersonalPort } from '../../../ratings/personal-questions/page';

const id = (index: number) => '019a1b2c-3d4e-7042-8a00-5ab1ec70' + String(index).padStart(4, '0');
export const personalViewer = { accountId: id(1) };
export const personalDestination = id(12);
function criterion(index: number, label: string, meaning: string, retired = false): PersonalDefinition {
  return {
    id: id(index),
    label,
    meaning,
    grain: 'work',
    scale: { min: 0, max: 10, displayStep: 1 },
    lifecycle: { state: retired ? 'retired' : 'active', revision: retired ? 2 : 1 },
  };
}
const definitions = [
  criterion(2, 'Characterization', 'How believable are the changes in the characters?'),
  criterion(3, 'Characterization', 'Can I recognize each speaker without a dialogue tag?'),
  criterion(4, 'Pacing', 'How well does the middle of the book sustain the opening’s momentum?'),
  criterion(5, 'Characterization', 'Can I understand their choies?', true),
  criterion(6, 'Setting', 'How strongly can I picture the places in this story?'),
  criterion(7, 'Structure', 'Does each scene earn its place?'),
];

function score(index: number, value: string, units: number, targetState: PersonalAnswer['targetState'] = 'current'): PersonalAnswer {
  const type = targetState === 'retyped' ? 'schema:BookSeries' : 'schema:Book';
  return {
    targetId: id(index),
    subject: {
      id: targetState === 'merged' ? id(12) : id(index),
      type,
      types: [type],
      label: { value, language: 'en' },
      creativeWork: true,
      cover: null,
    },
    targetState,
    units,
    revision: 4,
    at: new Date(Date.UTC(2026, 9, index, 12)).toISOString(),
  };
}

export function privateRatingsFixture(uncertain: boolean): PersonalPort {
  const values = new Map<string, PersonalAnswer[]>([
    [id(2), [
      score(11, 'Snow Country', 9),
      score(12, 'Kokoro', 8),
      score(13, 'The Sea of Fertility', 6, 'retyped'),
      score(14, 'Kokoro', 0, 'merged'),
    ]],
    [id(3), [score(12, 'Kokoro', 3)]],
    [id(4), [
      'Emma', 'The Bell Jar', 'Frankenstein', 'Passing', 'Middlemarch', 'Villette', 'The Well of Loneliness',
      'To the Lighthouse', 'The Waves', 'Cranford', 'Rebecca', 'Jane Eyre', 'Orlando', 'The Mill on the Floss',
      'Silas Marner', 'Persuasion', 'Mansfield Park', 'Mrs Dalloway', 'Agnes Grey', 'The Professor', 'North and South',
    ].map((title, index) => score(51 - index, title, 10 - Math.floor(index / 2)))],
    [id(5), [score(12, 'Kokoro', 8), score(14, 'Kokoro', 0, 'merged')]],
    [id(6), [score(11, 'Snow Country', 2)]],
  ]);
  // A continuation tracks the last raw key, even if that row is subsequently cleared.
  const pacingTail = values.get(id(4))!.at(-1)!.targetId;
  let lost: string | undefined;
  const cleared = new Set<string>();
  return {
    current: () => true,
    writable: true,
    async read(selection) {
      if (selection.kind === 'directory') {
        const { state, prefix = '' } = selection.input;
        const questions = definitions.filter(
          (q) => q.lifecycle.state === state && q.label.toLowerCase().startsWith(prefix.normalize('NFKC').toLowerCase()),
        );
        return { kind: 'directory', page: { viewer: personalViewer, questions, next: null } };
      }
      const question = definitions.find((q) => q.id === selection.input.questionId)!;
      const sparse = question.id === id(6) && !selection.input.cursor;
      const tail = selection.input.cursor === 'next-20';
      const rows = values.get(question.id) ?? [];
      const answers = sparse ? [] : tail ? rows.filter((row) => row.targetId === pacingTail) : rows.slice(0, 20);
      const next = sparse ? 'after-empty' : !tail && rows.length > 20 ? 'next-20' : null;
      return { kind: 'answers', page: { viewer: personalViewer, question, answers, canClear: true, next } };
    },
    async exact(targetId, action) {
      const question = definitions.find((q) => q.id === action.questionId)!;
      const key = question.id + '/' + targetId;
      const rows = values.get(question.id) ?? [];
      const row = rows.find((item) => item.targetId === targetId);
      const current = {
        ...question,
        targetChanged: targetId === id(14) || targetId === id(13),
        answer: { units: null, revision: 5 },
      };
      if (action.kind === 'read')
        return cleared.has(key)
          ? { kind: 'page', page: { targetId, questions: [current], next: null } }
          : { kind: 'unavailable' };
      const frozen = JSON.stringify([targetId, action]);
      if (lost) {
        if (lost !== frozen) return { kind: 'conflict' };
        lost = undefined;
        return { kind: 'saved', questionId: question.id, current: null };
      }
      if (!row || action.expectedRevision !== row.revision || action.units !== null ||
          action.expectedLifecycleRevision !== question.lifecycle.revision) return { kind: 'conflict' };
      values.set(question.id, rows.filter((item) => item.targetId !== targetId));
      cleared.add(key);
      if (uncertain) {
        lost = frozen;
        return { kind: 'uncertain' };
      }
      return { kind: 'saved', questionId: question.id, current };
    },
  };
}
