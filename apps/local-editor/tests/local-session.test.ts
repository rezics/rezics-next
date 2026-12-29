import { expect, test } from 'bun:test';
import { LocalSession, type LocalFilePort, type OpenedManuscript, type SaveManuscript } from '../src/local-session.ts';

test('conflict and canceled Save As retain dirty bytes and original visit until a copy is saved', async () => {
  const original = '\uFEFF# 章\r\n[[opaque]]\n';
  const externalSource = '# Colleague\r\n';
  const mine = original + 'قصة  \r';
  const disk = new Map<string, string>([['original', original]]);
  let openHandle = 'original';
  let cancel = true;

  const files: LocalFilePort = {
    open: async () => ({ handle: openHandle, name: openHandle + '.md', source: disk.get(openHandle)! }),
    writeProof: async (name, source) => {
      if (cancel) return null;
      disk.set(name, source);
      return name;
    },
    release: async () => undefined,
    save: async (handle) => ({
      status: 'conflict',
      externalSource: disk.get(handle)!,
      recoveryName: 'rezics-recovery-test/previous.markdown',
    }),
    saveAs: async (_, source) => {
      if (cancel) return null;
      disk.set('copy', source);
      return { handle: 'copy', name: 'copy.md' };
    },
  };
  const session = new LocalSession(files);
  await session.open();
  const visit = session.visit;
  session.edit(mine);
  session.show('preview');
  session.show('source');
  disk.set('original', externalSource);
  await session.save();
  expect(session.conflict?.externalSource).toBe(externalSource);
  expect(session.conflict?.recoveryName).toBe('rezics-recovery-test/previous.markdown');
  const initial = session.comparison()!;
  session.edit(mine + 'After Save');
  expect(session.isCurrent(initial)).toBe(false);
  expect(session.comparison()?.edits).toBe(mine + 'After Save');
  session.edit(mine);
  expect(await session.saveBeforeLeaving()).toBe(false);
  expect(session.isCurrent(initial)).toBe(true);
  expect(session.source).toBe(mine);
  expect(session.dirty).toBe(true);
  expect(session.visit).toBe(visit);
  expect(session.conflict?.recoveryName).toBe('rezics-recovery-test/previous.markdown');
  expect(disk.get('original')).toBe(externalSource);

  const proof = { source: mine, parts: [mine.slice(0, mine.indexOf('[['))] };
  expect(await session.saveProof(proof)).toBeNull();
  cancel = false;
  expect(await session.saveProof(proof)).toBe('original-proof.md');
  expect(disk.get('original-proof.md')).toBe('\uFEFF# 章\r\n');
  expect(session.isCurrent(initial)).toBe(true);
  expect(session.dirty).toBe(true);
  expect(session.name).toBe('original.md');

  session.keepBuffer();
  expect(session.conflict).toBeNull();
  expect(session.isCurrent(initial)).toBe(false);
  expect(session.source).toBe(mine);
  await session.saveAs();
  expect(session.name).toBe('copy.md');
  expect(session.dirty).toBe(false);
  expect(session.visit).toBe(visit);

  openHandle = 'copy';
  const restarted = new LocalSession(files);
  await restarted.open();
  expect(restarted.source).toBe(mine);
  expect(disk.get('original')).toBe(externalSource);
});

test('an open chooser fences edits and only a successful open replaces the current visit', async () => {
  let next = Promise.resolve<OpenedManuscript | null>({ name: 'one.md', handle: 'one', source: 'Initial' });
  const session = new LocalSession({
    open: () => next,
    writeProof: async () => null,
    release: async () => undefined,
    save: async () => {
      throw new Error('unexpected save');
    },
    saveAs: async () => {
      throw new Error('unexpected Save As');
    },
  });
  await session.open();
  const visit = session.visit;
  session.edit('Unsaved');
  await session.open();
  expect(session.visit).toBe(visit);

  const chooser = Promise.withResolvers<OpenedManuscript | null>();
  next = chooser.promise;
  const pending = session.open(true);
  expect(session.pending).toBe('open');
  await session.newManuscript(true);
  session.edit('An edit while the picker is open');
  chooser.resolve(null);
  await pending;
  expect(session.source).toBe('Unsaved');
  expect(session.dirty).toBe(true);
  expect(session.visit).toBe(visit);

  next = Promise.resolve({ name: 'two.md', handle: 'two', source: 'Second' });
  await session.open(true);
  expect(session.name).toBe('two.md');
  expect(session.source).toBe('Second');
  expect(session.dirty).toBe(false);
  expect(session.visit).toBe(visit + 1);
});

