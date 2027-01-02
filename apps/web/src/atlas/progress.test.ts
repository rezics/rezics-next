import { expect, test } from 'bun:test';
import { atlasTarget, explorationPost, type Exploration } from '@rezics/document/atlas';
import {
  activeRun,
  emptyRun,
  explorationExport,
  markTarget,
  postExplorationId,
  reconcile,
  removeRun,
  saveRun,
  selectRun,
  type Journal,
} from './progress-model';
import { emptyJournal, ProgressStore, storageKey, type Cloud } from './progress-store';

const atlasId = '11111111-1111-4111-8111-111111111111';
const second = '22222222-2222-4222-8222-222222222222';
const marker = atlasTarget('station', 'stairs');
const checked = markTarget(emptyRun(atlasId), marker, 'toggle');
const privateRun = markTarget(checked, marker, { note: 'Try the last train' });
const snapshot: Exploration = { runs: [privateRun] };

test('export includes only the chosen copy, without the comparison copy or sync choices', () => {
  const selected = { runs: [checked], base: snapshot, selected: [[atlasId, 'default']], auto: true };
  const file = explorationExport(selected);
  expect(JSON.parse(file)).toEqual({ format: 'rezics.exploration', version: 1, runs: [checked] });
  expect(file).not.toContain('Try the last train');
  expect(explorationExport(snapshot)).toContain('Try the last train');
});

function disk() {
  const entries = new Map<string, string>();
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
    removeItem: (key: string) => {
      entries.delete(key);
    },
  };
}

function service(initial: Exploration = { runs: [] }) {
  let generation = 0;
  let revision = 0;
  let value = initial;
  const commands: (Exploration | null)[] = [];
  const version = () => String(generation) + '.' + String(revision);
  const api: Cloud = {
    generation: (token) => Number(token.split('.')[0]),
    read: async () => ({ version: version(), writable: true, exploration: value }),
    async write(expected, body) {
      if (expected !== version()) return 'conflict';
      commands.push(body);
      if (body) revision++;
      else {
        generation++;
        revision = 0;
      }
      value = body ?? { runs: [] };
      return 'saved';
    },
  };
  return { api, commands, value: () => value };
}

function edit(store: ProgressStore, update: (book: Journal) => Journal) {
  const { book } = store.snapshot();
  return store.edit(book, update(book));
}

async function enable(store: ProgressStore) {
  const review = (await store.review())!;
  const plan = reconcile(review.book, review, new Map())!;
  expect(plan.conflicts).toHaveLength(0);
  await store.apply(review, plan.merged, true);
  expect(store.snapshot().book.auto).toBe(true);
}

test('a Post occurrence, each Atlas and each playthrough have independent marks and private labels', () => {
  const source = { postId: atlasId, revisionId: second, occurrenceId: 'station & stairs' };
  const post = postExplorationId(source);
  expect(explorationPost(post)).toEqual(source);
  expect(postExplorationId({ ...source, occurrenceId: 'other' })).not.toBe(post);
  expect(postExplorationId({ ...source, revisionId: atlasId })).not.toBe(post);
  const labels = { label: 'Replay', mod: 'Snow', profile: 'Mira', gameVersion: '1.2', save: 'Slot 2' };
  const replay = { ...emptyRun(atlasId, second), ...labels };
  let book = saveRun(emptyJournal(), privateRun);
  book = saveRun(book, markTarget(emptyRun(post), 'stairs', 'toggle'));
  book = selectRun(saveRun(book, replay), replay);
  expect(activeRun(book, atlasId)).toEqual(replay);
  expect(activeRun(book, second).targets).toEqual([]);
  expect(activeRun(book, post).targets).toEqual([{ target: 'stairs', visited: true, note: '' }]);
  const renamed = { ...replay, label: 'Hard mode' };
  book = saveRun(book, renamed);
  expect(activeRun(book, atlasId)).toEqual(renamed);
  expect(activeRun(removeRun(book, replay), atlasId)).toEqual(privateRun);
});

