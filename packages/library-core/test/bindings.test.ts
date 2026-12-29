import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { matchesLibraryQuery, newLibraryId } from '@rezics/library-contract';
import type {
  BindingEdit,
  BindingLocation,
  BindingPage,
  BindingService,
  LibraryReader,
  LibraryRef,
  LibraryResource,
  LibraryScope,
  LibraryTarget,
} from '@rezics/library-contract';
import { createBindings } from '../src/bindings/index.ts';

function folder(path: string) {
  return { kind: 'folder' as const, path };
}

function file(path: string) {
  return { kind: 'file' as const, path };
}

async function collect<T>(read: (cursor?: string) => Promise<BindingPage<T>>) {
  const items: T[] = [];
  let next: string | undefined;
  do {
    const page = await read(next);
    items.push(...page.items);
    next = page.next ?? undefined;
  } while (next);
  return items;
}

async function change(service: BindingService, ...edits: BindingEdit[]) {
  const plan = await service.plan(edits);
  return service.apply(plan.planId);
}

async function directory(path: string) {
  await mkdir(path, { recursive: true });
  return path;
}

async function fixture(root: string) {
  const files = await directory(join(root, 'files'));
  const resources = new Map<string, LibraryResource>();
  const searched: string[] = [];
  const worlds = new Map<string, string>();
  const access = { granted: true };
  const authorize = (scope: LibraryScope) => {
    if (scope !== 'local' && !access.granted) throw new Error('Access withdrawn.');
  };
  const reader: LibraryReader = {
    async get(scope, id) {
      authorize(scope);
      return resources.get(id) ?? null;
    },
    async find({ scope, cursor, limit = 24, repositoryId }) {
      authorize(scope);
      const start = Number(cursor ?? 0);
      if (repositoryId) searched.push(repositoryId);
      const results = [...resources.values()].filter(
        (item) => !repositoryId || matchesLibraryQuery(item, { scope, repositoryId }),
      );
      const items = results.slice(start, start + limit);
      return { items, next: start + items.length < results.length ? String(start + items.length) : null };
    },
    async save() {
      throw new Error('Bindings cannot edit a portable resource.');
    },
  };
  const open = (accountId: string | null) =>
    createBindings({
      dataDir: join(root, 'profile'),
      accountId,
      reader,
      async checkInstance(location) {
        if (location.kind !== 'world' || location.instanceId !== 'local-game') return false;
        return worlds.get(location.world) ?? false;
      },
    });
  let current = open(null);
  function add(kind: LibraryTarget['kind'], name: string, component?: { repositoryId: string; relativePath: string }) {
    const resourceId = randomUUID();
    const targetId = randomUUID();
    resources.set(resourceId, {
      id: resourceId,
      kind: kind === 'repository' ? 'repository' : 'project',
      name,
      revision: 1,
      targets: [{ id: targetId, kind, name, ...component }],
    });
    return { scope: 'local' as LibraryScope, resourceId, targetId };
  }
  return {
    files,
    searched,
    resources,
    worlds,
    access,
    add,
    get service() {
      return current;
    },
    reopen(accountId: string | null = null) {
      current.close();
      current = open(accountId);
      return current;
    },
  };
}

async function withLibrary(run: (library: Awaited<ReturnType<typeof fixture>>) => Promise<void>) {
  const base = await directory(resolve(import.meta.dir, '../.temp'));
  const root = await mkdtemp(join(base, 'bindings-'));
  const library = await fixture(root);
  try {
    await run(library);
  } finally {
    library.service.close();
    await rm(root, { recursive: true, force: true });
  }
}

