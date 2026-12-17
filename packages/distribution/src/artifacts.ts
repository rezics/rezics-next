/** The byte identity belongs to the file. Locations are ordered delivery choices for those exact bytes. */
export type PublishedArtifact = {
  url: string;
  mirrors?: string[] | undefined;
  size: number;
  sha256: string;
};
export type GitHubReleaseAsset = { owner: string; repo: string; tag: string; file: string };
export type ArtifactSource =
  | ({ kind: 'github-release'; url: string } & GitHubReleaseAsset)
  | { kind: 'https'; url: string };
export const maxArtifactMirrors = 4;
const githubAssetHosts = new Set(['release-assets.githubusercontent.com', 'objects.githubusercontent.com']);
const forbidden = /[\\\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;

/** A public link is a location, never a grant. This syntax check does not perform DNS resolution. */
function publicUrl(input: unknown, maxLength: number): URL | undefined {
  if (
    typeof input !== 'string' ||
    input.length > maxLength ||
    !/^https:\/\/[^/?#@]+(?:[/?]|$)/u.test(input) ||
    forbidden.test(input) ||
    /[\s#]/u.test(input)
  )
    return;
  try {
    const url = new URL(input);
    const host = url.hostname;
    if (
      !host.includes('.') ||
      host.endsWith('.') ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('[') ||
      /^\d+(?:\.\d+){3}$/u.test(host) ||
      url.username ||
      url.password
    )
      return;
    return url;
  } catch {
    return;
  }
}

function validRepositoryParts(owner: string, repo: string) {
  return (
    typeof owner === 'string' &&
    /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/u.test(owner) &&
    typeof repo === 'string' &&
    /^(?!\.{1,2}$)[a-zA-Z0-9_.-]{1,100}$/u.test(repo)
  );
}

export function isGitHubRepository(input: unknown): input is string {
  if (typeof input !== 'string') return false;
  const [owner, repo, extra] = input.split('/');
  return extra === undefined && validRepositoryParts(owner!, repo!);
}

function validGitHubAsset({ owner, repo, tag, file }: GitHubReleaseAsset) {
  return (
    validRepositoryParts(owner, repo) &&
    [tag, file].every(
      (value) =>
        typeof value === 'string' &&
        value.length > 0 &&
        value.length <= 255 &&
        !forbidden.test(value) &&
        value === value.trim() &&
        value.split('/').every((part) => part && part !== '.' && part !== '..'),
    ) &&
    !file.includes('/') &&
    !/\s/u.test(tag)
  );
}

/** Construct an exact release asset link. A branch, a repository and a latest-release page are not exact files. */
export function githubReleaseUrl(asset: GitHubReleaseAsset): string {
  if (!validGitHubAsset(asset)) throw new Error('Invalid GitHub release asset.');
  const { owner, repo, tag, file } = asset;
  const url =
    'https://github.com/' +
    owner +
    '/' +
    repo +
    '/releases/download/' +
    encodeURIComponent(tag) +
    '/' +
    encodeURIComponent(file);
  if (url.length > 2048) throw new Error('The GitHub release URL is too long.');
  return url;
}

export function classifyArtifactSource(input: unknown): ArtifactSource | undefined {
  const url = publicUrl(input, 2048);
  if (!url || typeof input !== 'string') return;
  if (url.hostname !== 'github.com') return { kind: 'https', url: input };
  if (url.port) return;
  const parts = url.pathname.split('/');
  if (parts.length !== 7 || parts[3] !== 'releases' || parts[4] !== 'download') return;
  try {
    const asset = {
      owner: parts[1]!,
      repo: parts[2]!,
      tag: decodeURIComponent(parts[5]!),
      file: decodeURIComponent(parts[6]!),
    };
    if (validGitHubAsset(asset)) return { kind: 'github-release', url: input, ...asset };
  } catch {
    return;
  }
}

function checkIdentity(artifact: Pick<PublishedArtifact, 'size' | 'sha256'>) {
  if (
    !Number.isSafeInteger(artifact.size) ||
    artifact.size < 1 ||
    typeof artifact.sha256 !== 'string' ||
    !/^[a-f\d]{64}$/iu.test(artifact.sha256)
  )
    throw new Error('Expected a positive byte size and a SHA-256 digest.');
}

export function artifactSources(artifact: PublishedArtifact): ArtifactSource[] {
  checkIdentity(artifact);
  const { mirrors } = artifact;
  if (mirrors !== undefined && (!Array.isArray(mirrors) || mirrors.length < 1 || mirrors.length > maxArtifactMirrors))
    throw new Error('Supply one to four alternative artifact locations.');
  const urls = new Set<string>();
  return [artifact.url, ...(mirrors ?? [])].map((input) => {
    const source = classifyArtifactSource(input);
    if (!source) throw new Error('Use public HTTPS file URLs without credentials or fragments.');
    const key = new URL(source.url).href;
    if (urls.has(key)) throw new Error('Artifact locations must be distinct.');
    urls.add(key);
    return source;
  });
}

/** Group only explicit size and digest matches, never by filename, format, tag or host. Preserve input order. */
export function groupArtifacts(
  locations: readonly Pick<PublishedArtifact, 'url' | 'size' | 'sha256'>[],
): PublishedArtifact[] {
  const groups = new Map<string, PublishedArtifact>();
  const known = new Map<string, string>();
  for (const location of locations) {
    checkIdentity(location);
    const { url, size } = location;
    if (!classifyArtifactSource(url)) throw new Error('Invalid artifact location.');
    const sha256 = location.sha256.toLowerCase();
    const group = groups.get(sha256);
    if (group && group.size !== size) throw new Error('One digest has conflicting sizes.');
    const key = new URL(url).href;
    const previous = known.get(key);
    if (previous && previous !== sha256) throw new Error('One URL has conflicting digests.');
    if (previous) continue;
    known.set(key, sha256);
    if (!group) groups.set(sha256, { url, size, sha256 });
    else {
      const mirrors = (group.mirrors ??= []);
      if (mirrors.length === maxArtifactMirrors) throw new Error('Too many distinct mirrors for one artifact.');
      mirrors.push(url);
    }
  }
  return [...groups.values()];
}

export type ArtifactRequest = { signal?: AbortSignal | undefined; fetcher?: typeof fetch | undefined };

/** Keep signed redirect destinations private. Only a successful response body reaches the local verifier. */
async function openStream(source: ArtifactSource, fetcher: typeof fetch, signal: AbortSignal) {
  let url = new URL(source.url);
  for (let hop = 0; hop < 6; hop++) {
    signal.throwIfAborted();
    const response = await fetcher(url, {
      redirect: 'manual',
      signal,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    if (response.status === 200 && response.body && !response.redirected) return response.body;
    await response.body?.cancel();
    const location = response.headers.get('location');
    if (
      response.redirected ||
      ![301, 302, 303, 307, 308].includes(response.status) ||
      !location ||
      location.length > 8192 ||
      forbidden.test(location) ||
      /[\s#]/u.test(location)
    )
      break;
    const next = publicUrl(new URL(location, url).href, 8192);
    if (!next) break;
    if (source.kind === 'github-release') {
      if (next.port || !githubAssetHosts.has(next.hostname)) break;
    } else if (next.origin !== url.origin) break;
    url = next;
  }
  throw new Error('The artifact source did not return a file.');
}

/** Verifiers signal a content mismatch with this error. Local staging failures never trigger another request. */
export class ArtifactVerificationError extends Error {}

/** Consumer must finish verifying each attempt before returning. It owns any temporary output across retries. */
export async function consumeArtifact<T>(
  artifact: PublishedArtifact,
  options: ArtifactRequest,
  verify: (chunks: AsyncIterable<Uint8Array>, signal: AbortSignal, source: ArtifactSource) => Promise<T>,
) {
  const sources = artifactSources(artifact);
  const size = artifact.size;
  const timeout = AbortSignal.timeout(300_000);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  let failure = new ArtifactVerificationError('Artifact download failed.');
  for (const source of sources) {
    signal.throwIfAborted();
    // A stalled mirror yields to the next one, but a large active download keeps the shared deadline.
    const stalled = new AbortController();
    const attempt = AbortSignal.any([signal, stalled.signal]);
    let idle: ReturnType<typeof setTimeout> | undefined;
    function waitForData() {
      if (sources.length > 1) idle = setTimeout(() => stalled.abort(), 30_000);
    }
    waitForData();
    const body = await openStream(source, options.fetcher ?? fetch, attempt).catch(() => undefined);
    clearTimeout(idle);
    if (!body) continue;
    if (attempt.aborted) {
      await body.cancel().catch(() => {});
      continue;
    }
    const reader = body.getReader();
    let complete = false;
    async function* chunks() {
      let total = 0;
      while (true) {
        attempt.throwIfAborted();
        waitForData();
        const next = await reader.read().catch(() => {
          throw new ArtifactVerificationError('The artifact transfer failed.');
        });
        clearTimeout(idle);
        if (next.done) break;
        total += next.value.byteLength;
        if (total > size) throw new ArtifactVerificationError('The artifact is larger than the published size.');
        yield next.value;
      }
      if (total !== size)
        throw new ArtifactVerificationError('The artifact does not match the published size and digest.');
      complete = true;
    }
    try {
      const result = await verify(chunks(), attempt, source);
      attempt.throwIfAborted();
      if (!complete) throw new Error('The verifier did not consume the complete file.');
      return result;
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof ArtifactVerificationError) failure = error;
      else if (!attempt.aborted) throw error;
    } finally {
      clearTimeout(idle);
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
  signal.throwIfAborted();
  throw failure;
}

export async function downloadVerifiedBytes(
  artifact: PublishedArtifact,
  options: ArtifactRequest & { maxBytes?: number } = {},
) {
  const { size, sha256 } = artifact;
  const max = options.maxBytes ?? 32 * 1024 ** 2;
  if (!Number.isSafeInteger(max) || max < 1 || max > 256 * 1024 ** 2 || size > max)
    throw new Error('Artifact exceeds the in-memory download limit.');
  return consumeArtifact(artifact, options, async (chunks, signal, source) => {
    const bytes = new Uint8Array(size);
    let used = 0;
    for await (const chunk of chunks) {
      bytes.set(chunk, used);
      used += chunk.byteLength;
    }
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    signal.throwIfAborted();
    const hex = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
    if (hex !== sha256.toLowerCase())
      throw new ArtifactVerificationError('The artifact does not match the published size and digest.');
    return { bytes, source };
  });
}
