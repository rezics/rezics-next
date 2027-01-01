import { expect, test } from 'bun:test';
import { ReaderFailure, type GamebookSource, type SaveRequest } from './contract';
import { GamebookSession } from './session';
import { openStormLedger } from './storm-ledger-reader-fixture';
import { readingAnchors } from './reading-anchors';
import { withTrial } from './trial';

function tab() {
  const values = new Map<string, string>();
  let space = Infinity;
  const size = () => [...values.values()].reduce((total, value) => total + value.length, 0);
  return {
    leaveSpace: (available: number) => {
      space = size() + available;
    },
    getItem: (key: string) => values.get(key) ?? null,
    setItem(key: string, value: string) {
      if (size() - (values.get(key)?.length ?? 0) + value.length > space) throw new Error('Quota exceeded');
      values.set(key, value);
    },
    removeItem(key: string) {
      values.delete(key);
    },
  };
}

test('a late scroll and an erase replay cannot clear a restarted edition on this device', () => {
  const storage = tab();
  const old = readingAnchors(storage, 'edition', 2);
  const fresh = readingAnchors(storage, 'edition', 3);
  const anchor = { id: 'opening', index: 0, offset: 0.4 };
  old.remember('same visit', anchor);
  expect(old.find('same visit')).toMatchObject(anchor);
  expect(fresh.find('same visit')).toBeUndefined();
  fresh.remember('same visit', { ...anchor, offset: 0.8 });
  old.remember('same visit', anchor);
  old.erase();
  expect(fresh.find('same visit')?.offset).toBe(0.8);
  fresh.erase();
  expect(storage.getItem('edition')).toBeNull();
});

const pick = (session: GamebookSession, index: number) =>
  session.choose([session.snapshot().reading!.passage.options[index]!.id]);

test('sign-in can claim and transfer a guest route with no remaining tab storage', async () => {
  const { source, scope } = await openStormLedger('en');
  const storage = tab();
  const guest = new GamebookSession(scope, withTrial(source, scope, undefined, storage));
  await guest.open();
  expect(await pick(guest, 0)).toBe(true);
  storage.leaveSpace(0);
  const reader = new GamebookSession(scope, withTrial(source, scope, crypto.randomUUID(), storage));
  await reader.open();
  expect(reader.source.offer?.route.cursor).toBe(1);
  expect(withTrial(source, scope, 'other', storage).offer).toBeUndefined();
  expect(await reader.importTrial(reader.source.offer!.id)).toBe(true);
  expect((await source.read()).count).toBe(1);
  expect(withTrial(source, scope, 'other', storage).offer).toBeUndefined();
});

test('discard advances the visible trial and retired actions cannot save or drop its successor', async () => {
  for (const mode of ['contents', 'play'] as const) {
    const { source, scope } = await openStormLedger('en');
    const storage = tab();
    for (const option of [0, 1]) {
      const guest = new GamebookSession(scope, withTrial(source, scope, undefined, storage));
      await guest.open();
      expect(await pick(guest, option)).toBe(true);
      withTrial(source, scope, 'reader', storage);
    }
    const reader = new GamebookSession(scope, withTrial(source, scope, 'reader', storage), mode);
    await reader.open();
    const original = reader.snapshot();
    const first = reader.source.offer!;
    let next: string | undefined;
    reader.subscribe(() => { next = reader.source.offer?.id; });
    expect(reader.discardTrial(first.id)).toBe(true);
    expect(reader.snapshot()).not.toBe(original);
    const second = reader.source.offer!;
    expect(next).toBe(second.id);
    expect(second.id).not.toBe(first.id);
    expect(reader.discardTrial(first.id)).toBe(false);
    expect(await reader.importTrial(first.id)).toBe(false);
    expect((await source.read()).count).toBe(0);
    expect(await reader.importTrial(second.id)).toBe(true);
    expect(reader.source.offer).toBeUndefined();
    expect((await source.read()).visits).toEqual(second.route.visits);
  }
});

