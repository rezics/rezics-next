import { expect, test } from 'bun:test';
import { fromPlainText, type DocumentNode } from '@rezics/document';
import {
  advance,
  choiceBlock,
  compileChapter,
  choiceMemoryKey,
  storyMismatch,
  variantBlock,
  InvalidMove,
  passage,
  replayTrial,
  sampleTrials,
  start,
  trialStop,
  type ChoiceOption,
  type Outcome,
} from '../src/index.ts';

const id = (i: number) => '00000000-0000-7000-8000-' + i.toString().padStart(12, '0');
const text = (value: string) => fromPlainText(value, 'blocks').doc.content![0]!;
const option = (i: number, outcome: Outcome, properties: Partial<ChoiceOption> = {}): ChoiceOption => ({
  id: 'option:' + i.toString().padStart(32, '0'),
  label: 'Choice ' + i,
  outcome,
  ...properties,
});
const point = (i: number, options: ChoiceOption[], min = 1, max = 1) =>
  choiceBlock(
    'point-' + i,
    {
      choicePointId: 'choice-point:' + i.toString().padStart(32, '0'),
      options,
      min,
      max,
    },
    'Choose',
  );
const book = (...content: DocumentNode[]) =>
  compileChapter({ version: 'rezics-document-v1', profile: 'blocks', doc: { type: 'doc', content } });

test('an indirect detour returns to the next decision even when translated paragraphs move', () => {
  const depart = option(1, { kind: 'call', occurrenceId: id(2) });
  const choose = option(2, { kind: 'end' }, { enabledIf: [{ key: 'clue', op: 'eq', value: 1 }] });
  const shortcut = option(3, { kind: 'continue' });
  const first = point(1, [depart, shortcut]);
  const second = point(2, [choose]);
  const home = book(text('A'), first, text('B'), second, text('C'));
  const translated = book(text('One'), text('Two'), first, text('Three'), text('Four'), second);
  const forward = option(4, { kind: 'goto', occurrenceId: id(3) }, { effects: [{ key: 'clue', op: 'add', value: 1 }] });
  const detour = book(point(3, [forward]));
  const startHere = start(id(1));
  const visit = advance(home, startHere, 0, [depart.id]);
  const via = advance(detour, visit, 1, [forward.id]);
  const rest = book(text('Return after reading the entire note.'));
  expect(passage(rest, via).status).toBe('return');
  const back = advance(rest, via, 2, []);
  expect(back).toMatchObject({ transition: 'return', resumeStep: 0, lastFork: 0 });
  expect(passage(translated, back).blocks.map((p) => p.content?.[0]?.text)).toEqual(['Three', 'Four']);
  const end = advance(home, back, 3, [choose.id]);
  expect(passage(home, end)).toMatchObject({ status: 'finished', blocks: [], options: [] });
  const skipped = advance(home, startHere, 0, [shortcut.id]);
  expect(passage(home, skipped).status).toBe('blocked');
  expect(() => advance(home, skipped, 5, [choose.id])).toThrow(InvalidMove);
  expect(startHere.counters).toEqual([]);
});

test('replay recognises an ending extended by a new choice and a replaced unanswered decision', async () => {
  const entry = id(1);
  const shore = id(2);
  const departure = book(point(1, [option(1, { kind: 'goto', occurrenceId: shore })]));
  let arrival = book(text('You are home.'));
  const read = async (occurrenceId: string) => (occurrenceId === entry ? departure : arrival);
  const [sample] = (await sampleTrials(read, entry, [])).samples;
  expect(sample!.route.stop).toEqual({ kind: 'finished' });
  arrival = book(text('The lamp is still on.'));
  expect((await replayTrial(read, sample!.route)).status).toBe('finished');
  const more = point(2, [option(2, { kind: 'end' })]);
  arrival = book(text('The lamp is still on.'), more);
  const changed = (await sampleTrials(read, entry, [sample!.route])).recorded[0]!;
  expect(changed.problem).toEqual({
    reason: 'changed_ending',
    occurrenceId: shore,
    choicePointId: arrival.choices[0]!.choicePointId,
    step: 1,
  });
  const paused = { ...sample!.route, stop: trialStop(arrival, changed.visits.at(-1)!) };
  expect((await replayTrial(read, paused)).status).toBe('open');
  arrival = book(point(3, [option(3, { kind: 'end' })]));
  expect((await replayTrial(read, paused)).problem).toMatchObject({ reason: 'changed_decision', step: 1 });
});

test('selection checks use pre-choice state and effects run once in author order', () => {
  const next = { kind: 'continue' } as const;
  const key = '__proto__';
  const a = option(1, next, { effects: [{ key, op: 'set', value: 4 }] });
  const b = option(2, next, { enabledIf: [{ key, op: 'eq', value: 0 }], effects: [{ key, op: 'add', value: 3 }] });
  const hidden = option(3, next, { visibleIf: [{ key, op: 'gt', value: 0 }] });
  const chapter = book(point(1, [a, b, hidden], 2, 2));
  const visit = start(id(1));
  for (const ids of [[a.id], [a.id, a.id], [a.id, hidden.id], [b.id, a.id, hidden.id]])
    expect(() => advance(chapter, visit, 0, ids)).toThrow(InvalidMove);
  const result = advance(chapter, visit, 0, [b.id, a.id]);
  expect(result.selected).toEqual([a.id, b.id]);
  expect(result.counters).toEqual([{ key, value: 7 }]);
  expect(passage(chapter, result).status).toBe('finished');
});

test('a remembered choice belongs to its placement and translated prose cannot silently change branches', () => {
  const lend = option(1, { kind: 'continue' }, { remember: true });
  const keep = option(2, { kind: 'continue' });
  const select = point(1, [lend, keep]);
  const key = choiceMemoryKey(id(1), lend.id);
  const broken = choiceMemoryKey('-'.repeat(36), lend.id);
  expect(() => point(1, [{ ...keep, visibleIf: [{ key: broken, op: 'eq', value: 1 }] }])).toThrow('Invalid choice');
  const variantId = 'variant:' + '1'.repeat(32);
  const lamp = (line: string, value = 1) =>
    variantBlock(
      'lamp',
      {
        variantId,
        alternatives: [{ id: 'alternative:' + '2'.repeat(32), when: [{ key, op: 'eq', value }], text: line }],
      },
      'The quay is dark.',
    );
  const chapter = book(select, lamp('Light on the water.'));
  const french = book(text('Le quai'), select, lamp('Une lumière sur l’eau.'));
  const arrive = (at: string, choice: string) => advance(chapter, start(at), 0, [choice]);
  const first = arrive(id(1), lend.id);
  expect(passage(french, first).blocks[0]).toMatchObject({
    type: 'paragraph',
    attrs: { id: 'lamp' },
    content: [{ text: 'Une lumière sur l’eau.' }],
  });
  for (const visit of [arrive(id(2), lend.id), arrive(id(1), keep.id)]) {
    expect(passage(chapter, visit).blocks[0]?.content?.[0]?.text).toBe('The quay is dark.');
  }
  expect(storyMismatch(chapter, french)).toBeNull();
  expect(storyMismatch(chapter, book(select, lamp('Other', 0)))).toEqual({
    variantId,
    alternativeId: 'alternative:' + '2'.repeat(32),
    ruleGroup: 'when',
    ruleRow: 0,
    rulePart: 'value',
  });
  expect(storyMismatch(chapter, book(lamp('Before'), select))).toEqual({ variantId });
  expect(storyMismatch(chapter, book(point(1, [{ ...lend, remember: false }, keep]), lamp('A')))).toMatchObject({
    optionId: lend.id,
  });
});