test('a missing inherited component cannot hide a reviewed partial checkout or redirect an explicit selection', () =>
  withLibrary(async ({ service, files, add }) => {
    const repository = add('repository', 'Atlas');
    const part = add('folder', 'Mobile', { repositoryId: repository.resourceId, relativePath: 'apps/mobile' });
    const root = folder(await directory(join(files, 'atlas')));
    const direct = folder(await directory(join(files, 'portable')));
    const [inherited] = await change(
      service,
      { action: 'bind', ref: repository, location: root },
      { action: 'bind', ref: part, location: direct },
    );
    const shelf = await service.shelf({ scope: 'local' });
    expect(shelf.items.find(({ item }) => item.id === part.resourceId)?.preview).toEqual({ status: 'review' });
    expect(await service.resolve({ ref: part })).toMatchObject({ status: 'ready', location: direct });
    expect(await service.resolve({ ref: part, bindingId: inherited!.id! })).toEqual({ status: 'missing' });
    const projected = folder(await directory(join(root.path, 'apps/mobile')));
    expect(await service.match(part, projected)).toMatchObject({
      state: 'inherited',
      id: inherited!.id,
      ref: repository,
      location: projected,
    });
    expect(await service.resolve({ ref: part })).toEqual({ status: 'ambiguous' });
    await rename(root.path, root.path + '-moved');
    await directory(root.path);
    expect(await service.resolve({ ref: part })).toEqual({ status: 'ambiguous' });
  }));

test('a multi-target preview identifies direct links without selecting a copy or exposing locations', () =>
  withLibrary(async ({ service, resources, add, files }) => {
    const web = add('folder', 'Web');
    const project = resources.get(web.resourceId)!;
    const kernel = { id: randomUUID(), kind: 'folder' as const, name: 'Kernel' };
    project.targets.push(kernel);
    const folder = await directory(join(files, 'web'));
    await change(service, { action: 'bind', ref: web, location: { kind: 'folder', path: folder } });
    const summary = async () => (await service.shelf({ scope: 'local', resourceId: web.resourceId })).items[0]?.preview;
    expect(await summary()).toEqual({ status: 'targets', linked: [web.targetId] });
    project.targets[0]!.kind = 'file';
    project.revision++;
    expect(await summary()).toEqual({ status: 'targets', linked: [] });
  }));

test('a folder finds the nearest checkout immediately and resumes other repositories at the same root and above it', () =>
  withLibrary(async ({ service, files, add, searched }) => {
    const root = folder(await directory(join(files, 'studio')));
    const nested = folder(await directory(join(root.path, 'apps')));
    const web = folder(await directory(join(nested.path, 'web')));
    const repos = [add('repository', 'Web'), add('repository', 'Shared'), add('repository', 'Studio')];
    const parts = repos.map((repo, index) =>
      add('folder', 'Part ' + index, {
        repositoryId: repo.resourceId,
        relativePath: index === 2 ? 'apps/web' : 'web',
      }),
    );
    await change(
      service,
      ...repos.map((ref, index): BindingEdit => ({
        action: 'bind',
        ref,
        location: index === 2 ? root : nested,
      })),
    );
    const first = await service.identify('local', web);
    expect(first.items).toHaveLength(1);
    const second = await service.identify('local', web, first.next!);
    const third = await service.identify('local', web, second.next!);
    expect(third.next).toBeNull();
    expect(third.items[0]?.resourceId).toBe(parts[2]!.resourceId);
    expect([first, second, third].flatMap((page) => page.items.map((item) => item.resourceId)).sort()).toEqual(
      parts.map((item) => item.resourceId).sort(),
    );
    expect(searched).toHaveLength(3);
    expect((await service.identify('local', web, first.next!)).items).toEqual(second.items);
  }));

