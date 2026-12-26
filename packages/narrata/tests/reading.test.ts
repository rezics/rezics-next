import { expect, test } from 'bun:test';
import { fromPlainText, type DocumentNode } from '@rezics/document';
import {
  advance,
  choiceBlock,
  compileChapter,
  InvalidMove,
  passage,
  start,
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
  expect(passage(translated, back).blocks.map((p) => p.content?.[0]?.text)).toEqual(['Three', 'Four']);
  const end = advance(home, back, 3, [choose.id]);
  expect(passage(home, end)).toMatchObject({ status: 'finished', blocks: [], options: [] });
  const skipped = advance(home, startHere, 0, [shortcut.id]);
  expect(passage(home, skipped).status).toBe('blocked');
  expect(() => advance(home, skipped, 5, [choose.id])).toThrow(InvalidMove);
  expect(startHere.counters).toEqual([]);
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
