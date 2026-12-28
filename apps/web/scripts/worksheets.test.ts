import { expect, test } from 'bun:test';
import { readTable } from '@rezics/definitions/research-table';
import { checkFiles, checks } from './worksheets/index';

const csv = (rows: string) => new File([rows], 'records.csv');
const check = (name: string, ...rows: string[]) => checkFiles(checks.get(name)!, rows.map(csv));

test('a moved cue changes the join even for the fourth entry', async () => {
  const inputs = [csv('Source\nA\nB\nC\nD'), csv('Source\nA\nC\nB\nD')];
  const entrances = checks.get('entrances')!;
  await expect(checkFiles(entrances, inputs)).rejects.toThrow('complete');
  const before = await checkFiles(entrances, inputs, 'complete');
  expect(before.findings.at(-1)).toMatchObject({ row: 4, other: 4, before: 'C', after: 'B' });
  const after = await checkFiles(checks.get('directions')!, inputs, 'complete');
  expect(after.findings.filter((f) => f.state !== 'same').map((f) => f.row)).toEqual([1, 2, 3]);
});

test('a revision counts physical cards and withholds totals for incomplete artwork', async () => {
  const deck = 'Source,Front,Back,Copies\n007,A,B,2\n7,A,B,1';
  const update = 'Source,Front,Back,Copies\n7,A,B,2\n007,A,C,2';
  expect((await check('reprints', deck, update)).findings.at(-1)).toEqual({ state: 'total', print: 3, remove: 2 });
  const held = await check('reprints', deck, update.replace(',C,', ',,'));
  expect(held.findings.map((f) => f.state)).toEqual(['check', 'revise']);
});

test('the old build and ambiguous or blank returns cannot supply announcement titles', async () => {
  const plan = 'Source,Build,Title\n001,B,Menu\n002,B,Ending\n003,B,Audio\n004,B,Maps';
  const received = 'Source,Build,Result,Title\n001,B,Pass,Secret\n002,A,Pass,X\n003,B,Pass,Y\n003,B,Fail,Y\n004,B,,Z';
  expect((await check('retests', plan, received)).file?.text).toBe('Menu');
  const credits = await check(
    'credits',
    'Source,Title\n1,Lee\n2,Lee\n3,An',
    'Source,Title,Print\n2,Lee,Omit\n1,Lea,Print',
  );
  expect(credits.file?.text).toBe('Lea');
});

test('a reveal can fill one blank without overriding a swatch or choosing between duplicates', async () => {
  const rows = ['01', '02', '03'].map((v, i) => ({
    id: i + 1,
    source: 'May',
    title: v,
    finding: 'private',
    year: null,
    status: 'queue',
    answers: { p1: v, ...(i === 2 ? { p2: 'Green' } : {}) },
  }));
  const table = new File(
    [
      JSON.stringify({
        format: 'rezics.research-table.v1',
        nextId: 4,
        rows,
        properties: [
          { key: 'p1', name: 'Vial', type: 'text' },
          { key: 'p2', name: 'Ink', type: 'text' },
        ],
      }),
    ],
    'ink.json',
  );
  const reply = csv('Source,Vial,Ink\nMay,02,Black\nMay,01,Blue\nMay,02,Blue\nMay,03,Yellow');
  const { file } = await checkFiles(checks.get('ink')!, [table, reply]);
  const saved = readTable(new TextEncoder().encode(file!.text));
  expect(saved.rows.map((r) => [r.answers?.p2, r.finding])).toEqual([
    ['Blue', 'private'],
    [undefined, 'private'],
    ['Green', 'private'],
  ]);
});