test('a component-only grant stays narrow and reverse lookup reaches a second project beyond a rejected page', () =>
  withLibrary(async ({ service, files, add, reopen, searched }) => {
    const root = folder(await directory(join(files, 'checkout')));
    const web = folder(await directory(join(root.path, 'apps', 'web')));
    const readme = file(join(web.path, 'README.md'));
    await writeFile(readme.path, 'project notes');
    const repo = add('repository', 'Project');
    const part = { repositoryId: repo.resourceId, relativePath: 'apps/web' };
    const first = add('folder', 'Web', part);
    const notes = add('file', 'Readme', { ...part, relativePath: 'apps/web/README.md' });
    const missing = add('folder', 'Kernel', { ...part, relativePath: 'services/kernel' });
    await change(service, { action: 'bind', ref: first, location: web });
    expect(await service.resolve({ ref: repo })).toEqual({ status: 'unbound' });
    expect(await service.resolve({ ref: notes })).toEqual({ status: 'unbound' });
    for (let i = 0; i < 18; i++) add('folder', 'Other ' + i, { ...part, relativePath: 'other/' + i });
    const second = add('folder', 'Shared Web', part);
    const [saved] = await change(service, { action: 'bind', ref: repo, location: root });
    const bindingId = saved!.id!;
    const refs = await collect((cursor) => service.identify('local', web, cursor));
    expect(refs.map((ref) => ref.resourceId)).toEqual([first.resourceId, second.resourceId]);
    expect(searched).toEqual([repo.resourceId, repo.resourceId]);
    const continuation = (await service.identify('local', web)).next!;
    const following = await service.identify('local', web, continuation);
    expect((await service.identify('local', web, continuation)).items).toEqual(following.items);
    expect(await service.resolve({ ref: first, bindingId })).toMatchObject({
      status: 'ready',
      location: web,
      binding: { id: bindingId, ref: repo },
    });
    expect(await service.resolve({ ref: missing })).toEqual({ status: 'missing' });
    expect(await service.resolve({ ref: notes })).toMatchObject({ status: 'ready', location: readme });
    const again = reopen();
    await rename(readme.path, readme.path + '.old');
    await writeFile(readme.path, 'project notes');
    expect(await again.resolve({ ref: notes })).toEqual({ status: 'replaced' });
    await rename(web.path, web.path + '-moved');
    await symlink(files, web.path, 'junction');
    expect(await again.resolve({ ref: second })).toEqual({ status: 'replaced' });
  }));

async function checkout(path: string, branch = 'main', commit = 'a'.repeat(40)) {
  const git = await directory(join(path, '.git'));
  await directory(join(git, 'refs', 'heads'));
  await writeFile(join(git, 'HEAD'), 'ref: refs/heads/' + branch + '\n');
  await writeFile(join(git, 'refs', 'heads', branch), commit + '\n');
  await writeFile(join(git, 'config'), '[remote "origin"]\nurl = private-test-marker\n');
  return folder(path);
}

test('a task selects its own worktree, only reads approved Git metadata and stops when that selection is lost', () =>
  withLibrary(async ({ service, files, add }) => {
    const ref = add('repository', 'Source');
    const main = await checkout(join(files, 'main'));
    const tree = folder(await directory(join(files, 'review')));
    const admin = await directory(join(main.path, '.git', 'worktrees', 'review'));
    const commit = 'b'.repeat(40);
    await writeFile(join(tree.path, '.git'), 'gitdir: ' + admin + '\n');
    await writeFile(join(admin, 'HEAD'), 'ref: refs/heads/review\n');
    await writeFile(join(main.path, '.git', 'refs', 'heads', 'review'), commit + '\n');
    const [saved] = await change(service, { action: 'bind', ref, location: tree });
    const task = { ref, bindingId: saved!.id!, branch: 'review', commit };
    expect(await service.resolve(task)).toEqual({ status: 'changed' });
    await change(service, { action: 'bind', ref, location: main, preferred: true });
    expect(await service.resolve({ ref })).toMatchObject({ location: main, binding: { branch: 'main' } });
    expect(await service.resolve(task)).toMatchObject({ status: 'ready', location: tree });
    expect(await service.resolve({ ref, branch: 'review' })).toMatchObject({ location: tree });
    await writeFile(join(admin, 'HEAD'), 'c'.repeat(40) + '\n');
    expect(await service.resolve(task)).toEqual({ status: 'changed' });
    await change(service, { action: 'remove', ref, id: task.bindingId, revision: 1 });
    expect(await service.resolve({ ref, bindingId: task.bindingId })).toEqual({ status: 'changed' });
    expect(await readFile(join(tree.path, '.git'), 'utf8')).toContain(admin);
  }));