test('unchecking keeps a note, deleting the note keeps the check and shared objectives count once', () => {
  const objective = atlasTarget('north', 'road', { marker: 'road', target: 'castle' });
  expect(atlasTarget('south', 'path', { marker: 'path', target: 'castle' })).toBe(objective);
  const noteOnly = markTarget(privateRun, marker, 'toggle');
  expect(noteOnly.targets[0]).toMatchObject({ visited: false, note: 'Try the last train' });
  expect(markTarget(noteOnly, marker, { note: '' }).targets).toEqual([]);
  expect(markTarget(privateRun, marker, { note: '' })).toEqual(checked);
  const found = markTarget(checked, objective, 'toggle');
  expect(markTarget(found, objective, 'toggle')).toEqual(checked);
});

test('the working copy and consent never follow an account switch, guest or unavailable storage', async () => {
  const device = disk();
  const cloud = service();
  const owner = new ProgressStore('reader', device);
  const stop = owner.connect(cloud.api);
  edit(owner, (book) => saveRun(book, privateRun));
  await owner.sync();
  expect(cloud.commands).toEqual([]);
  await enable(owner);
  stop();
  expect(new ProgressStore('reader', device).snapshot().book.auto).toBe(true);
  expect(new ProgressStore('other', device).snapshot().book).toEqual(emptyJournal());
  device.setItem(storageKey('other'), device.getItem(storageKey('reader'))!);
  expect(new ProgressStore('other', device).snapshot().book).toEqual(emptyJournal());
  const guest = new ProgressStore(null, device);
  const leave = guest.connect(cloud.api);
  expect(await guest.review()).toBeNull();
  expect(guest.snapshot().book).toEqual(emptyJournal());
  leave();
  const denied = new ProgressStore('reader', {
    ...device,
    getItem() {
      throw new Error('blocked');
    },
  });
  edit(denied, (book) => saveRun(book, checked));
  expect(denied.snapshot()).toMatchObject({ storage: 'memory', book: { auto: false, local: { runs: [checked] } } });
});

test('two devices combine separate labels, an uncheck and a new note on the same target', async () => {
  const cloud = service({ runs: [checked] });
  const a = new ProgressStore('reader', disk());
  const b = new ProgressStore('reader', disk());
  const leaveA = a.connect(cloud.api);
  const leaveB = b.connect(cloud.api);
  await enable(a);
  await enable(b);
  edit(a, (book) => saveRun(book, { ...privateRun, mod: 'Winter' }));
  edit(b, (book) => saveRun(book, { ...markTarget(checked, marker, 'toggle'), save: 'B' }));
  await a.sync();
  await b.sync();
  await a.sync();
  expect(cloud.value().runs[0]).toMatchObject({
    mod: 'Winter',
    save: 'B',
    targets: [{ target: marker, visited: false, note: 'Try the last train' }],
  });
  expect(a.snapshot().book.local).toEqual(b.snapshot().book.local);
  expect(cloud.commands).toHaveLength(2);
  leaveA();
  leaveB();
});

test('conflicting notes pause sync, preserve both copies and keep independent edits when resolved', async () => {
  const cloud = service(snapshot);
  const store = new ProgressStore('account', disk());
  const leave = store.connect(cloud.api);
  await enable(store);
  const local = { ...markTarget(privateRun, marker, { note: 'Midnight' }), profile: 'Night' };
  const remote = { ...markTarget(privateRun, marker, { note: 'Noon' }), mod: 'Winter' };
  edit(store, (book) => saveRun(book, local));
  await cloud.api.write('0.0', { runs: [remote] });
  await store.sync();
  expect(store.snapshot()).toMatchObject({ phase: 'conflict', book: { auto: false, local: { runs: [local] } } });
  expect(cloud.value()).toEqual({ runs: [remote] });
  const review = (await store.review())!;
  const plan = reconcile(review.book, review, new Map([[0, 'cloud' as const]]))!;
  expect(plan.conflicts).toMatchObject([{ field: 'note', target: marker, device: 'Midnight', cloud: 'Noon' }]);
  await store.apply(review, plan.merged, false);
  expect(cloud.value().runs[0]).toEqual({ ...remote, profile: 'Night' });
  leave();
});

test('deleting a run beats an unchanged sibling but requires review against edits to that run', () => {
  const sibling = { ...checked, atlasId: second };
  const original = { runs: [privateRun, sibling] };
  const local = { ...emptyJournal(), base: { generation: 0, exploration: original }, local: { runs: [sibling] } };
  expect(reconcile(local, local.base, new Map())?.merged.runs).toEqual([sibling]);
  const remote = { ...local.base, exploration: { runs: [{ ...privateRun, label: 'Night' }, sibling] } };
  const result = reconcile(local, remote, new Map([[0, 'device' as const]]))!;
  expect(result.conflicts).toMatchObject([{ field: 'run', device: null }]);
  expect(result.merged.runs).toEqual([sibling]);
});