test('an opening bookmark can be the entire trial and cannot overwrite the account’s name', async () => {
  const { source, scope } = await openStormLedger('en');
  const storage = tab();
  for (const name of ['Signal flags', 'Another name']) {
    const guest = new GamebookSession(scope, withTrial(source, scope, undefined, storage));
    await guest.open({ language: 'zh-Hans', preferredLanguages: [] });
    expect(await guest.rename(0, name)).toBe(true);
    const reader = new GamebookSession(scope, withTrial(source, scope, 'reader', storage));
    await reader.open();
    const offer = reader.source.offer!;
    expect(offer.route.markers).toEqual([{ step: 0, name }]);
    expect(await reader.importTrial(offer.id)).toBe(true);
    expect(await source.read()).toMatchObject({
      count: 0,
      cursor: 0,
      visits: [],
      language: 'zh-Hans',
      markers: [{ step: 0, name: 'Signal flags' }],
    });
  }
});

test('the original transfer receipt survives a lost response, a tab reload and a second guest trial', async () => {
  const { source, scope } = await openStormLedger('en');
  const storage = tab();
  const commands: SaveRequest[] = [];
  const network: GamebookSource = {
    ...source,
    async save(request) {
      commands.push(request);
      const saved = await source.save(request);
      if (commands.length === 1) throw new ReaderFailure('uncertain');
      return saved;
    },
  };
  const mount = async (owner?: string) => {
    const reader = new GamebookSession(scope, withTrial(network, scope, owner, storage));
    await reader.open();
    return reader;
  };
  const first = await mount();
  expect(await pick(first, 0)).toBe(true);
  const signed = await mount('reader');
  expect(signed.snapshot().reading!.step).toBe(0);
  expect(await signed.importTrial(signed.source.offer!.id)).toBe(false);
  expect(signed.snapshot().problem).toBe('uncertain');
  signed.dispose();
  // A previous document cannot put the transferred guest history back after sign-in.
  expect(await pick(first, 0)).toBe(false);
  expect(first.snapshot().reading).toBeUndefined();
  expect(withTrial(source, scope, 'someone-else', storage).offer).toBeUndefined();

  const second = await mount();
  expect(await pick(second, 1)).toBe(true);
  const back = await mount('reader');
  expect(back.snapshot().reading!.step).toBe(1);
  expect(back.source.offer?.pending).toEqual(commands[0]!);
  expect(await back.importTrial(back.source.offer!.id)).toBe(true);
  expect(commands[1]).toEqual(commands[0]!);
  expect(back.snapshot().problem).toBeUndefined();
  expect(back.snapshot().reading!.timeline.page.count).toBe(1);
  expect(back.source.offer?.pending).toBeUndefined();
  expect(await back.importTrial(back.source.offer!.id)).toBe(true);
  expect(back.source.offer).toBeUndefined();
  const saved = (await source.read()).visits;
  expect(saved.map((visit) => visit.parent)).toEqual([0, 0]);
  expect(saved[0]!.selected).not.toEqual(saved[1]!.selected);
  expect((await mount('reader')).source.offer).toBeUndefined();
});

test('a stale writer must opt in to rewind and cannot carry private text through a denied save', async () => {
  const { source, scope } = await openStormLedger('en');
  const phone = new GamebookSession(scope, source);
  const desktop = new GamebookSession(scope, source);
  await Promise.all([phone.open(), desktop.open()]);
  expect(await pick(phone, 0)).toBe(true);
  expect(await pick(desktop, 1)).toBe(false);
  expect(desktop.snapshot().conflict?.server.cursor).toBe(1);
  expect((await source.read()).cursor).toBe(1);
  expect(await desktop.restoreLocal()).toBe(true);
  expect(await pick(desktop, 1)).toBe(true);
  expect((await source.read()).visits.map((v) => v.parent)).toEqual([0, 0]);
  const denied = new GamebookSession(scope, {
    ...source,
    async save() {
      throw new ReaderFailure('denied');
    },
  });
  await denied.open();
  expect(await denied.revisit(1)).toBe(false);
  expect(denied.snapshot().reading).toBeUndefined();
  expect(denied.snapshot().problem).toBe('denied');
  expect((await source.read()).cursor).toBe(2);
});