test('a copied checkout cannot inherit a binding or replace the original during repair', () =>
  withLibrary(async ({ service, files, add }) => {
    const ref = add('repository', 'Source');
    const original = await checkout(join(files, 'source'));
    const review = await service.plan([{ action: 'bind', ref, location: original }]);
    const other = folder(join(files, 'elsewhere'));
    review.edits.splice(0, 1, { action: 'bind', ref, location: other });
    await expect(
      service.apply(review.planId, () => {
        throw new Error('Approval withdrawn.');
      }),
    ).rejects.toThrow();
    expect(await service.resolve({ ref })).toEqual({ status: 'unbound' });
    const [saved] = await service.apply(review.planId);
    const id = saved!.id!;
    expect(await service.match(ref, original)).toMatchObject({ state: 'linked', id, revision: 1 });
    await rename(original.path, other.path);
    await checkout(original.path);
    expect(await service.resolve({ ref })).toEqual({ status: 'replaced' });
    const candidates = await collect((cursor) => service.discover(ref, files, cursor));
    expect(candidates).toContainEqual(
      expect.objectContaining({
        location: other,
        evidence: 'Previously bound object',
        match: 'recognized',
        association: 'moved',
      }),
    );
    expect(candidates).toContainEqual(
      expect.objectContaining({ location: original, match: 'address', association: 'replaced' }),
    );
    expect(await service.match(ref, original)).toMatchObject({ state: 'replaced', id, revision: 1 });
    expect(await service.match(ref, other)).toMatchObject({ state: 'moved', id, revision: 1, location: original });
    expect(await service.resolve({ ref })).toEqual({ status: 'replaced' });
    expect(JSON.stringify(candidates)).not.toContain('private-test-marker');
    const repair = { action: 'replace' as const, ref, id, revision: 1, location: other };
    const plan = await service.plan([repair]);
    const final = folder(join(files, 'final'));
    await rename(other.path, final.path);
    await checkout(other.path);
    expect(await service.apply(plan.planId)).toEqual([{ status: 'stale' }]);
    expect((await service.list(ref)).items).toMatchObject([{ id, location: original, revision: 1 }]);
    await change(service, { ...repair, location: final });
    expect(await service.resolve({ ref, bindingId: id })).toMatchObject({ location: final, binding: { revision: 2 } });
  }));

test('discovery only treats the complete path inside the offered root as a component match', () =>
  withLibrary(async ({ service, files, add }) => {
    const repositoryId = add('repository', 'Studio').resourceId;
    const ref = add('folder', 'Client', { repositoryId, relativePath: 'apps/web' });
    const exact = folder(await directory(join(files, 'source', 'apps', 'web')));
    const loose = folder(await directory(join(files, 'mockapps', 'web')));
    const candidates = await collect((cursor) => service.discover(ref, files, cursor));
    expect(candidates).toContainEqual(expect.objectContaining({ location: exact, match: 'component' }));
    expect(candidates).toContainEqual(expect.objectContaining({ location: loose, match: 'name' }));
    const narrow = await service.discover(ref, join(files, 'source', 'apps'));
    expect(narrow.items).toContainEqual(expect.objectContaining({ location: exact, match: 'name' }));
  }));

test('discovery resumes in a wide directory, skips private and linked files and rejects a changed frontier', () =>
  withLibrary(async ({ service, files, add }) => {
    const ref = add('file', 'Book');
    const root = await directory(join(files, 'books'));
    for (let i = 0; i < 59; i++) await writeFile(join(root, 'Book ' + i + '.txt'), 'content');
    await writeFile(join(root, 'Book.key'), 'private');
    await symlink(files, join(root, 'Book link'), 'junction');
    const first = await service.discover(ref, root);
    expect(first.next).toBeTruthy();
    await writeFile(join(root, 'Book new.txt'), 'extra');
    await expect(service.discover(ref, root, first.next!)).rejects.toThrow();
    const found = await collect((cursor) => service.discover(ref, root, cursor));
    expect(new Set(found.map(({ location }) => JSON.stringify(location))).size).toBe(60);
    expect(JSON.stringify(found)).not.toContain('Book.key');
    expect(await service.resolve({ ref })).toEqual({ status: 'unbound' });
  }));

