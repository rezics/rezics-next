import { ChangeSet, EditorSelection, Text } from '@codemirror/state';
import { expect, test } from 'bun:test';
import { ManuscriptNavigation } from '../src/manuscript-navigation.ts';
import { PassageSearch } from '../src/passage-search.ts';

test('the next result page can begin with a literal split across scan blocks', () => {
  const needle = '🪶[a]';
  const prefix = needle.repeat(20).padEnd(32_767, ' ');
  const doc = Text.of([prefix + '🪶[A]' + needle, needle]);
  const search = new PassageSearch(doc, needle, false);
  while (!search.scan(prefix.length + 1)) {
    // Resume at the next block.
  }
  expect(search.total).toBe(23);
  expect(search.first).toBe(21);
  expect(search.page(20, 20)).toEqual([32_767, 32_772, 32_778]);
});

test('edits move both sides of a jump and a new jump retires only the forward branch', () => {
  const navigation = new ManuscriptNavigation();
  const origin = { selection: EditorSelection.single(10, 5), preview: { at: 4, previous: true, scrollTop: 80 } };
  const next = { selection: EditorSelection.single(2) };
  navigation.leave(origin);
  navigation.map(ChangeSet.of({ from: 0, insert: '## Scene\n' }, 12));
  const returned = navigation.go('back', next)!;
  expect(returned.selection.main.anchor).toBe(19);
  expect(returned.selection.main.head).toBe(14);
  expect(returned.preview?.at).toBe(13);
  navigation.map(ChangeSet.of({ from: 0, to: 1 }, 21));
  expect(navigation.go('forward', returned)?.selection.main.head).toBe(1);
  navigation.go('back', next);
  navigation.leave(returned);
  expect(navigation.canGoForward).toBe(false);
  expect(navigation.canGoBack).toBe(true);
});

test('jumping directly to the oldest retained place still permits a return and single steps', () => {
  const navigation = new ManuscriptNavigation();
  const place = (line: number) => ({ selection: EditorSelection.single(line) });
  for (let line = 0; line < 52; line++) navigation.leave(place(line));
  const oldest = navigation.go('back', place(52), 50)!;
  expect(oldest.selection.main.head).toBe(2);
  expect(navigation.canGoBack).toBe(false);
  const [previous] = navigation.stops();
  expect(previous?.steps).toBe(50);
  const returned = navigation.go(previous!.direction, oldest, previous!.steps)!;
  expect(returned.selection.main.head).toBe(52);
  expect(navigation.go('back', returned)?.selection.main.head).toBe(51);
});
