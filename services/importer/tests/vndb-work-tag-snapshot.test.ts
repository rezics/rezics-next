import { expect, test } from 'bun:test';
import {
  projectVndbWorkTagSnapshot,
  VNDB_WORK_TAG_ATTRIBUTION,
  VNDB_WORK_TAG_SNAPSHOT_MAX_BYTES,
  type VndbWorkTagSnapshotInput,
} from '@rezics/definitions/vndb-work-tag-snapshot';
import { readVndbWorkTagSnapshot } from '../src/providers/vndb/vndb-work-tag-snapshot';

const origin = {
  version: 1,
  workId: 'v17',
  source: {
    url: 'https://vndb.org/v17/tags#tags',
    asOf: '2026-12-02',
    attribution: VNDB_WORK_TAG_ATTRIBUTION,
    databaseLicence: 'ODbL-1.0',
    contentsLicence: 'LicenseRef-DbCL-1.0',
  },
} as const;
type DisplayCapture = Extract<VndbWorkTagSnapshotInput, { capture: 'display' }>;
const rows = (mode: number): DisplayCapture['snapshots'][number] => [
  ['g110', 'Category', null, 0, null, 'heading', false, false, null],
  ['g120', 'Parent', '1.6', 0, null, 'parent', false, true, null],
  ['g130', 'Child', '0.0', 1, 2, 'direct', mode === 2, false, null],
];
const capture = (): DisplayCapture => ({
  ...origin,
  capture: 'display',
  snapshots: [rows(0), rows(1), rows(2)],
});
const blob = (input: unknown) => new Blob([JSON.stringify(input)]);

test('the importer reads one exact dated capture without promoting it to live data', async () => {
  const supplied = capture();
  const read = await readVndbWorkTagSnapshot(blob(supplied), 'v17');
  expect(read).toMatchObject({
    workId: 'v17',
    provenance: { ...origin.source, kind: 'captured' },
    snapshots: supplied.snapshots,
  });
  expect(read.provenance.digest).toMatch(/^[0-9a-f]{64}$/);
  expect(read.snapshots[0][2]).toEqual(['g130', 'Child', '0.0', 1, 2, 'direct', false, false, null]);
  expect(read.snapshots[2][2]?.[6]).toBe(true);

  supplied.snapshots[0][2]![4] = 123;
  expect(read.snapshots[0][2]?.[4]).toBe(2);
  expect((await readVndbWorkTagSnapshot(blob(capture()), 'v17')).provenance.digest).toBe(read.provenance.digest);
});

test('the reader rejects missing provenance, unsupported source rows, invalid UTF-8 and oversize bytes', async () => {
  const valid = capture();
  const inconsistent = capture();
  inconsistent.snapshots[1][2]![4] = 200;
  const duplicates = capture();
  duplicates.snapshots[2].push(duplicates.snapshots[2][0]!);
  const hiddenLeak = capture();
  for (const snapshot of hiddenLeak.snapshots) snapshot[2]![8] = 'Major spoiler';
  const entries = [
    { input: valid, work: 'v18' },
    { input: { ...valid, source: { ...origin.source, url: 'https://example.com/v17/tags#tags' } } },
    { input: { ...valid, source: { ...origin.source, asOf: '2026-02-30' } } },
    { input: { ...valid, source: { ...origin.source, asOf: undefined } } },
    { input: { ...valid, source: { ...origin.source, contentsLicence: 'CC0-1.0' } } },
    { input: { ...valid, voters: [{ uid: 'u17', vote: 3 }] } },
    { input: { ...valid, live: true } },
    { input: inconsistent },
    { input: duplicates },
    { input: hiddenLeak },
  ];
  for (const { input, work } of entries) {
    await expect(readVndbWorkTagSnapshot(blob(input), work ?? 'v17')).rejects.toThrow();
  }
  await expect(readVndbWorkTagSnapshot(new Blob([new Uint8Array([255])]), 'v17')).rejects.toThrow();
  await expect(
    readVndbWorkTagSnapshot(new Blob([new Uint8Array(VNDB_WORK_TAG_SNAPSHOT_MAX_BYTES + 1)]), 'v17'),
  ).rejects.toThrow('exceeds byte limit');
});

test('complete main-edge observations compute parent values before applying spoilers and preserve direct parents', async () => {
  const tree = {
    ...origin,
    capture: 'primary-tree',
    nodes: [
      { id: 'g3', label: 'Parent', mainParent: 'g1', direct: null },
      { id: 'g8', label: 'Hidden child', mainParent: 'g5', direct: { score: 3, votes: 32000, spoiler: 2, lie: false } },
      { id: 'g5', label: 'Hidden branch', mainParent: 'g3', direct: null },
      { id: 'g1', label: 'Category', mainParent: null, direct: null },
      { id: 'g4', label: 'Direct parent', mainParent: 'g1', direct: { score: 0.25, votes: 8, spoiler: 0, lie: false } },
      { id: 'g7', label: 'Second child', mainParent: 'g4', direct: { score: 1.75, votes: 4, spoiler: 1, lie: true } },
      { id: 'g6', label: 'Visible child', mainParent: 'g3', direct: { score: 1, votes: 2, spoiler: 0, lie: false } },
    ],
  } as const;
  const { snapshots } = await readVndbWorkTagSnapshot(blob(tree), 'v17');
  expect(snapshots.map((rows) => rows.map(([id]) => id))).toEqual([
    ['g1', 'g4', 'g3', 'g6'],
    ['g1', 'g4', 'g7', 'g3', 'g6'],
    ['g1', 'g4', 'g7', 'g3', 'g5', 'g8', 'g6'],
  ]);
  expect(snapshots[0][1]).toEqual(['g4', 'Direct parent', '0.2', 0, 8, 'parent', false, false, null]);
  expect(snapshots[0][2]).toEqual(['g3', 'Parent', '2.0', 0, null, 'parent', false, true, null]);
  expect(snapshots[1][2]).toEqual(['g7', 'Second child', '1.8', 1, 4, 'direct', false, false, 'Minor spoiler']);
  expect(snapshots[2][2]?.[6]).toBe(true);
  expect(snapshots[2][4]).toEqual(['g5', 'Hidden branch', '3.0', 1, null, 'inherited', false, true, 'Major spoiler']);
  expect(snapshots[2][5]?.[4]).toBe(32000);

  const extraField = { ...tree, nodes: [{ ...tree.nodes[0], uid: 'u17' }, ...tree.nodes.slice(1)] };
  const absentParent = { ...tree, nodes: tree.nodes.slice(0, 3) };
  const cycle = { ...tree, nodes: [{ ...tree.nodes[0], mainParent: 'g5' }, ...tree.nodes.slice(1)] };
  for (const invalid of [extraField, absentParent, cycle]) {
    expect(() => projectVndbWorkTagSnapshot(invalid, 'v17')).toThrow();
  }
});