test('a late choice remains selectable and a concurrent preference change invalidates old reviews and pages', () =>
  withLibrary(async ({ service, files, add, resources }) => {
    const ref = add('repository', 'Source');
    const preview = async () => (await service.shelf({ scope: 'local' })).items[0]!.preview;
    const edits: BindingEdit[] = [];
    for (let i = 0; i < 26; i++) {
      const location = await checkout(join(files, 'tree-' + i));
      edits.push({ action: 'bind', ref, location });
    }
    await change(service, ...edits);
    const first = await service.list(ref);
    const second = await service.list(ref, first.next!);
    expect((await service.list(ref, first.next!)).items).toEqual(second.items);
    const selected = second.items[0]!;
    expect(await preview()).toEqual({ status: 'ambiguous' });
    expect(await service.resolve({ ref })).toEqual({ status: 'ambiguous' });
    for (const { location } of [first.items[0]!, selected]) {
      if (location.kind !== 'folder') throw new Error('Expected a checkout.');
      await writeFile(join(location.path, '.git', 'HEAD'), 'ref: refs/heads/topic\n');
    }
    expect(await service.resolve({ ref, branch: 'topic' })).toEqual({ status: 'incomplete' });
    const stale = await service.plan([{ action: 'remove', ref, id: selected.id, revision: selected.revision }]);
    const cursor = (await service.list(ref)).next!;
    await change(service, { action: 'prefer', ref, id: selected.id, revision: selected.revision });
    expect(await service.apply(stale.planId)).toEqual([{ status: 'stale' }]);
    await expect(service.list(ref, cursor)).rejects.toThrow();
    expect(await service.resolve({ ref })).toMatchObject({ location: selected.location });
    expect(await service.resolve({ ref, bindingId: first.items[0]!.id })).toMatchObject({
      location: first.items[0]!.location,
    });
    expect(await preview()).toEqual({ status: 'linked', bindingId: selected.id, location: selected.location });
    const repository = resources.get(ref.resourceId)!;
    repository.targets[0]!.url = 'https://example.test/relocated';
    repository.revision++;
    expect(await preview()).toEqual({ status: 'review' });
  }));

test('partial replay retries failed worlds only, rechecks access and separates profiles from account authority', () =>
  withLibrary(async ({ add, access, worlds, resources, reopen }) => {
    const ref = add('world', 'Game');
    const account = randomUUID();
    const team: LibraryRef = { ...ref, scope: ('organization:' + newLibraryId()) as LibraryScope };
    const red: BindingLocation = { kind: 'world', instanceId: 'local-game', world: 'Red' };
    const blue = { ...red, world: 'Blue' };
    worlds.set('Red', 'original-red').set('Blue', 'original-blue');
    const service = reopen(account);
    await change(service, { action: 'bind', ref, location: red });
    const review = await service.plan([
      { action: 'bind', ref: team, location: red },
      { action: 'bind', ref: team, location: blue },
    ]);
    worlds.delete('Blue');
    const first = await service.apply(review.planId);
    expect(first.map((item) => item.status)).toEqual(['saved', 'failed']);
    worlds.set('Blue', 'original-blue');
    const next = await service.apply(review.planId);
    expect(next).toEqual([first[0], { status: 'saved', id: expect.any(String) }]);
    expect((await service.list(team)).items).toHaveLength(2);
    expect(await service.resolve({ ref: team, bindingId: next[1]!.id })).toMatchObject({ location: blue });
    worlds.set('Blue', 'different-directory');
    expect(await service.resolve({ ref: team, bindingId: next[1]!.id })).toEqual({ status: 'replaced' });
    const stale = await service.plan([{ action: 'remove', ref: team, id: first[0]!.id!, revision: 1 }]);
    resources.get(ref.resourceId)!.revision++;
    expect(await service.apply(stale.planId)).toEqual([{ status: 'stale' }]);
    expect(await service.resolve({ ref: { ...team, revision: 1 } })).toEqual({ status: 'changed' });
    access.granted = false;
    await expect(service.apply(review.planId)).rejects.toThrow();
    expect(await service.resolve({ ref: team })).toEqual({ status: 'unavailable' });
    access.granted = true;
    const other = reopen(randomUUID());
    expect(await other.resolve({ ref: team })).toEqual({ status: 'unbound' });
    expect(await other.resolve({ ref })).toMatchObject({ location: red });
    await expect(other.apply(review.planId)).rejects.toThrow();
    expect(await service.resolve({ ref })).toEqual({ status: 'unavailable' });
  }));