test('a save result acknowledges only the bytes submitted to the host', async () => {
  const written = Promise.withResolvers<SaveManuscript>();
  const file = { handle: 'one', name: 'one.md' };
  const session = new LocalSession({
    open: async () => ({ ...file, source: 'Original' }),
    writeProof: async () => null,
    release: async () => undefined,
    save: (_, source) => {
      expect(source).toBe('Submitted');
      return written.promise;
    },
    saveAs: async () => null,
  });
  await session.open();
  let reads = 0;
  session.edit({
    length: 9,
    read: () => {
      reads++;
      return 'Submitted';
    },
  });
  expect(session.dirty).toBe(true);
  expect(reads).toBe(0);
  const pending = session.saveBeforeLeaving();
  expect(reads).toBe(1);
  await session.newManuscript(true);
  expect(session.pending).toBe('save');
  session.edit({ length: 16, read: () => 'Typed after Save' });
  written.resolve({ status: 'saved', file });
  expect(await pending).toBe(false);
  expect(session.source).toBe('Typed after Save');
  expect(session.dirty).toBe(true);
  session.edit({ length: 9, read: () => 'submitted' });
  expect(session.dirty).toBe(true);
  session.edit({ length: 9, read: () => 'Submitted' });
  expect(session.dirty).toBe(false);
});

test('New releases the selected file only after discard and starts a separate untitled visit', async () => {
  const file = { handle: 'original', name: '第一章.md' };
  const released: string[] = [];
  const release = Promise.withResolvers<void>();
  const copies: [string, string][] = [];
  const session = new LocalSession({
    open: async () => ({ ...file, source: 'Original' }),
    writeProof: async () => null,
    release: async (handle) => {
      released.push(handle);
      if (released.length === 1) throw new Error('release failed');
      await release.promise;
    },
    save: async () => ({ status: 'conflict', externalSource: 'Rival', recoveryName: 'recovery/previous.markdown' }),
    saveAs: async (name, source) => {
      copies.push([name, source]);
      return { handle: 'new', name: '第二章.md' };
    },
  });
  await session.open();
  const visit = session.visit;
  session.edit('Mine');
  session.show('preview');
  await session.save();
  await session.newManuscript();
  expect(released).toEqual([]);
  await session.newManuscript(true);
  expect(session.failure?.operation).toBe('new');
  expect(session.conflict?.recoveryName).toBe('recovery/previous.markdown');
  expect(session.name).toBe(file.name);
  expect(session.source).toBe('Mine');
  expect(session.mode).toBe('preview');
  expect(session.visit).toBe(visit);

  const pending = session.newManuscript(true);
  const repeated = session.newManuscript(true);
  session.edit('Late edit');
  expect(session.source).toBe('Mine');
  release.resolve();
  await Promise.all([pending, repeated]);
  expect(released).toEqual([file.handle, file.handle]);
  expect(session.visit).toBe(visit + 1);
  expect(session.source).toBe('');
  expect(session.mode).toBe('source');
  expect(session.dirty).toBe(false);
  expect(session.hasFile).toBe(false);
  expect(session.conflict).toBeNull();
  expect(session.failure).toBeNull();
  session.edit('Second');
  expect(await session.saveBeforeLeaving()).toBe(true);
  expect(copies).toEqual([['Untitled.md', 'Second']]);
  expect(session.name).toBe('第二章.md');
});
