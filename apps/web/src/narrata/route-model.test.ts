import type { Choice, ChoiceOption } from '@rezics/narrata';
import { expect, test } from 'bun:test';
import { ReaderFailure, type GamebookSource } from './contract';
import { narrataReaderCopy } from './reader-copy';
import { localRoute } from './route-model';
import { GamebookSession } from './session';

const entry = '00000000-0000-7000-8000-000000000001';
const pier = '00000000-0000-7000-8000-000000000002';
const option = (n: string) => 'option:' + n.repeat(32);
const point = (id: string, options: ChoiceOption[]): Choice => ({
  choicePointId: 'choice-point:' + id.repeat(32),
  options,
});

test('two branches into the same chapter keep their own conditions and share one lazy program read', async () => {
  const destination = { kind: 'goto', occurrenceId: pier } as const;
  const opening = point('a', [
    { id: option('1'), label: 'Take a lamp', outcome: destination, effects: [{ key: 'lamp', op: 'set', value: 1 }] },
    { id: option('2'), label: 'Leave now', outcome: destination },
  ]);
  const landing = point('b', [
    { id: option('3'), label: 'Signal', outcome: { kind: 'end' }, visibleIf: [{ key: 'lamp', op: 'eq', value: 1 }] },
    { id: option('4'), label: 'Wait', outcome: { kind: 'end' } },
  ]);
  const reads: string[] = [];
  let withdrawn = false;
  const forbidden = async (): Promise<never> => {
    throw new Error('Guest previews cannot request prose, languages or private progress');
  };
  const source: GamebookSource = {
    async program(occurrenceId) {
      reads.push(occurrenceId);
      if (withdrawn && occurrenceId === pier) throw new ReaderFailure('denied');
      return {
        occurrenceId,
        title: occurrenceId === entry ? 'Station' : 'Pier',
        language: 'en',
        href: '/en/books/' + entry + '/read?occurrence=' + occurrenceId,
        choices: [occurrenceId === entry ? opening : landing],
      };
    },
    read: forbidden,
    save: forbidden,
    chapter: forbidden,
    languages: forbidden,
  };
  const session = new GamebookSession(
    { catalogueId: entry, release: pier, gamebookEntryId: entry, locale: 'en' },
    source,
    'guest',
  );
  await session.open();
  const reading = session.snapshot().reading!;
  const route = await localRoute(source, reading, narrataReaderCopy('en'));
  expect(reads).toEqual([entry]);
  const [withLamp, withoutLamp] = route.steps[0]!.choices;
  expect(withLamp!.target).not.toBe(withoutLamp!.target);
  const [lit, dark] = await Promise.all([route.expand(withLamp!.target!), route.expand(withoutLamp!.target!)]);
  expect(lit.choices.map((o) => o.label)).toEqual(['Signal', 'Wait']);
  expect(dark.choices.map((o) => o.label)).toEqual(['Wait']);
  expect(reads).toEqual([entry, pier]);
  route.hide();
  withdrawn = true;
  await expect(route.expand(withLamp!.target!)).rejects.toMatchObject({ kind: 'denied' });
  expect(reads).toEqual([entry, pier, pier]);
  expect(session.snapshot().reading).toBe(reading);
  expect(reading.visit.counters).toEqual([]);
  session.dispose();
});

test('inspecting an earlier ending follows its own parents and keeps the later ending current', async () => {
  const { openStormLedger } = await import('./storm-ledger-reader-fixture');
  const { source, scope } = await openStormLedger('en');
  const session = new GamebookSession(scope, source);
  await session.open();
  const choose = (index: number) => session.choose([session.snapshot().reading!.passage.options[index]!.id]);
  await choose(0);
  await choose(0);
  await choose(0);
  await session.revisit(2);
  await choose(2);
  const reading = session.snapshot().reading!;
  const route = await localRoute(source, reading, narrataReaderCopy('en'), 3);
  expect(route.steps.map((s) => s.step)).toEqual([0, 1, 2, 3]);
  expect(route.steps.at(-1)?.title).toBe('The harbor answered');
  expect(
    route.steps
      .at(-2)
      ?.choices.filter((o) => o.taken)
      .map((o) => o.label),
  ).toEqual(['Relay the corrected course']);
  expect(session.snapshot().reading).toBe(reading);
  expect(reading.step).toBe(4);
  expect(reading.chapter.title).toBe('The closed causeway');
  session.dispose();
});
