import {
  minecraftLoaderNames,
  type MinecraftLoader,
  type ModrinthProjectPage,
  type ModrinthVersion,
} from '@rezics/launcher-contract';
import * as v from 'valibot';
import { modrinthApi, type ModrinthRequests } from './modrinth-requests.ts';

const file = v.object({
  primary: v.boolean(),
  filename: v.string(),
  url: v.string(),
  size: v.pipe(v.number(), v.safeInteger()),
  hashes: v.object({ sha512: v.pipe(v.string(), v.regex(/^[a-fA-F0-9]{128}$/)) }),
});
const dependency = v.object({
  project_id: v.nullable(v.string()),
  version_id: v.nullable(v.string()),
  dependency_type: v.picklist(['required', 'optional', 'incompatible', 'embedded']),
});
const version = v.object({
  id: v.string(),
  project_id: v.string(),
  name: v.string(),
  version_number: v.string(),
  version_type: v.picklist(['release', 'beta', 'alpha']),
  game_versions: v.array(v.string()),
  loaders: v.array(v.string()),
  files: v.array(file),
  dependencies: v.array(dependency),
});
const pageSize = 25;
// Use the same provider search window as modpacks and resource packs.
const searchLimit = 10_000;
const count = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const matches = v.object({
  offset: count,
  total_hits: count,
  hits: v.pipe(
    v.array(v.object({ project_id: v.pipe(v.string(), v.minLength(1)), title: v.string(), description: v.string() })),
    v.maxLength(pageSize),
  ),
});

export type ModVersion = v.InferOutput<typeof version>;
export type MinecraftModTarget = { version: string; loader: Exclude<MinecraftLoader, 'vanilla'> };

function supports(candidate: ModVersion, target: MinecraftModTarget) {
  return candidate.game_versions.includes(target.version) && candidate.loaders.includes(target.loader);
}

export class Modrinth {
  constructor(private readonly requests: ModrinthRequests) {}

  async search(q: string, target: MinecraftModTarget, cursor?: string): Promise<ModrinthProjectPage> {
    if (cursor !== undefined && (typeof cursor !== 'string' || !/^(?:0|[1-9][0-9]{0,3})$/u.test(cursor))) {
      throw new Error('Invalid Modrinth page.');
    }
    const offset = Number(cursor ?? 0);
    const limit = Math.min(pageSize, searchLimit - offset);
    const url = new URL(`${modrinthApi}/search`);
    url.searchParams.set('query', q.trim().slice(0, 160));
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('offset', String(offset));
    url.searchParams.set(
      'facets',
      JSON.stringify([
        ['project_type:mod'],
        [`categories:${target.loader}`],
        [`versions:${target.version}`],
        ['client_side:required', 'client_side:optional'],
      ]),
    );
    const page = v.parse(matches, await this.requests.metadata(url));
    if (
      page.offset !== offset ||
      page.hits.length > limit ||
      new Set(page.hits.map((hit) => hit.project_id)).size !== page.hits.length
    )
      throw new Error('Modrinth returned unexpected projects for this page.');
    const items = page.hits.map(({ project_id, title, description }) => ({
      id: project_id,
      title,
      summary: description,
    }));
    const end = offset + items.length;
    const more = end < page.total_hits;
    const nextCursor = more && items.length && end < searchLimit ? String(end) : null;
    return { items, nextCursor, ...(more && !nextCursor && { truncated: true as const }) };
  }

  private async versions(projectId: string, target: MinecraftModTarget, signal?: AbortSignal) {
    const url = new URL(`${modrinthApi}/project/${encodeURIComponent(projectId)}/version`);
    url.searchParams.set('game_versions', JSON.stringify([target.version]));
    url.searchParams.set('loaders', JSON.stringify([target.loader]));
    return v
      .parse(v.array(version), await this.requests.metadata(url, signal))
      .filter((candidate) => candidate.project_id === projectId && supports(candidate, target));
  }

  async list(projectId: string, target: MinecraftModTarget): Promise<ModrinthVersion[]> {
    // The version endpoint returns one byte-bounded response. Keep its compatible summaries so
    // channel selection, numeric update comparisons and older builds all use the same evidence.
    return (await this.versions(projectId, target)).map((candidate) => ({
      id: candidate.id,
      projectId: candidate.project_id,
      version: candidate.version_number,
      title: candidate.name,
      channel: candidate.version_type,
    }));
  }

  async exact(versionId: string, target: MinecraftModTarget, signal?: AbortSignal): Promise<ModVersion> {
    const url = new URL(`${modrinthApi}/version/${encodeURIComponent(versionId)}`);
    const candidate = v.parse(version, await this.requests.metadata(url, signal));
    if (candidate.id !== versionId || !supports(candidate, target)) {
      throw new Error(
        `The Modrinth release does not support Minecraft ${target.version} with ${minecraftLoaderNames[target.loader]}.`,
      );
    }
    return candidate;
  }

  async compatible(projectId: string, target: MinecraftModTarget, signal?: AbortSignal): Promise<ModVersion> {
    const candidates = await this.versions(projectId, target, signal);
    const candidate = candidates.find((item) => item.version_type === 'release') ?? candidates[0];
    if (!candidate) throw new Error(`No compatible release was found for required Modrinth project ${projectId}.`);
    return candidate;
  }
}