test('a cleared generation never uploads an older device copy, even after another device starts over', async () => {
  const cloud = service(snapshot);
  const old = new ProgressStore('reader', disk());
  const here = new ProgressStore('reader', disk());
  const leave = old.connect(cloud.api);
  const exit = here.connect(cloud.api);
  await enable(old);
  await enable(here);
  const review = (await here.review())!;
  await here.apply(review, { runs: [] }, false, true);
  expect(here.snapshot().book).toMatchObject({ local: { runs: [] }, selected: [], auto: false });
  await cloud.api.write('1.0', { runs: [checked] });
  edit(old, (book) => saveRun(book, { ...privateRun, label: 'offline' }));
  await old.sync();
  expect(old.snapshot()).toMatchObject({ phase: 'reset', book: { auto: false } });
  expect(cloud.commands).toEqual([null, { runs: [checked] }]);
  const after = (await old.review())!;
  expect(reconcile(after.book, after, new Map())).toBeNull();
  await old.apply(after, after.exploration, false);
  expect(old.snapshot().book.local).toEqual({ runs: [checked] });
  leave();
  exit();
});

test('stale reviews, failed readback and late reads never silently update or retry an upload', async () => {
  const cloud = service();
  const store = new ProgressStore('reader', disk());
  const leave = store.connect(cloud.api);
  edit(store, (book) => saveRun(book, privateRun));
  const review = (await store.review())!;
  await cloud.api.write('0.0', { runs: [checked] });
  await store.apply(review, snapshot, true);
  expect(store.snapshot().phase).toBe('conflict');
  const again = (await store.review())!;
  const read = cloud.api.read;
  cloud.api.read = async () => null;
  await store.apply(again, snapshot, true);
  expect(store.snapshot()).toMatchObject({ phase: 'failed', book: { local: snapshot, auto: false } });
  await store.sync();
  expect(cloud.commands).toHaveLength(2);
  cloud.api.read = read;
  const pending = store.review();
  leave();
  expect(await pending).toBeNull();
});

test('a stale tab cannot re-create a deleted copy or consent while waiting for a storage event', () => {
  const diskA = disk();
  const a = new ProgressStore('reader', diskA);
  edit(a, (book) => saveRun(book, privateRun));
  const b = new ProgressStore('reader', diskA);
  a.clearDevice(a.snapshot().book);
  expect(edit(b, (book) => saveRun(book, checked))).toBe(false);
  expect(b.snapshot().book).toEqual(emptyJournal());
  expect(diskA.getItem(storageKey('reader'))).toBeNull();
});

test('the shared quota rejects an oversized note set while retaining the last valid local state', () => {
  const store = new ProgressStore('reader', disk());
  edit(store, (book) => saveRun(book, privateRun));
  const targets = Array.from({ length: 400 }, (_, index) => ({
    target: String(index),
    note: 'a'.repeat(500),
    visited: true,
  }));
  expect(edit(store, (book) => saveRun(book, { ...checked, targets }))).toBe(false);
  expect(store.snapshot()).toMatchObject({ phase: 'quota', book: { local: snapshot } });
});

test('a deletion after review invalidates a pending pull, and disabling sync prevents later automatic writes', async () => {
  const cloud = service(snapshot);
  const store = new ProgressStore('reader', disk());
  const leave = store.connect(cloud.api);
  const review = (await store.review())!;
  await cloud.api.write(review.version, null);
  const changed = await store.apply(review, review.exploration, true);
  if (!changed || !changed.current) throw new Error('The open review lost its fresh copy');
  expect(changed.current.book).toBe(store.snapshot().book);
  expect(changed.current.version).not.toBe(review.version);
  expect(store.snapshot()).toMatchObject({ phase: 'conflict', book: { auto: false, local: { runs: [] } } });
  await enable(store);
  store.pause();
  edit(store, (book) => saveRun(book, privateRun));
  await store.sync();
  expect(cloud.commands).toEqual([null]);
  leave();
});