test('repeated conflicts and a lost rewind response preserve the step visible on this device', async () => {
  const { source, scope } = await openStormLedger('en');
  const phone = new GamebookSession(scope, source);
  let lost = false;
  const desktop = new GamebookSession(scope, {
    ...source,
    async save(request) {
      const saved = await source.save(request);
      if (request.input.change.kind === 'revisit' && !lost) {
        lost = true;
        throw new ReaderFailure('uncertain');
      }
      return saved;
    },
  });
  await Promise.all([phone.open(), desktop.open()]);
  expect(await pick(phone, 0)).toBe(true);
  expect(await pick(desktop, 1)).toBe(false);
  expect(desktop.snapshot().conflict).toMatchObject({ local: 0, server: { cursor: 1 } });
  expect(await pick(phone, 0)).toBe(true);
  expect(await desktop.restoreLocal()).toBe(false);
  expect(desktop.snapshot().conflict).toMatchObject({ local: 0, server: { cursor: 2 } });
  expect(await desktop.restoreLocal()).toBe(false);
  expect(desktop.snapshot().problem).toBe('uncertain');
  expect(await desktop.retry()).toBe(true);
  expect(desktop.snapshot().reading?.step).toBe(0);
  expect(await source.read()).toMatchObject({ revision: 3, cursor: 0, count: 2 });
});

test('a late or withdrawn detour reply never undoes a saved return or replays its choice', async () => {
  const { source, scope } = await openStormLedger('en');
  let failure: 'unavailable' | 'denied' | undefined;
  const reader = new GamebookSession(scope, {
    ...source,
    async program(id, preference) {
      if (failure && id !== scope.gamebookEntryId) throw new ReaderFailure(failure);
      return source.program(id, preference);
    },
  });
  await reader.open();
  expect(await pick(reader, 0)).toBe(true);
  failure = 'unavailable';
  expect(await pick(reader, 0)).toBe(true);
  expect(reader.snapshot().reading).toMatchObject({ step: 2, replyUnavailable: true, selection: null });
  expect(reader.snapshot().reading!.chapter.occurrenceId).toBe(scope.gamebookEntryId);
  failure = undefined;
  await reader.open();
  expect(reader.snapshot().reading?.selection?.[0]?.reply).toBe('You mark the deep channel in blue pencil.');
  failure = 'denied';
  await reader.open();
  expect(reader.snapshot().reading?.selection).toBeNull();
  expect(reader.snapshot().reading?.replyUnavailable).toBeUndefined();
  expect(await source.read()).toMatchObject({ cursor: 2, revision: 2, count: 2 });
});

test('an undelivered choice cannot enter a chapter withdrawn while the device was offline', async () => {
  const { source, scope } = await openStormLedger('en');
  let failure: 'unavailable' | 'denied' | undefined;
  const writes: SaveRequest[] = [];
  const reader = new GamebookSession(scope, {
    ...source,
    chapter(id, preference) {
      if (failure && id !== scope.gamebookEntryId) throw new ReaderFailure(failure);
      return source.chapter(id, preference);
    },
    async save(request) {
      writes.push(request);
      if (writes.length === 1) throw new ReaderFailure('uncertain');
      return source.save(request);
    },
  });
  await reader.open();
  failure = 'unavailable';
  const selection = [reader.snapshot().reading!.passage.options[0]!.id];
  expect(await reader.choose(selection)).toBe(false);
  expect(reader.snapshot()).toMatchObject({ problem: 'unavailable', retrySelection: selection, reading: { step: 0 } });
  failure = 'denied';
  expect(await reader.choose(reader.snapshot().retrySelection!)).toBe(false);
  expect(reader.snapshot().retrySelection).toBeUndefined();
  expect(reader.snapshot()).toMatchObject({ problem: 'denied', reading: { step: 0 } });
  expect(writes).toHaveLength(0);
  failure = undefined;
  expect(await pick(reader, 0)).toBe(false);
  expect(reader.snapshot().problem).toBe('uncertain');
  failure = 'unavailable';
  expect(await reader.retry()).toBe(false);
  expect(reader.pendingKind).toBe('visit');
  failure = 'denied';
  expect(await reader.retry()).toBe(false);
  expect(writes).toHaveLength(1);
  expect(reader.pendingKind).toBeUndefined();
  await reader.open();
  expect(reader.snapshot().reading?.step).toBe(0);
  expect((await source.read()).count).toBe(0);
});
