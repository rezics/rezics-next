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
  await session.saveAs();
  expect(session.source).toBe(mine);
  expect(session.dirty).toBe(true);
  expect(session.visit).toBe(visit);
  expect(session.conflict?.recoveryName).toBe('rezics-recovery-test/previous.markdown');
  expect(disk.get('original')).toBe(externalSource);

  session.keepBuffer();
  expect(session.conflict).toBeNull();
  expect(session.source).toBe(mine);
  cancel = false;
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
    save: (_, source) => {
      expect(source).toBe('Submitted');
      return written.promise;
    },
    saveAs: async () => null,
  });
  await session.open();
  session.edit('Submitted');
  const pending = session.save();
  session.edit('Typed after Save');
  written.resolve({ status: 'saved', file });
  await pending;
  expect(session.source).toBe('Typed after Save');
  expect(session.dirty).toBe(true);
  session.edit('Submitted');
  expect(session.dirty).toBe(false);
});
