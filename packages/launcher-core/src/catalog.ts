import { artifactSources, maxArtifactMirrors, type PublishedArtifact } from '@rezics/distribution/artifacts';
import {
  nativeSaveDirectory,
  nativeSaveFormat,
  openSourceLicenses,
  gameChannels,
  type GameChannel,
  type CatalogPackage,
  type CatalogRelease,
  type LauncherReleaseActivation,
  type PackageKind,
  type Page,
  type ReleaseRef,
} from '@rezics/launcher-contract';
import * as v from 'valibot';

const packageId = v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9-]{0,62}\.[a-z0-9][a-z0-9._-]{0,95}$/u));
const releaseId = v.pipe(v.string(), v.regex(/^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,127}$/u));
export const releaseRef = v.object({ packageId, releaseId });
const url = v.pipe(v.string(), v.url());
const identifier = v.object({
  id: packageId,
  kind: v.picklist(['overlay-panel', 'minecraft-mod', 'native-game']),
  publisher: v.string(),
  title: v.string(),
  summary: v.string(),
  subjectId: v.exactOptional(v.string()),
});
const releaseIdentity = { id: releaseId, packageId, version: v.string() };
function validSources(artifact: PublishedArtifact) {
  try {
    artifactSources(artifact);
    return true;
  } catch {
    return false;
  }
}
const artifact = {
  url,
  mirrors: v.exactOptional(v.pipe(v.array(url), v.minLength(1), v.maxLength(maxArtifactMirrors))),
  size: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
  sha256: v.pipe(v.string(), v.regex(/^[a-fA-F0-9]{64}$/u)),
};
const addonRelease = v.object({
  ...releaseIdentity,
  compatibility: v.variant('kind', [
    v.object({ kind: v.literal('overlay-panel'), launcherRange: v.string() }),
    v.object({
      kind: v.literal('minecraft-mod'),
      gameVersion: v.string(),
      loader: v.literal('fabric'),
      workshop: v.exactOptional(
        v.strictObject({
          license: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
          changes: v.pipe(v.string(), v.minLength(1), v.maxLength(2048)),
        }),
      ),
    }),
  ]),
  artifact: v.pipe(v.object(artifact), v.check(validSources)),
  requires: v.pipe(v.array(releaseRef), v.maxLength(64)),
});
const nativeDownload = {
  ...artifact,
  url: v.pipe(url, v.maxLength(2048), v.regex(/^https:\/\/[^\s\x00-\x1f\x7f]+(?![\s\S])/u)),
  sha256: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}(?![\s\S])/u)),
};
export const openSourceArtifactSchema = v.strictObject({
  ...nativeDownload,
  payload: v.exactOptional(v.pipe(v.strictObject(nativeDownload), v.check(validSources))),
  platform: v.picklist(['linux', 'win32']),
  arch: v.picklist(['x64', 'arm64']),
  saves: v.exactOptional(
    v.strictObject({
      directory: v.pipe(v.string(), v.regex(nativeSaveDirectory)),
      format: v.pipe(v.string(), v.regex(nativeSaveFormat)),
      portable: v.boolean(),
    }),
  ),
});
export const openSourceArtifactIdentitySchema = v.strictObject({
  platform: openSourceArtifactSchema.entries.platform,
  arch: openSourceArtifactSchema.entries.arch,
  size: openSourceArtifactSchema.entries.size,
  sha256: openSourceArtifactSchema.entries.sha256,
  payload: v.exactOptional(v.strictObject({ size: nativeDownload.size, sha256: nativeDownload.sha256 })),
});
const activationProof = v.strictObject({
  version: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  artifacts: v.pipe(
    v.array(openSourceArtifactIdentitySchema),
    v.minLength(1),
    v.maxLength(4),
    v.check((builds) => new Set(builds.map(({ platform, arch }) => `${platform}:${arch}`)).size === builds.length),
  ),
});
const openSourceRelease = v.strictObject({
  ...releaseIdentity,
  channel: v.exactOptional(v.picklist(gameChannels)),
  changes: v.exactOptional(v.pipe(v.string(), v.maxLength(2048))),
  compatibility: v.strictObject({ kind: v.literal('native-game') }),
  provenance: v.strictObject({
    repository: v.pipe(
      v.string(),
      v.regex(
        /^https:\/\/github\.com\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/(?![.]{1,2}(?![\s\S]))(?![^/]*[.]git(?![\s\S]))[A-Za-z0-9_.-]{1,100}(?![\s\S])/u,
      ),
    ),
    commit: v.pipe(v.string(), v.regex(/^[a-f0-9]{40}(?![\s\S])/u)),
    license: v.picklist(openSourceLicenses),
  }),
  artifacts: v.pipe(
    v.array(
      v.pipe(
        openSourceArtifactSchema,
        v.check((build) => validSources(build)),
      ),
    ),
    v.minLength(1),
    v.maxLength(4),
    v.check((builds) => new Set(builds.map(({ platform, arch }) => `${platform}:${arch}`)).size === builds.length),
  ),
  requires: v.tuple([]),
});
const release = v.union([addonRelease, openSourceRelease]);
const packagePage = v.object({ items: v.array(identifier), nextCursor: v.nullable(v.string()) });
const releasePage = v.object({ items: v.array(release), nextCursor: v.nullable(v.string()) });

