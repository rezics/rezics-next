import type {
  MinecraftContentOnlinePreview,
  MinecraftContentProject,
  MinecraftContentRelease,
  Page,
} from '@rezics/launcher-contract';
import * as v from 'valibot';
import { downloadArtifact, type Artifact } from '../artifact.ts';
import { modrinthApi, type ModrinthRequests } from '../modrinth-requests.ts';
import { maxPackDownload, packDownloadUrl, sha512 } from './modrinth-pack-format.ts';

const projectType = { resourcepacks: 'resourcepack', shaderpacks: 'shader' } as const;
const pageSize = 12;
const limit = 10_000;
const id = v.pipe(v.string(), v.regex(/^[A-Za-z0-9]{1,32}$/u));
const label = v.pipe(
  v.string(),
  v.minLength(1),
  v.maxLength(256),
  v.regex(/^[^\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]+$/u),
);
const count = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const versions = v.pipe(v.array(label), v.maxLength(1024));
const project = v.object({ id, project_type: label, title: label, status: label });
const results = v.object({
  offset: count,
  total_hits: count,
  hits: v.pipe(
    v.array(
      v.object({
        project_id: id,
        title: label,
        author: label,
        downloads: count,
        project_type: label,
        versions,
        description: v.pipe(v.string(), v.maxLength(2048)),
      }),
    ),
    v.maxLength(pageSize),
  ),
});
const publisher = v.object({ id, username: label });
const release = v.object({
  id,
  project_id: id,
  author_id: id,
  name: label,
  version_number: label,
  status: label,
  version_type: v.picklist(['release', 'beta', 'alpha']),
  date_published: v.pipe(v.string(), v.isoTimestamp()),
  game_versions: versions,
  loaders: v.pipe(v.array(label), v.maxLength(32)),
  environment: v.optional(label),
  files: v.pipe(
    v.array(
      v.object({
        primary: v.boolean(),
        filename: label,
        size: count,
        url: v.pipe(v.string(), v.maxLength(4096)),
        hashes: v.object({ sha512, sha1: v.pipe(v.string(), v.regex(/^[a-f0-9]{40}$/iu)) }),
      }),
    ),
    v.maxLength(128),
    v.check((files) => files.filter((file) => file.primary).length <= 1),
  ),
  dependencies: v.pipe(
    v.array(
      v.object({
        project_id: v.nullish(id),
        version_id: v.nullish(id),
        file_name: v.nullish(label),
        dependency_type: v.picklist(['required', 'optional', 'incompatible', 'embedded']),
      }),
    ),
    v.maxLength(128),
  ),
});
type Release = v.InferOutput<typeof release>;
type Scope = Pick<MinecraftContentOnlinePreview, 'instanceId' | 'kind' | 'gameVersion' | 'loader' | 'loaderVersion'>;

function checked<T>(schema: v.GenericSchema<unknown, T>, data: unknown): T {
  const result = v.safeParse(schema, data);
  if (!result.success) throw new Error('Modrinth returned invalid pack metadata.');
  return result.output;
}

function pageOffset(cursor?: string) {
  if (cursor === undefined) return 0;
  if (!/^(?:0|[1-9][0-9]{0,3})$/u.test(cursor)) throw new Error('Invalid Modrinth page.');
  return Number(cursor);
}

function next(start: number, length: number, total: number) {
  const end = start + length;
  return length && end < Math.min(limit, total) ? String(end) : null;
}

function archiveUrl(value: string | URL) {
  const message = 'The ZIP must come from the official Modrinth CDN.';
  let url: URL;
  try {
    url = packDownloadUrl(value);
  } catch {
    throw new Error(message);
  }
  if (url.hostname !== 'cdn.modrinth.com') throw new Error(message);
  return url;
}

function preferred(item: Release, scope: Scope) {
  const file = item.files.find((f) => f.primary) ?? item.files[0];
  if (
    !file ||
    item.status !== 'listed' ||
    !item.game_versions.includes(scope.gameVersion) ||
    item.environment === 'server_only' ||
    item.environment === 'dedicated_server_only' ||
    !/\.zip$/iu.test(file.filename) ||
    file.size < 1 ||
    file.size > maxPackDownload
  )
    return;
  const view: MinecraftContentRelease = {
    id: item.id,
    title: item.name,
    version: item.version_number,
    channel: item.version_type,
    publishedAt: item.date_published,
    loaders: item.loaders,
    name: file.filename.replace(/\.zip$/iu, '.zip'),
    bytes: file.size,
  };
  return { file, view };
}

export class MinecraftContentCatalog {
  constructor(private readonly requests: ModrinthRequests) {}

