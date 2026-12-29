import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  newLibraryId,
  type LibraryDraft,
  type LibraryReader,
  type LibraryTarget,
  type LibraryWrite,
} from '@rezics/library-contract';
import { createLocalLibrary } from '../src/local';

async function withProfile(run: (library: LibraryReader, reopen: () => LibraryReader) => Promise<void>) {
  const temporary = join(import.meta.dir, '../.temp');
  await mkdir(temporary, { recursive: true });
  const profile = await mkdtemp(join(temporary, 'library-'));
  let library = createLocalLibrary(profile);
  try {
    await run(library, () => {
      library.close();
      library = createLocalLibrary(profile);
      return library;
    });
  } finally {
    library.close();
    await rm(profile, { recursive: true, force: true });
  }
}

function change(id: string, draft: LibraryDraft | null, expectedRevision = 0): LibraryWrite {
  return { scope: 'local', id, draft, expectedRevision, commandId: newLibraryId() };
}

function project(name: string): LibraryDraft {
  return { name, kind: 'project', targets: [{ id: newLibraryId(), name: 'Files', kind: 'folder' }] };
}

test('resume after an empty filtered page and discard the cursor only after an edit', () =>
  withProfile(async (library, reopen) => {
    const ids = Array.from({ length: 3 }, () => newLibraryId()).sort();
    const match = { ...project('Next'), tags: ['Web app'] };
    const last = change(ids[2]!, match);
    await library.save(last);
    await library.save(change(ids[0]!, project('Core')));
    await library.save(change(ids[1]!, project('Kernel')));

    const query = { scope: 'local', kind: 'project', query: 'web', limit: 2 } as const;
    const first = await library.find(query);
    expect(first.items).toEqual([]);
    expect(first.next).toBeString();
    const next = { ...query, cursor: first.next! };
    await expect(library.find({ ...next, query: 'kernel' })).rejects.toThrow();

    const restarted = reopen();
    await restarted.save(last);
    await expect(restarted.save(change(last.id, match))).rejects.toThrow();
    expect(await restarted.find(next)).toEqual({ items: [{ ...match, id: last.id, revision: 1 }], next: null });
    await restarted.save(change(ids[0]!, null, 1));
    await expect(restarted.find(next)).rejects.toThrow();
    const all = await restarted.find({ scope: 'local' });
    expect(all.items.map((item) => item.id)).toEqual(ids.slice(1));
  }));

test('recover the original receipt after retirement without reviving the ID or crossing scopes', () =>
  withProfile(async (library, reopen) => {
    const id = newLibraryId();
    const draft = project('Library');
    const create = change(id, draft);
    await library.save(create);
    await expect(library.get('personal', id)).rejects.toThrow();
    await expect(library.find({ scope: `organization:${newLibraryId()}` })).rejects.toThrow();
    await expect(library.save({ ...change(id, null, 1), scope: 'personal' })).rejects.toThrow();

    const rename = change(id, { ...draft, name: 'Desktop' }, 1);
    await library.save(rename);
    await expect(library.save(change(id, null, 1))).rejects.toThrow();
    expect((await library.get('local', id))?.name).toBe('Desktop');
    const remove = change(id, null, 2);
    await library.save(remove);

    const restarted = reopen();
    const { targets, name, kind } = draft;
    expect(await restarted.save({ ...create, draft: { targets, kind, name } })).toEqual({ id, revision: 1 });
    expect(await restarted.save(remove)).toEqual({ id, revision: 3 });
    await expect(restarted.save(change(id, draft))).rejects.toThrow();
    expect(await restarted.get('local', id)).toBeNull();

    const otherId = newLibraryId();
    await expect(restarted.save({ ...create, id: otherId })).rejects.toThrow();
    expect(await restarted.get('local', otherId)).toBeNull();
  }));

test('reserve target identities and repository dependencies in the same edit', () =>
  withProfile(async (library, reopen) => {
    const id = newLibraryId();
    const repositoryId = newLibraryId();
    const root: LibraryDraft = {
      name: 'Next',
      kind: 'repository',
      targets: [{ id: newLibraryId(), name: 'Checkout', kind: 'repository' }],
    };
    const web: LibraryTarget = {
      id: newLibraryId(),
      name: 'Web',
      kind: 'folder',
      repositoryId,
      relativePath: 'apps/web',
    };
    const files = project('Components');
    const other = { ...web, id: newLibraryId(), name: 'Editor', relativePath: 'apps/editor' };
    const draft = { ...files, targets: [...files.targets, web, other] };
    const create = change(id, draft);

    // A failed second target must not consume the first ID or the command.
    await expect(library.save(create)).rejects.toThrow();
    const otherId = newLibraryId();
    await library.save(change(otherId, project('Other')));
    const wrong = { ...draft, targets: [{ ...web, repositoryId: otherId }] };
    await expect(library.save(change(id, wrong))).rejects.toThrow();
    await library.save(change(repositoryId, root));
    await library.save(create);
    const usedBy = { scope: 'local', repositoryId, limit: 1 } as const;
    expect(await library.find(usedBy)).toEqual({ items: [{ ...draft, id, revision: 1 }], next: null });
    const removeRoot = change(repositoryId, null, 1);
    await expect(library.save(removeRoot)).rejects.toThrow();

    const edit = (target: LibraryTarget) => change(id, { ...draft, targets: [...files.targets, target] }, 1);
    await expect(library.save(change(id, { ...draft, kind: 'game' }, 1))).rejects.toThrow();
    await expect(library.save(edit({ ...web, kind: 'file' }))).rejects.toThrow();
    await expect(library.save(edit({ id: web.id, name: web.name, kind: 'folder' }))).rejects.toThrow();
    const moved = { ...web, name: 'Website', relativePath: 'apps/site' };
    await library.save(edit(moved));
    expect((await library.get('local', id))?.targets).toEqual([...files.targets, moved]);

    await library.save(change(id, files, 2));
    const restarted = reopen();
    expect(await restarted.find(usedBy)).toEqual({ items: [], next: null });
    await expect(restarted.save(change(id, draft, 3))).rejects.toThrow();
    expect((await restarted.get('local', id))?.targets).toEqual(files.targets);
    await restarted.save(removeRoot);
    expect(await restarted.get('local', repositoryId)).toBeNull();
  }));