export class CatalogRequestError extends Error {
  constructor(readonly status: number) {
    super(`Catalog request failed (${status}).`);
  }
}

/** Bound remote metadata without buffering a potentially unbounded response. */
export async function getJson(
  fetcher: typeof fetch,
  url: URL,
  cancellation?: AbortSignal,
  body?: unknown,
): Promise<unknown> {
  const timeout = AbortSignal.timeout(20_000);
  const response = await fetcher(url, {
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body), cache: 'no-store' as const }),
    headers: {
      accept: 'application/json',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    signal: cancellation ? AbortSignal.any([cancellation, timeout]) : timeout,
    redirect: 'error',
  });
  return readCatalogResponse(response);
}

export async function readCatalogResponse(response: Response): Promise<unknown> {
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new CatalogRequestError(response.status);
  }
  let bytes = 0;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let json = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 5_242_880) throw new Error('The catalog response is too large.');
      json += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(json + decoder.decode());
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export class Catalog {
  private readonly base: string;

  constructor(
    endpoint: string,
    private readonly fetcher = fetch,
  ) {
    const url = new URL(endpoint);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error('Invalid REZICS catalog origin.');
    }
    const path = url.pathname.replace(/\/+$/, '');
    url.pathname = `${path.endsWith('/v1') ? path : `${path}/v1`}/launcher/packages`;
    this.base = url.href;
  }

  async list(kind: PackageKind, q?: string, cursor?: string): Promise<Page<CatalogPackage>> {
    const url = new URL(this.base);
    url.searchParams.set('kind', kind);
    if (q?.trim()) url.searchParams.set('q', q.trim());
    if (cursor) url.searchParams.set('cursor', cursor);
    return v.parse(packagePage, await getJson(this.fetcher, url));
  }

  private packageUrl(id: string, tail = '') {
    return new URL(`${this.base}/${encodeURIComponent(v.parse(packageId, id))}${tail}`);
  }

  async package(packageId: string, signal?: AbortSignal): Promise<CatalogPackage> {
    const found = v.parse(identifier, await getJson(this.fetcher, this.packageUrl(packageId), signal));
    if (found.id !== packageId) throw new Error('The catalog returned a different package.');
    return found;
  }

  async releases(packageId: string, cursor?: string, signal?: AbortSignal): Promise<Page<CatalogRelease>> {
    const url = this.packageUrl(packageId, '/releases');
    if (cursor) url.searchParams.set('cursor', cursor);
    return v.parse(releasePage, await getJson(this.fetcher, url, signal));
  }

  async channel(id: string, channel: GameChannel, signal: AbortSignal) {
    const url = this.packageUrl(id, '/channels/' + v.parse(v.picklist(gameChannels), channel));
    const notes = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
    return v.parse(
      v.object({
        packageId: v.literal(id),
        releaseId,
        channel: v.literal(channel),
        previousReleaseId: v.exactOptional(releaseId),
        previousCompatibilityNotes: v.exactOptional(notes),
        rollout: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100)),
        paused: v.boolean(),
        compatibilityNotes: notes,
      }),
      await getJson(this.fetcher, url, signal),
    );
  }

  async exact(ref: ReleaseRef, signal?: AbortSignal): Promise<CatalogRelease> {
    const path = `/releases/${encodeURIComponent(v.parse(releaseId, ref.releaseId))}`;
    const found = v.parse(release, await getJson(this.fetcher, this.packageUrl(ref.packageId, path), signal));
    if (found.id !== ref.releaseId || found.packageId !== ref.packageId) {
      throw new Error('The catalog returned a different release.');
    }
    return found;
  }

  async releaseActivation(activation: LauncherReleaseActivation, signal?: AbortSignal) {
    const url = new URL('handoff/resolve', this.base);
    try {
      const { subjectId, packageId, releaseId, ticket } = activation;
      return v.parse(
        activationProof,
        await getJson(this.fetcher, url, signal, { subjectId, packageId, releaseId, ticket }),
      );
    } catch (error) {
      if (error instanceof CatalogRequestError && [400, 401, 403, 404].includes(error.status)) {
        throw new Error('This REZICS Library link is invalid or expired. Prepare a new link on the release page.');
      }
      throw error;
    }
  }
}
