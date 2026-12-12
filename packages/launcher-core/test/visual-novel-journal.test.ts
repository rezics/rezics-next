import type { VisualNovelJournalDraft } from '@rezics/launcher-contract';
import { afterEach, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { link, mkdir, mkdtemp, readFile, readdir, realpath, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { revisionOf } from '../src/extensions/registry.ts';
import { createLauncher } from '../src/index.ts';
import { createGameFootprints } from '../src/plugins/game-footprints.ts';

const scratch = fileURLToPath(new URL('../../../.temp/', import.meta.url));
const roots: string[] = [];
const subjectId = '018943aa-abcd-4abc-9abc-0123456789ab';
const draft: VisualNovelJournalDraft = {
  status: 'paused',
  rating: 9,
  notes: 'A private thought\n次回',
  routes: [
    { name: 'Shared story', completed: true },
    { name: 'The last scene', completed: false },
  ],
};

async function fixture() {
  await mkdir(scratch, { recursive: true });
  const root = await realpath(await mkdtemp(join(scratch, 'vn-journal-')));
  roots.push(root);
  const game = join(root, 'Visual Novel');
  const dataDir = join(root, 'profile');
  const executable = join(game, 'Game.exe');
  await mkdir(game);
  await writeFile(executable, 'fixture', { mode: 0o700 });
  const start = () =>
    createLauncher({
      dataDir,
      catalogUrl: 'https://catalog.example.invalid',
      webUrl: 'https://rezics.example.invalid',
      launcherVersion: '0.1.0',
      openExternal: async () => {
        throw new Error('Unexpected browser request.');
      },
      fetch: (async () => {
        throw new Error('Unexpected network request.');
      }) as unknown as typeof fetch,
    });
  const launcher = start();
  const add = (kind: 'visual-novel' | 'local' = 'visual-novel') =>
    launcher.importInstance({
      kind,
      name: 'First light',
      executable,
      subjectId,
    });
  const { id } = await add();
  const folder = join(dataDir, 'instances', id);
  const index = join(dataDir, 'instances', '.visual-novel-journals.json');
  const record = (revision: string | null) => join(folder, `journal-${revision}.json`);
  return { root, dataDir, game, id, add, folder, index, record, launcher, start, store: launcher.visualNovelJournal };
}

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

test('two installations of one Subject keep separate journals and never modify the game or metadata', async () => {
  const { id, add, folder, game, index, store, start } = await fixture();
  const metadata = join(folder, 'instance.json');
  const before = await readFile(metadata, 'utf8');
  const second = await add();
  expect(await store.list()).toEqual([]);
  expect(await store.read(id)).toEqual({
    instanceId: id,
    status: 'plan',
    rating: null,
    notes: '',
    routes: [],
    revision: null,
    updatedAt: null,
  });
  expect(await readdir(folder)).toEqual(['instance.json']);
  const [first, other] = await Promise.all([
    store.update(id, draft, null),
    store.update(second.id, { ...draft, status: 'completed', rating: null, notes: 'Different' }, null),
  ]);
  expect(await readFile(metadata, 'utf8')).toBe(before);
  expect(await readdir(game)).toEqual(['Game.exe']);
  expect(first.revision).toMatch(/^[a-f0-9]{64}$/u);
  expect(Date.parse(first.updatedAt!)).toBeGreaterThan(0);
  expect(other.revision).not.toBe(first.revision);
  const reopened = start().visualNovelJournal;
  expect(await reopened.read(id)).toEqual(first);
  expect((await reopened.read(second.id)).notes).toBe('Different');
  const summaries = await reopened.list();
  expect(summaries).toHaveLength(2);
  expect(summaries).toContainEqual({
    instanceId: second.id,
    status: 'completed',
    rating: null,
    updatedAt: other.updatedAt,
    completedRoutes: 1,
    totalRoutes: 2,
  });
  expect(summaries).toContainEqual({
    instanceId: id,
    status: 'paused',
    rating: 9,
    updatedAt: first.updatedAt,
    completedRoutes: 1,
    totalRoutes: 2,
  });
  const compact = await readFile(index, 'utf8');
  expect(compact).not.toContain('private');
  expect(compact).not.toContain('last scene');
  expect(compact).not.toContain(subjectId);
});

test('a large Library can hydrate every summary with no private records or per-game lookups', async () => {
  const { index, store, id } = await fixture();
  const journals = Array.from({ length: 2500 }, (_, i) => ({
    instanceId: 'game-fixture-' + i,
    status: 'reading',
    rating: null,
    updatedAt: '2026-11-20T18:20:00.000Z',
    completedRoutes: 2,
    totalRoutes: 3,
    revision: revisionOf(i),
  }));
  await writeFile(index, JSON.stringify({ version: 1, journals, checksum: revisionOf(journals) }));
  const batch = await store.list();
  expect(batch).toHaveLength(2500);
  expect(batch.at(-1)?.instanceId).toBe('game-fixture-2499');
  expect(JSON.stringify(batch)).not.toContain('revision');
  const [saved, during] = await Promise.all([store.update(id, draft, null), store.list()]);
  expect([2500, 2501]).toContain(during.length);
  const after = await store.list();
  expect(after).toHaveLength(2501);
  expect(after.at(-1)?.updatedAt).toBe(saved.updatedAt);
});

test('concurrent edits require the matching revision, including first writes, and successful saves remove old content', async () => {
  const { id, store, folder } = await fixture();
  const updates = await Promise.allSettled([
    store.update(id, draft, null),
    store.update(id, { ...draft, notes: 'other' }, null),
  ]);
  expect(updates.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  const saved = await store.read(id);
  const next = await store.update(
    id,
    { ...draft, notes: '', rating: null, routes: [], status: 'dropped' },
    saved.revision,
  );
  expect(next.revision).not.toBe(saved.revision);
  expect(Date.parse(next.updatedAt!)).toBeGreaterThan(Date.parse(saved.updatedAt!));
  await expect(store.update(id, draft, saved.revision)).rejects.toThrow('journal changed');
  await expect(store.update(id, draft, null)).rejects.toThrow('journal changed');
  expect(await store.read(id)).toEqual(next);
  expect((await readdir(folder)).filter((name) => name.startsWith('journal-'))).toEqual([
    `journal-${next.revision}.json`,
  ]);
  expect(await store.list()).toEqual([
    { instanceId: id, status: 'dropped', rating: null, completedRoutes: 0, totalRoutes: 0, updatedAt: next.updatedAt },
  ]);
});

test('rename and archive preserve journal identity while archived or non-VN writes are blocked', async () => {
  const { id, store, launcher, add, start } = await fixture();
  const saved = await store.update(id, draft, null);
  await launcher.updateVisualNovelSettings(id, { name: 'Other title', subjectId: null });
  expect(await store.read(id)).toEqual(saved);
  await launcher.setLocalGameArchived(id, true);
  await expect(store.read(id)).rejects.toThrow('does not exist');
  await expect(store.update(id, draft, saved.revision)).rejects.toThrow('does not exist');
  expect(await launcher.listInstances()).toEqual([]);
  await launcher.setLocalGameArchived(id, false);
  expect(await start().visualNovelJournal.read(id)).toEqual(saved);
  const local = await add('local');
  await expect(store.update(local.id, draft, null)).rejects.toThrow('visual novel');
  await expect(store.read('../game')).rejects.toThrow('identifier');
});

test('whole drafts reject unknown keys, malformed ratings, duplicate names and excessive input before writing', async () => {
  const { store, id } = await fixture();
  for (const patch of [
    { status: 'finished' },
    { status: null },
    { subjectId },
    { updatedAt: new Date().toISOString() },
    { rating: 0 },
    { rating: 11 },
    { rating: 8.5 },
    { rating: '8' },
    { notes: 'a'.repeat(16001) },
    { notes: '\0' },
    { notes: null },
    { routes: [{ name: ' ', completed: false }] },
    { routes: [{ name: 'Line\nbreak', completed: true }] },
    { routes: [{ name: 'A', completed: 1 }] },
    { routes: [{ name: 'A', completed: true, offset: 2 }] },
    {
      routes: [
        { name: 'A', completed: true },
        { name: ' a  ', completed: false },
      ],
    },
    { routes: Array(101).fill(draft.routes[0]) },
    { routes: [{ name: 'x'.repeat(121), completed: true }] },
  ])
    await expect(store.update(id, { ...draft, ...patch }, null)).rejects.toThrow();
  expect(await store.list()).toEqual([]);
  const saved = await store.update(id, { ...draft, routes: [{ name: '  夏  ', completed: true }] }, null);
  expect(saved.routes[0]?.name).toBe('夏');
});

test('summary reads use only the index and damaged, missing or linked private records cannot be overwritten', async () => {
  const { store, id, record, root } = await fixture();
  const saved = await store.update(id, draft, null);
  const file = record(saved.revision);
  const bytes = await readFile(file, 'utf8');
  for (const damaged of ['{', bytes.replace('private', 'changed'), bytes.replace('paused', 'reading')]) {
    await writeFile(file, damaged);
    await expect(store.read(id)).rejects.toThrow('damaged');
    await expect(store.update(id, draft, saved.revision)).rejects.toThrow('damaged');
    expect(await readFile(file, 'utf8')).toBe(damaged);
  }
  await unlink(file);
  expect(await store.list()).toHaveLength(1);
  await expect(store.update(id, draft, null)).rejects.toThrow('damaged');
  const outside = join(root, 'outside.json');
  await writeFile(outside, bytes);
  await link(outside, file);
  await expect(store.read(id)).rejects.toThrow('damaged');
  await expect(store.update(id, draft, saved.revision)).rejects.toThrow('damaged');
  expect(await readFile(outside, 'utf8')).toBe(bytes);
});

test('a broken summary index blocks destructive fallback even when valid journal files remain', async () => {
  const { id, store, index, record } = await fixture();
  const saved = await store.update(id, draft, null);
  const bytes = await readFile(index, 'utf8');
  for (const damaged of ['{broken', bytes.replace('paused', 'plan'), bytes.replace('"version":1', '"version":2')]) {
    await writeFile(index, damaged);
    await expect(store.list()).rejects.toThrow('index is damaged');
    await expect(store.update(id, draft, saved.revision)).rejects.toThrow('index is damaged');
    expect(await readFile(index, 'utf8')).toBe(damaged);
  }
  await unlink(index);
  // A missing index and a single complete first save have the same on-disk shape.
  await expect(store.update(id, draft, null)).rejects.toThrow('journal changed');
  expect(await readFile(record(saved.revision), 'utf8')).toContain('private');
  expect(await readFile(index, 'utf8')).toBe(bytes);
  expect(await store.read(id)).toEqual(saved);
});

test('portable copies require current review, omit identifiers, protect notes and preview without committing', async () => {
  const { id, root, store, dataDir } = await fixture();
  const saved = await store.update(id, draft, null);
  const copy = join(root, 'journal.json');
  const complete = join(root, 'complete.json');
  await store.export(id, saved.revision!, false, copy);
  const content = await readFile(copy, 'utf8');
  for (const secret of [id, subjectId, dataDir, saved.revision!, 'private']) expect(content).not.toContain(secret);
  expect(await store.preview(copy)).toEqual({ title: 'First light', draft: { ...draft, notes: null } });
  await expect(store.export(id, saved.revision!, true, copy)).rejects.toThrow('Existing files');
  expect(await readFile(copy, 'utf8')).toBe(content);
  await store.export(id, saved.revision!, true, complete);
  expect(await store.preview(complete)).toEqual({ title: 'First light', draft });
  expect(await store.read(id)).toEqual(saved);
  await expect(store.export(id, saved.revision!, false, join(dataDir, 'copy.json'))).rejects.toThrow('outside');
  await store.update(id, { ...draft, status: 'reading' }, saved.revision);
  await expect(store.export(id, saved.revision!, true, join(root, 'stale.json'))).rejects.toThrow('journal changed');
  for (const invalid of [
    '{}',
    'bad',
    'x'.repeat(262145),
    content.replace('"version": 1', '"version": 2'),
    content.replace('"rating": 9', '"rating": 30'),
    content.replace('"notes": null', '"path": "other"'),
  ]) {
    await writeFile(copy, invalid);
    await expect(store.preview(copy)).rejects.toThrow('valid reading journal');
  }
});

test('Game Footprints aggregates completed local sessions by linked Subject only on explicit request and opt-in', async () => {
  const { id, dataDir, store, launcher } = await fixture();
  const footprints = createGameFootprints(dataDir);
  expect((await store.read(id, true)).recordedSeconds).toBeUndefined();
  expect((await footprints.status()).enabled).toBe(false);
  await launcher.setFootprintRecording(true);
  for (const [subject, elapsedMs] of [
    [subjectId, 60001],
    [subjectId, 41999],
    [randomUUID(), 45000],
    ...Array.from({ length: 8 }, () => [subjectId, 3000] as const),
  ] as const) {
    const complete = await footprints.prepareGameSession(subject);
    await complete!({ sessionId: randomUUID(), startedAt: Date.now(), elapsedMs });
  }
  expect((await store.read(id)).recordedSeconds).toBe('available');
  expect((await store.read(id, true)).recordedSeconds).toBe(125);
  expect(await store.list()).toEqual([]);
  await writeFile(join(dataDir, 'footprints', randomUUID() + '.json'), '{');
  expect((await store.read(id, true)).recordedSeconds).toBe('unavailable');
  await launcher.setFootprintRecording(false);
  expect((await store.read(id, true)).recordedSeconds).toBeUndefined();
  expect((await footprints.status()).enabled).toBe(false);
  await launcher.setFootprintRecording(true);
  await launcher.updateVisualNovelSettings(id, { subjectId: null });
  expect((await store.read(id, true)).recordedSeconds).toBeUndefined();
});

// Reproduce a stopped process after the immutable record reached disk, before index replacement.
async function interrupt(f: Awaited<ReturnType<typeof fixture>>, value: VisualNovelJournalDraft, updatedAt: string) {
  const { id, record } = f;
  const revision = revisionOf({
    instanceId: id,
    updatedAt,
    status: value.status,
    rating: value.rating,
    notes: value.notes,
    routes: value.routes,
  });
  await writeFile(record(revision), JSON.stringify({ instanceId: id, updatedAt, draft: value }), { flag: 'wx' });
  return { instanceId: id, updatedAt, ...value, revision };
}

test('an interrupted first journal save recovers before stale edits, reads and private export', async () => {
  const f = await fixture();
  const saved = await interrupt(f, draft, new Date().toISOString());
  const reopened = f.start().visualNovelJournal;
  await expect(reopened.update(f.id, { ...draft, notes: '' }, null)).rejects.toThrow('journal changed');
  expect(await reopened.read(f.id)).toEqual(saved);
  expect(await reopened.list()).toEqual([
    { instanceId: f.id, updatedAt: saved.updatedAt, status: 'paused', rating: 9, totalRoutes: 2, completedRoutes: 1 },
  ]);
  const copy = join(f.root, 'recovered.json');
  await reopened.export(f.id, saved.revision, true, copy);
  expect((await reopened.preview(copy)).draft).toEqual(draft);
  expect(await readFile(f.index, 'utf8')).not.toContain('private');
  const next = await reopened.update(f.id, { ...draft, status: 'completed' }, saved.revision);
  expect(await f.start().visualNovelJournal.read(f.id)).toEqual(next);
});

test('an interrupted later save wins over an older committed row and stale export cannot leak it', async () => {
  const f = await fixture();
  const { id, store } = f;
  const initial = await store.update(id, draft, null);
  const other = await f.add();
  const separate = await store.update(other.id, draft, null);
  const latest = await interrupt(
    f,
    { ...draft, notes: 'Recovered only', routes: [], status: 'completed' },
    new Date(Date.parse(initial.updatedAt) + 1).toISOString(),
  );
  const reopened = f.start().visualNovelJournal;
  const file = join(f.root, 'obsolete.json');
  await expect(reopened.export(id, initial.revision, true, file)).rejects.toThrow('journal changed');
  expect(await Bun.file(file).exists()).toBe(false);
  await expect(reopened.update(id, draft, initial.revision)).rejects.toThrow('journal changed');
  expect(await reopened.read(id)).toEqual(latest);
  expect(await reopened.read(other.id)).toEqual(separate);
  expect(await reopened.list()).toContainEqual({
    instanceId: id,
    status: 'completed',
    rating: 9,
    completedRoutes: 0,
    totalRoutes: 0,
    updatedAt: latest.updatedAt,
  });
  const [a, b] = await Promise.allSettled([
    reopened.update(id, draft, latest.revision),
    reopened.update(id, draft, latest.revision),
  ]);
  expect([a, b].filter((x) => x.status === 'fulfilled')).toHaveLength(1);
  expect((await reopened.read(id)).notes).toBe(draft.notes);
});

async function prepareIndex(file: string, target: Awaited<ReturnType<typeof interrupt>>) {
  const { instanceId, updatedAt, status, rating, routes, revision } = target;
  const journals = (await Bun.file(file).exists()) ? JSON.parse(await readFile(file, 'utf8')).journals : [];
  const writing = [
    {
      instanceId,
      status,
      rating,
      updatedAt,
      completedRoutes: routes.filter((r) => r.completed).length,
      totalRoutes: routes.length,
      revision,
    },
  ];
  await writeFile(file, JSON.stringify({ version: 1, journals, writing, checksum: revisionOf(journals, writing) }));
}

test('Library resolves pending first and later writes without exposing notes or losing other installations', async () => {
  const f = await fixture();
  const { id, record, index, start } = f;
  const initial = await interrupt(f, draft, new Date().toISOString());
  await prepareIndex(index, initial);
  const other = await f.add();
  await f.store.update(other.id, { ...draft, notes: 'Separate' }, null);
  const reopened = start().visualNovelJournal;
  expect(await reopened.list()).toContainEqual({
    instanceId: id,
    status: 'paused',
    rating: 9,
    completedRoutes: 1,
    totalRoutes: 2,
    updatedAt: initial.updatedAt,
  });
  expect(await reopened.read(id)).toEqual(initial);
  const later = await interrupt(
    f,
    { ...draft, notes: 'Keep this', status: 'reading', rating: null, routes: [] },
    new Date(Date.parse(initial.updatedAt) + 1).toISOString(),
  );
  await prepareIndex(index, later);
  expect(await readFile(index, 'utf8')).not.toContain('Keep this');
  const restarted = start().visualNovelJournal;
  const [summaries, read] = await Promise.all([restarted.list(), restarted.read(id)]);
  expect(summaries).toHaveLength(2);
  expect(summaries).toContainEqual({
    instanceId: id,
    status: 'reading',
    rating: null,
    completedRoutes: 0,
    totalRoutes: 0,
    updatedAt: later.updatedAt,
  });
  expect(read).toEqual(later);
  expect((await restarted.read(other.id)).notes).toBe('Separate');
  const compact = await readFile(index, 'utf8');
  for (const field of ['writing', 'Keep this', 'Shared story', 'Separate']) expect(compact).not.toContain(field);
  expect(await readFile(record(initial.revision), 'utf8')).toContain('private');
  await expect(restarted.update(id, draft, initial.revision)).rejects.toThrow('journal changed');
  const confirmed = await restarted.update(id, { ...draft, notes: '' }, later.revision);
  expect((await readdir(f.folder)).filter((name) => name.startsWith('journal-'))).toEqual([
    'journal-' + confirmed.revision + '.json',
  ]);
});

test('an interrupted save before record publication keeps the last confirmed edition or an empty journal', async () => {
  const f = await fixture();
  const { id, index, record, start } = f;
  for (const existing of [false, true]) {
    const committed = existing ? await f.store.update(id, draft, null) : await f.store.read(id);
    const next = await interrupt(f, { ...draft, status: 'completed' }, new Date(Date.now() + 1000).toISOString());
    await prepareIndex(index, next);
    await unlink(record(next.revision));
    const reopened = start().visualNovelJournal;
    expect(await reopened.list()).toHaveLength(existing ? 1 : 0);
    expect(await reopened.read(id)).toEqual(committed);
    expect(await readFile(index, 'utf8')).not.toContain('writing');
  }
});

test('invalid, linked and ambiguous interrupted records never publish or replace private data', async () => {
  const f = await fixture();
  const { store, id, record, index, root } = f;
  const saved = await store.update(id, draft, null);
  const updated = new Date(Date.parse(saved.updatedAt) + 1).toISOString();
  const next = await interrupt(f, { ...draft, notes: 'unpublished' }, updated);
  const file = record(next.revision);
  const bytes = await readFile(file, 'utf8');
  await prepareIndex(index, next);
  const marked = await readFile(index, 'utf8');
  const check = async () => {
    await expect(store.list()).rejects.toThrow('damaged');
    await expect(store.update(id, draft, saved.revision)).rejects.toThrow('damaged');
    expect(await readFile(index, 'utf8')).toBe(marked);
    expect(await readFile(record(saved.revision), 'utf8')).toContain('private');
  };
  for (const bad of [
    '{',
    bytes.replace('unpublished', 'incorrect'),
    bytes.replace(id, 'foreign-id'),
    'a'.repeat(262145),
  ]) {
    await writeFile(file, bad);
    await check();
    expect(await readFile(file, 'utf8')).toBe(bad);
  }
  await unlink(file);
  const outside = join(root, 'another-copy.json');
  await writeFile(outside, bytes);
  await link(outside, file);
  await check();
  await unlink(file);
  await writeFile(file, bytes);
  const alternative = await interrupt(f, { ...draft, rating: 3 }, updated);
  await check();
  await unlink(file);
  await check();
  expect(await readFile(record(alternative.revision), 'utf8')).toContain('private');
  expect(await readFile(outside, 'utf8')).toBe(bytes);
});

test('pending records stay private in the archive and are reconciled on restoration', async () => {
  const f = await fixture();
  const saved = await interrupt(f, draft, new Date().toISOString());
  await prepareIndex(f.index, saved);
  const before = await readFile(f.index, 'utf8');
  await f.launcher.setLocalGameArchived(f.id, true);
  expect(await f.store.list()).toEqual([]);
  expect(await readFile(f.index, 'utf8')).toBe(before);
  await expect(f.store.read(f.id)).rejects.toThrow('does not exist');
  await f.launcher.setLocalGameArchived(f.id, false);
  const recovered = f.start().visualNovelJournal;
  expect(await recovered.list()).toHaveLength(1);
  expect(await recovered.read(f.id)).toEqual(saved);
});

test('an unfinished index cannot replay a retired revision over a newer committed record', async () => {
  const f = await fixture();
  const first = await f.store.update(f.id, draft, null);
  const bytes = await readFile(f.record(first.revision), 'utf8');
  const next = await f.store.update(f.id, { ...draft, notes: 'Latest private note' }, first.revision);
  await writeFile(f.record(first.revision), bytes);
  expect(await f.store.read(f.id)).toEqual(next);
  await prepareIndex(f.index, first);
  const before = await readFile(f.index, 'utf8');
  await expect(f.store.list()).rejects.toThrow('index is damaged');
  await expect(f.store.update(f.id, draft, first.revision)).rejects.toThrow('index is damaged');
  expect(await readFile(f.index, 'utf8')).toEqual(before);
  expect(await readFile(f.record(next.revision), 'utf8')).toContain('Latest private note');
});
