import { afterEach, expect, spyOn, test } from 'bun:test';
import type { MinecraftContentKind, ModrinthPackPreview } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import {
  link,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  truncate,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { ZipFile } from 'yazl';
import { createLauncher } from '../src/index.ts';
import { Minecraft } from '../src/minecraft.ts';
import { ModrinthRequests } from '../src/modrinth-requests.ts';
import { Instances } from '../src/instances.ts';
import { MinecraftContent } from '../src/plugins/minecraft-content.ts';
import { ModrinthPacks } from '../src/plugins/modrinth-pack.ts';
import { Locks } from '../src/storage.ts';
import { writeModrinthPack } from './fixtures/modrinth-pack.ts';

const roots: string[] = [];
const scratch = fileURLToPath(new URL('../../../.temp/', import.meta.url));
const signal = new AbortController().signal;
const resources = {
  'pack.mcmeta': JSON.stringify({ pack: { pack_format: 34, description: 'Fixture' } }),
  'assets/test/icon.png': 'image',
};
const shaders = { 'shaders/composite.fsh': 'shader fixture', 'shaders/lib/shared.glsl': 'fixture' };

async function archive(file: string, entries: Record<string, string>, linked?: string) {
  const zip = new ZipFile();
  for (const [path, content] of Object.entries(entries)) {
    zip.addBuffer(Buffer.from(content), path, { mode: path === linked ? 0o120777 : 0o100644 });
  }
  zip.end();
  await pipeline(zip.outputStream, createWriteStream(file));
  return file;
}

async function fixture(fetcher: typeof fetch = fetch) {
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, 'mc-content-'));
  roots.push(root);
  const data = join(root, 'profile');
  const instances = new Instances(data);
  const selection = { version: '1.21.1', loader: 'vanilla' } as const;
  const { id } = await instances.minecraft({ name: 'Test', ...selection }, selection);
  const game = instances.gamePath(id);
  const home = instances.directory(id);
  const packs = new ModrinthPacks();
  const locks = new Locks();
  let busy = false;
  let inspectPack: () => Promise<ModrinthPackPreview | null> = () => packs.current(home, game);
  const content = new MinecraftContent(
    data,
    (target, run) =>
      locks.run(target, async () => {
        if (busy) throw new Error('Instance busy');
        return run(instances.gamePath(target), inspectPack, selection);
      }),
    new ModrinthRequests(fetcher, '1.0.0'),
  );
  const source = await archive(join(root, 'Ocean.zip'), resources);
  const folder = join(game, 'resourcepacks');
  return {
    content,
    id,
    root,
    source,
    game,
    folder,
    home,
    selection,
    packs,
    lock: () => {
      busy = true;
    },
    setPack: (fn: typeof inspectPack) => {
      inspectPack = fn;
    },
  };
}

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { force: true, recursive: true });
});