  async search(
    scope: Scope,
    query: string,
    cursor: string | undefined,
    signal: AbortSignal,
  ): Promise<Page<MinecraftContentProject>> {
    const start = pageOffset(cursor);
    const url = new URL(modrinthApi + '/search');
    const term = query.trim().slice(0, 160);
    url.searchParams.set('query', term);
    if (!term) url.searchParams.set('index', 'downloads');
    const type = projectType[scope.kind];
    url.searchParams.set('facets', JSON.stringify([['project_type:' + type], ['versions:' + scope.gameVersion]]));
    url.searchParams.set('limit', String(pageSize));
    url.searchParams.set('offset', String(start));
    const page = checked(results, await this.requests.metadata(url, signal));
    signal.throwIfAborted();
    if (
      page.offset !== start ||
      page.hits.some((hit) => hit.project_type !== type || !hit.versions.includes(scope.gameVersion)) ||
      new Set(page.hits.map((hit) => hit.project_id)).size !== page.hits.length
    )
      throw new Error('Modrinth returned unexpected packs for this search.');
    return {
      items: page.hits.map((hit) => ({
        id: hit.project_id,
        title: hit.title,
        summary: hit.description,
        author: hit.author,
        downloads: hit.downloads,
      })),
      nextCursor: next(start, page.hits.length, page.total_hits),
    };
  }

  private async project(scope: Scope, projectId: string, signal: AbortSignal) {
    const url = new URL(modrinthApi + '/project/' + checked(id, projectId));
    const item = checked(project, await this.requests.metadata(url, signal));
    if (item.id !== projectId || item.project_type !== projectType[scope.kind] || item.status !== 'approved')
      throw new Error('This project is unavailable or belongs to a different pack type.');
    return item;
  }

  async versions(
    scope: Scope,
    projectId: string,
    cursor: string | undefined,
    signal: AbortSignal,
  ): Promise<Page<MinecraftContentRelease>> {
    const start = pageOffset(cursor);
    await this.project(scope, projectId, signal);
    const url = new URL(modrinthApi + '/project/' + projectId + '/version');
    url.searchParams.set('game_versions', JSON.stringify([scope.gameVersion]));
    url.searchParams.set('include_changelog', 'false');
    const all = checked(v.pipe(v.array(release), v.maxLength(4096)), await this.requests.metadata(url, signal));
    signal.throwIfAborted();
    if (all.some((item) => item.project_id !== projectId) || new Set(all.map((item) => item.id)).size !== all.length)
      throw new Error('Modrinth returned releases for a different project or duplicate release IDs.');
    const matches = all.flatMap((item) => {
      const selected = preferred(item, scope);
      return selected ? [selected.view] : [];
    });
    const items = matches.slice(start, start + pageSize);
    return { items, nextCursor: next(start, items.length, matches.length) };
  }

  async exact(scope: Scope, projectId: string, versionId: string, signal: AbortSignal) {
    const url = new URL(modrinthApi + '/version/' + checked(id, versionId));
    const { title } = await this.project(scope, projectId, signal);
    const item = checked(release, await this.requests.metadata(url, signal));
    const selected = preferred(item, scope);
    if (!selected || item.id !== versionId || item.project_id !== projectId)
      throw new Error('This release has no listed ZIP for the selected Minecraft version within the 512 MiB limit.');
    const { file, view } = selected;
    const source = archiveUrl(file.url);
    if (!source.pathname.startsWith('/data/' + projectId + '/versions/'))
      throw new Error('The ZIP address does not match this Modrinth project.');
    const author = checked(
      publisher,
      await this.requests.metadata(new URL(modrinthApi + '/user/' + item.author_id), signal),
    );
    signal.throwIfAborted();
    if (author.id !== item.author_id) throw new Error('Modrinth returned a different release publisher.');
    const preview: MinecraftContentOnlinePreview = {
      ...scope,
      projectId,
      projectTitle: title,
      release: view,
      publisher: author,
      sha512: file.hashes.sha512,
      destination: ['instances', scope.instanceId, 'game', scope.kind, view.name].join('/'),
      dependencies: item.dependencies.map((dep) => ({
        type: dep.dependency_type,
        projectId: dep.project_id ?? null,
        versionId: dep.version_id ?? null,
        fileName: dep.file_name ?? null,
      })),
    };
    const artifact: Artifact = {
      url: source.href,
      size: file.size,
      algorithm: 'sha512',
      digest: file.hashes.sha512,
      sha1: file.hashes.sha1,
    };
    return { preview, artifact };
  }

  async download(artifact: Artifact, target: string, signal: AbortSignal) {
    const approved = ((input, init) =>
      this.requests.fetch(archiveUrl(input instanceof Request ? input.url : input), init)) as typeof fetch;
    await downloadArtifact(approved, artifact, target, signal);
  }
}