test('resource ZIP review is read only, publication preserves the exact bytes, and toggles keep the original', async () => {
  const { content, id, source, folder, game } = await fixture();
  expect(await content.read(id, 'resourcepacks')).toEqual({ exists: false, files: [] });
  const bytes = await readFile(source);
  const { preview, revision } = await content.inspect(id, 'resourcepacks', source, signal);
  expect(preview).toEqual({
    kind: 'resourcepacks',
    name: 'Ocean.zip',
    format: '34',
    files: 2,
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
  expect(await readdir(game).catch(() => [])).toEqual([]);
  await content.install(id, 'resourcepacks', source, revision, signal);
  expect(await readdir(folder)).toEqual(['Ocean.zip']);
  expect(await readFile(join(folder, 'Ocean.zip'))).toEqual(bytes);
  expect(await content.read(id, 'shaderpacks')).toEqual({ exists: false, files: [] });
  const [file] = (await content.read(id, 'resourcepacks')).files;
  if (file?.owner !== 'local') throw new Error('Missing local pack');
  await content.setEnabled(id, 'resourcepacks', file.name, false, file.revision);
  expect(await readdir(folder)).toEqual(['Ocean.zip.disabled']);
  const [off] = (await content.read(id, 'resourcepacks')).files;
  if (off?.owner !== 'local') throw new Error('Missing disabled pack');
  expect(off.enabled).toBe(false);
  await content.setEnabled(id, 'resourcepacks', off.name, true, off.revision);
  expect(await readFile(join(folder, file.name))).toEqual(bytes);
  expect(await readFile(source)).toEqual(bytes);
  const opened: string[] = [];
  await content.openFolder(id, 'resourcepacks', async (path) => {
    opened.push(path);
    return '';
  });
  expect(opened).toEqual([folder]);
});

test('shader ZIPs use a separate folder and resource metadata supports newer format ranges', async () => {
  const { id, content, source, game, root } = await fixture();
  const shader = await archive(join(root, 'Sky.ZIP'), shaders);
  await expect(content.inspect(id, 'resourcepacks', shader, signal)).rejects.toThrow('pack.mcmeta');
  await expect(content.inspect(id, 'shaderpacks', source, signal)).rejects.toThrow('shader programs');
  const { revision } = await content.inspect(id, 'shaderpacks', shader, signal);
  await content.install(id, 'shaderpacks', shader, revision, signal);
  expect(await readdir(join(game, 'shaderpacks'))).toEqual(['Sky.zip']);
  await archive(source, {
    ...resources,
    'pack.mcmeta': JSON.stringify({ pack: { min_format: [65, 1], max_format: 70 } }),
  });
  expect((await content.inspect(id, 'resourcepacks', source, signal)).preview.format).toBe('65.1–70');
});

test('checks source bytes, cancellation, closed-instance access and conflicting destination aliases on commit', async () => {
  const { id, content, source, folder, home, lock } = await fixture();
  const { revision } = await content.inspect(id, 'resourcepacks', source, signal);
  await archive(source, { ...resources, 'assets/test/icon.png': 'other' });
  await expect(content.install(id, 'resourcepacks', source, revision, signal)).rejects.toThrow('changed');
  expect((await readdir(home)).filter((file) => file.startsWith('.content-'))).toEqual([]);
  const updated = await content.inspect(id, 'resourcepacks', source, signal);
  await expect(content.install(id, 'resourcepacks', source, updated.revision, AbortSignal.abort())).rejects.toThrow();
  await mkdir(folder, { recursive: true });
  const alias = join(folder, 'OCEAN.zip.disabled');
  await writeFile(alias, 'unrelated');
  await expect(content.install(id, 'resourcepacks', source, updated.revision, signal)).rejects.toThrow();
  expect(await readFile(alias, 'utf8')).toBe('unrelated');
  await unlink(alias);
  const ready = await content.inspect(id, 'resourcepacks', source, signal);
  lock();
  await expect(content.install(id, 'resourcepacks', source, ready.revision, signal)).rejects.toThrow('busy');
  expect(await readdir(folder)).toEqual([]);
});

test('does not toggle or replace a managed archive, even when its file was removed', async () => {
  const { id, content, source, root, packs, home, game, folder, selection } = await fixture();
  const pack = await writeModrinthPack(
    join(root, 'managed.mrpack'),
    {
      formatVersion: 1,
      game: 'minecraft',
      name: 'Managed',
      versionId: '1',
      files: [],
      dependencies: { minecraft: selection.version },
    },
    { 'overrides/resourcepacks/Ocean.zip': 'managed' },
  );
  const { digest } = await packs.inspect(pack);
  await packs.apply(home, game, pack, digest, selection);
  const [entry] = (await content.read(id, 'resourcepacks')).files;
  expect(entry?.owner).toBe('pack');
  await expect(content.setEnabled(id, 'resourcepacks', 'Ocean.zip', false, 'forged')).rejects.toThrow('modpack');
  expect(await readFile(join(folder, 'Ocean.zip'), 'utf8')).toBe('managed');
  await unlink(join(folder, 'Ocean.zip'));
  await expect(content.inspect(id, 'resourcepacks', source, signal)).rejects.toThrow('reserved');
});

test('stale changes, linked files, linked directories, and overlap with Launcher storage are rejected', async () => {
  const { id, content, source, folder, game, root } = await fixture();
  await mkdir(folder, { recursive: true });
  const local = await archive(join(folder, 'Local.zip'), resources);
  await expect(content.inspect(id, 'resourcepacks', local, signal)).rejects.toThrow('outside');
  const [file] = (await content.read(id, 'resourcepacks')).files;
  if (file?.owner !== 'local') throw new Error('Missing pack');
  await writeFile(local, 'changed');
  await expect(content.setEnabled(id, 'resourcepacks', 'Local.zip', false, file.revision)).rejects.toThrow('changed');
  await link(source, join(folder, 'Linked.zip'));
  await expect(content.inspect(id, 'resourcepacks', source, signal)).rejects.toThrow('links');
  expect((await content.read(id, 'resourcepacks')).files.find((f) => f.name === 'Linked.zip')?.owner).toBe('blocked');
  await expect(content.setEnabled(id, 'resourcepacks', '../Local.zip', false, file.revision)).rejects.toThrow();
  await expect(content.read(id, '../saves' as MinecraftContentKind)).rejects.toThrow();
  await rename(folder, join(game, 'old'));
  const other = join(root, 'elsewhere');
  await mkdir(other);
  await symlink(other, folder, process.platform === 'win32' ? 'junction' : 'dir');
  await expect(content.read(id, 'resourcepacks')).rejects.toThrow('links');
  await expect(content.openFolder(id, 'resourcepacks', async () => 'not expected')).rejects.toThrow('links');
  expect(await readdir(other)).toEqual([]);
});

test('rechecks pack ownership during staging and serializes competing imports without overwriting', async () => {
  const { id, content, source, folder, setPack, selection } = await fixture();
  const { revision } = await content.inspect(id, 'resourcepacks', source, signal);
  let reads = 0;
  setPack(async () =>
    ++reads === 1
      ? null
      : {
          name: 'New pack',
          versionId: '1',
          selection,
          overrides: [],
          files: [{ path: 'resourcepacks/Ocean.zip', bytes: 100, client: 'required' }],
        },
  );
  await expect(content.install(id, 'resourcepacks', source, revision, signal)).rejects.toThrow('changed');
  setPack(async () => null);
  const results = await Promise.allSettled(
    [1, 2].map(() => content.install(id, 'resourcepacks', source, revision, signal)),
  );
  expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected']);
  expect(await readdir(folder)).toEqual(['Ocean.zip']);
});

test('rejects linked or conflicting ZIP entries, traversal, bad metadata, executable files and oversized archives', async () => {
  const { id, content, source, root } = await fixture();
  const inspect = () => content.inspect(id, 'resourcepacks', source, signal);
  await archive(source, { ...resources, 'assets/test/link': 'somewhere' }, 'assets/test/link');
  await expect(inspect()).rejects.toThrow();
  await archive(source, { ...resources, 'ASSETS/test/icon.png': 'other' });
  await expect(inspect()).rejects.toThrow();
  await archive(source, { ...resources, 'ok/bad': 'data' });
  const broken = (await readFile(source)).toString('latin1').replaceAll('ok/bad', '../bad');
  await writeFile(source, Buffer.from(broken, 'latin1'));
  await expect(inspect()).rejects.toThrow();
  expect(await readdir(root)).not.toContain('bad');
  await archive(source, { ...resources, 'pack.mcmeta': 'bad' });
  await expect(inspect()).rejects.toThrow();
  await archive(source, { ...resources, 'setup.exe': 'fixture' });
  await expect(inspect()).rejects.toThrow();
  await truncate(source, 512 * 1024 ** 2 + 1);
  await expect(inspect()).rejects.toThrow('512 MiB');
});

test('the registered host refuses a reviewed import during preparation and isolates a sibling instance', async () => {
  const { id, root, source } = await fixture();
  const launcher = createLauncher({
    dataDir: join(root, 'profile'),
    webUrl: 'https://web.test',
    catalogUrl: 'https://catalog.test',
    launcherVersion: '1.0.0',
    openExternal: async () => {},
  });
  const peer = await launcher.createMinecraft({ name: 'Other', loader: 'vanilla' });
  const content = launcher.minecraftContent;
  const { revision } = await content.inspect(id, 'resourcepacks', source, signal);
  await expect(content.install(peer.id, 'resourcepacks', source, revision, signal)).rejects.toThrow('changed');
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const prepare = spyOn(Minecraft.prototype, 'prepare').mockImplementation(async (selection, job) => {
    entered.resolve();
    await release.promise;
    job.signal.throwIfAborted();
    return { versionId: selection.version };
  });
  try {
    const job = await launcher.startMinecraftPreparation(id, 'install');
    await entered.promise;
    await expect(content.install(id, 'resourcepacks', source, revision, signal)).rejects.toThrow('preparation');
    await launcher.cancelMinecraftPreparation(id, job.id);
  } finally {
    release.resolve();
    await launcher.waitForPreparationWork();
    prepare.mockRestore();
  }
  await content.install(id, 'resourcepacks', source, revision, signal);
  expect((await content.read(id, 'resourcepacks')).files).toHaveLength(1);
  expect((await content.read(peer.id, 'resourcepacks')).files).toEqual([]);
});

async function catalogFixture(kind: MinecraftContentKind = 'resourcepacks') {
  const type = kind === 'shaderpacks' ? 'shader' : 'resourcepack';
  const cdn = 'https://cdn.modrinth.com/data/Ocean/versions/One/Ocean.zip';
  const calls: URL[] = [];
  const requests: RequestInit[] = [];
  const project = { id: 'Ocean', project_type: type, title: 'Ocean water', status: 'approved' };
  const author = { id: 'Artist', username: 'River' };
  const hit = {
    project_id: 'Ocean',
    project_type: type,
    title: 'Ocean water',
    author: 'Team',
    versions: ['1.21.1'],
    description: 'Water',
    downloads: 120,
  };
  const page = { hits: [hit], offset: 0, total_hits: 1 };
  const file = { primary: true, filename: 'Ocean.zip', url: cdn, size: 0, hashes: { sha512: '', sha1: '' } };
  const release = {
    id: 'One',
    project_id: 'Ocean',
    author_id: 'Artist',
    name: 'Ocean 1',
    version_number: '1.0',
    version_type: 'release',
    status: 'listed',
    date_published: '2026-01-01T00:00:00Z',
    game_versions: ['1.21.1'],
    loaders: kind === 'shaderpacks' ? ['iris', 'optifine'] : ['minecraft'],
    dependencies: [{ dependency_type: 'required', project_id: 'Accessory', version_id: 'Two', file_name: null }],
    files: [file],
  };
  const versions = [
    release,
    { ...release, id: 'Old', game_versions: ['1.16'] },
    { ...release, id: 'No', status: 'archived' },
  ];
  let download: (signal: AbortSignal) => Response | Promise<Response>;
  const fetcher = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    calls.push(url);
    requests.push(init ?? {});
    if (url.href === cdn) return download(init!.signal!);
    if (url.origin !== 'https://api.modrinth.com') throw new Error('Unexpected host');
    switch (url.pathname) {
      case '/v2/search':
        return Response.json(page);
      case '/v2/project/Ocean':
        return Response.json(project);
      case '/v2/project/Ocean/version':
        return Response.json(versions);
      case '/v2/version/One':
        return Response.json(release);
      case '/v2/user/Artist':
        return Response.json(author);
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;
  const local = await fixture(fetcher);
  const { root, game, id, content } = local;
  if (kind === 'shaderpacks') await archive(local.source, shaders);
  const bytes = await readFile(local.source);
  const directory = join(game, kind);
  const output = join(directory, 'Ocean.zip');
  function serve(data: Buffer) {
    file.size = data.length;
    file.hashes.sha512 = createHash('sha512').update(data).digest('hex');
    file.hashes.sha1 = createHash('sha1').update(data).digest('hex');
    download = () => new Response(new Uint8Array(data));
  }
  serve(bytes);
  return {
    ...local,
    requests,
    calls,
    cdn,
    fetcher,
    hit,
    page,
    project,
    author,
    release,
    file,
    bytes,
    serve,
    directory,
    output,
    versions,
    downloads: () => calls.filter((url) => url.hostname === 'cdn.modrinth.com').length,
    staged: async () => (await readdir(join(root, 'profile'))).filter((name) => name.startsWith('.content-download-')),
    respond: (fn: typeof download) => {
      download = fn;
    },
    preview: () => content.inspectOnline(id, kind, 'Ocean', 'One', signal),
    install: (revision: string, cancel = signal) => content.installOnline(id, kind, 'Ocean', 'One', revision, cancel),
  };
}

for (const kind of ['resourcepacks', 'shaderpacks'] as const) {
  test('registered catalog matches the instance, reviews without downloads and verifies ' + kind, async () => {
    const f = await catalogFixture(kind);
    const { id, bytes, file, fetcher, calls, requests, downloads } = f;
    const { minecraftContent: content } = createLauncher({
      dataDir: join(f.root, 'profile'),
      webUrl: 'https://web.test',
      catalogUrl: 'https://catalog.test',
      launcherVersion: '4.3.2',
      fetch: fetcher,
      openExternal: async () => {},
    });
    await content.read(id, kind);
    expect(calls).toHaveLength(0);
    const page = await content.search(id, kind, ' river ', undefined, signal);
    expect(page.items[0]).toMatchObject({ id: 'Ocean', author: 'Team', downloads: 120 });
    expect(calls[0]!.searchParams.get('query')).toBe('river');
    expect(JSON.parse(calls[0]!.searchParams.get('facets')!)).toEqual([
      ['project_type:' + f.project.project_type],
      ['versions:1.21.1'],
    ]);
    const list = await content.versions(id, kind, 'Ocean', undefined, signal);
    expect(list.items.map((item) => item.id)).toEqual(['One']);
    expect(calls.at(-1)!.searchParams.get('game_versions')).toBe('["1.21.1"]');
    expect(calls.at(-1)!.searchParams.get('include_changelog')).toBe('false');
    expect(calls.at(-1)!.searchParams.has('loaders')).toBe(false);
    const { preview, revision } = await content.inspectOnline(id, kind, 'Ocean', 'One', signal);
    expect(preview).toMatchObject({
      projectId: 'Ocean',
      projectTitle: 'Ocean water',
      publisher: { id: 'Artist', username: 'River' },
      gameVersion: '1.21.1',
      loader: 'vanilla',
      instanceId: id,
      kind,
      destination: 'instances/' + id + '/game/' + kind + '/Ocean.zip',
      sha512: file.hashes.sha512,
      release: { id: 'One', loaders: f.release.loaders, name: 'Ocean.zip', bytes: bytes.length },
      dependencies: [{ type: 'required', projectId: 'Accessory', versionId: 'Two', fileName: null }],
    });
    expect(downloads()).toBe(0);
    expect(await readdir(f.game).catch(() => [])).toEqual([]);
    await content.installOnline(id, kind, 'Ocean', 'One', revision, signal);
    expect(downloads()).toBe(1);
    expect(calls.filter((url) => url.pathname === '/v2/version/One')).toHaveLength(2);
    expect(calls.filter((url) => url.pathname === '/v2/user/Artist')).toHaveLength(2);
    expect(
      requests.every(
        (req) => req.credentials === 'omit' && new Headers(req.headers).get('user-agent')?.includes('4.3.2'),
      ),
    ).toBe(true);
    expect(requests.at(-1)?.redirect).toBe('manual');
    expect(await readFile(f.output)).toEqual(bytes);
    expect(await readdir(f.game)).toEqual([kind]);
    expect(await f.staged()).toEqual([]);
    const [installed] = (await content.read(id, kind)).files;
    if (installed?.owner !== 'local') throw new Error('Expected local ZIP');
    await content.setEnabled(id, kind, installed.name, false, installed.revision);
    await expect(f.preview()).rejects.toThrow('reserved');
    expect(await readFile(f.output + '.disabled')).toEqual(bytes);
  });
}

test('catalog validates search scopes, pagination, exact IDs, availability and hostile metadata', async () => {
  const f = await catalogFixture();
  const { content, id, project, page, hit, calls, file, release, author } = f;
  const search = (cursor?: string) => content.search(id, 'resourcepacks', '', cursor, signal);
  page.total_hits = 2;
  expect((await search()).nextCursor).toBe('1');
  expect(calls.at(-1)!.searchParams.get('index')).toBe('downloads');
  page.offset = 1;
  expect((await search('1')).nextCursor).toBeNull();
  await expect(search('-1')).rejects.toThrow('page');
  hit.versions = ['1.19'];
  await expect(search('1')).rejects.toThrow('unexpected');
  await expect(content.inspectOnline(id, 'resourcepacks', '../escape', 'One', signal)).rejects.toThrow('metadata');
  await expect(content.inspectOnline(id, 'resourcepacks', 'Ocean', '../One', signal)).rejects.toThrow('metadata');
  project.project_type = 'shader';
  await expect(f.preview()).rejects.toThrow('different');
  project.project_type = 'resourcepack';
  author.id = 'SomeoneElse';
  await expect(f.preview()).rejects.toThrow('publisher');
  author.id = 'Artist';
  release.id = 'Another';
  await expect(f.preview()).rejects.toThrow('listed ZIP');
  release.id = 'One';
  release.game_versions = ['1.21'];
  await expect(f.preview()).rejects.toThrow('listed ZIP');
  release.game_versions = ['1.21.1'];
  file.filename = '../escape.zip';
  await expect(f.preview()).rejects.toThrow('unsafe');
  file.filename = 'installer.jar';
  await expect(f.preview()).rejects.toThrow('listed ZIP');
  file.filename = 'Ocean.zip';
  file.size = 512 * 1024 ** 2 + 1;
  await expect(f.preview()).rejects.toThrow('512 MiB');
  file.size = f.bytes.length;
  file.url = 'https://elsewhere.test/Ocean.zip';
  await expect(f.preview()).rejects.toThrow('CDN');
  file.url = f.cdn.replace('/Ocean/', '/Other/');
  await expect(f.preview()).rejects.toThrow('project');
  file.url = f.cdn;
  file.hashes.sha512 = 'bad';
  await expect(f.preview()).rejects.toThrow('metadata');
  expect(f.downloads()).toBe(0);
});

test('confirmation pins metadata, pack ownership, instance record and active preparation before downloading', async () => {
  const f = await catalogFixture();
  const { revision } = await f.preview();
  f.author.username = 'Changed';
  await expect(f.install(revision)).rejects.toThrow('changed');
  f.author.username = 'River';
  f.release.dependencies[0]!.project_id = 'Different';
  await expect(f.install(revision)).rejects.toThrow('changed');
  f.release.dependencies[0]!.project_id = 'Accessory';
  f.file.hashes.sha512 = 'a'.repeat(128);
  await expect(f.install(revision)).rejects.toThrow('changed');
  f.serve(f.bytes);
  f.setPack(async () => ({
    name: 'Pack',
    versionId: '2',
    selection: f.selection,
    overrides: [],
    files: [{ path: 'resourcepacks/OCEAN.zip', bytes: 5, client: 'required' }],
  }));
  await expect(f.install(revision)).rejects.toThrow('reserved');
  f.setPack(async () => null);
  const record = join(f.home, 'instance.json');
  await writeFile(record, (await readFile(record, 'utf8')) + ' ');
  await expect(f.install(revision)).rejects.toThrow('changed');
  f.lock();
  await expect(f.install(revision)).rejects.toThrow('busy');
  expect(f.downloads()).toBe(0);
});

test('download rejects redirects, digest or size changes, wrong ZIP kind and unsafe entries without publishing', async () => {
  const f = await catalogFixture();
  const { revision } = await f.preview();
  f.respond(() => Response.redirect('https://evil.test/file.zip'));
  await expect(f.install(revision)).rejects.toThrow('CDN');
  expect(f.calls.some((url) => url.hostname === 'evil.test')).toBe(false);
  f.respond(() => new Response(new Uint8Array(f.bytes.length)));
  await expect(f.install(revision)).rejects.toThrow('digest');
  f.respond(() => new Response(new Uint8Array(f.bytes.length + 1)));
  await expect(f.install(revision)).rejects.toThrow('larger');
  f.serve(f.bytes);
  f.file.hashes.sha1 = '0'.repeat(40);
  await expect(f.install((await f.preview()).revision)).rejects.toThrow('SHA-1');
  f.serve(await readFile(await archive(f.source, shaders)));
  await expect(f.install((await f.preview()).revision)).rejects.toThrow('resource pack');
  f.serve(await readFile(await archive(f.source, { ...resources, 'setup.exe': 'bad' })));
  await expect(f.install((await f.preview()).revision)).rejects.toThrow('executable');
  expect(await f.staged()).toEqual([]);
  expect(await readdir(f.game).catch(() => [])).toEqual([]);
});

test('interrupted downloads leave no pack and recheck names and ownership if a competing operation changes the target', async () => {
  const f = await catalogFixture('shaderpacks');
  const aborted = new AbortController();
  const { revision } = await f.preview();
  f.respond(() => {
    aborted.abort();
    return new Response(new Uint8Array(f.bytes));
  });
  await expect(f.install(revision, aborted.signal)).rejects.toThrow();
  expect(await f.staged()).toEqual([]);
  f.respond(async () => {
    await mkdir(f.directory, { recursive: true });
    await writeFile(f.output, 'keep mine');
    return new Response(new Uint8Array(f.bytes));
  });
  await expect(f.install(revision)).rejects.toThrow();
  expect(await readFile(f.output, 'utf8')).toBe('keep mine');
  await unlink(f.output);
  const next = await f.preview();
  f.respond(() => {
    f.setPack(async () => ({
      name: 'Managed',
      selection: f.selection,
      versionId: '4',
      files: [],
      overrides: [{ path: 'shaderpacks/Ocean.zip', kind: 'client', bytes: 7 }],
    }));
    return new Response(new Uint8Array(f.bytes));
  });
  await expect(f.install(next.revision)).rejects.toThrow('changed');
  expect(await readdir(f.directory)).toEqual([]);
  expect(await f.staged()).toEqual([]);
});

test('a failed transfer preserves foreign files in the staging directory and a retry stays isolated', async () => {
  const f = await catalogFixture();
  const { revision } = await f.preview();
  let other = '';
  f.respond(async () => {
    const [stage] = await f.staged();
    if (!stage) throw new Error('Missing download directory');
    other = join(f.root, 'profile', stage, 'incoming.tmp');
    await writeFile(other, 'keep me');
    return new Response(null, { status: 503 });
  });
  await expect(f.install(revision)).rejects.toThrow('503');
  expect(await readFile(other, 'utf8')).toBe('keep me');
  f.serve(f.bytes);
  await f.install(revision);
  expect(await readFile(f.output)).toEqual(f.bytes);
  expect(await readFile(other, 'utf8')).toBe('keep me');
});

test('cancelling a partially received ZIP clears staging and preserves the existing local folder', async () => {
  const f = await catalogFixture();
  await mkdir(f.directory, { recursive: true });
  await writeFile(join(f.directory, 'other.zip'), 'other');
  const { revision } = await f.preview();
  const abort = new AbortController();
  const received = Promise.withResolvers<void>();
  f.respond(
    (signal) =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
            controller.enqueue(new Uint8Array(f.bytes.subarray(0, 32)));
          },
          pull() {
            received.resolve();
          },
        }),
      ),
  );
  const result = f.install(revision, abort.signal);
  await received.promise;
  abort.abort();
  await expect(result).rejects.toThrow();
  expect(await f.staged()).toEqual([]);
  expect(await readdir(f.directory)).toEqual(['other.zip']);
});
