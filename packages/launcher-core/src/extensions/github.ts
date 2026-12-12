import {
  type ExtensionManifest,
  type GitHubExtensionSource,
  maxExtensionBytes,
  validateExtensionManifest,
} from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import * as v from 'valibot';
import { gitHubRateLimitMessage } from './github-rate-limit.ts';

const repositoryName = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/(?!\.{1,2}$)[a-zA-Z0-9_.-]{1,100}$/u;
const releaseTag = /^v?(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/u;
const assetName = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,191}\.rezext$/u;
const sha256 = /^[a-f0-9]{64}$/u;
const id = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
const repository = v.pipe(v.string(), v.regex(repositoryName));
const tag = v.pipe(v.string(), v.regex(releaseTag));
const sourceSchema = v.strictObject({
  kind: v.literal('github'),
  repository,
  repositoryId: id,
  tag,
  releaseId: id,
  asset: v.pipe(v.string(), v.regex(assetName)),
  assetId: id,
  sha256: v.pipe(v.string(), v.regex(sha256)),
  url: v.string(),
});

const projectSchema = v.object({ id, full_name: repository, private: v.literal(false) });
const releaseSchema = v.object({
  id,
  tag_name: tag,
  draft: v.literal(false),
  prerelease: v.literal(false),
  assets: v.array(
    v.object({
      id,
      name: v.string(),
      state: v.string(),
      size: v.number(),
      digest: v.nullish(v.string()),
      browser_download_url: v.string(),
    }),
  ),
});

function downloadUrl(repository: string, tag: string, asset: string) {
  return `https://github.com/${repository}/releases/download/${tag}/${asset}`;
}

export function isGitHubExtensionSource(value: unknown): value is GitHubExtensionSource {
  return v.is(sourceSchema, value) && value.url === downloadUrl(value.repository, value.tag, value.asset);
}

export function assertGitHubExtensionUpdate(previous: GitHubExtensionSource, next: GitHubExtensionSource) {
  if (
    previous.repository.toLowerCase() !== next.repository.toLowerCase() ||
    previous.repositoryId !== next.repositoryId
  ) {
    throw new Error('The extension belongs to a different GitHub repository.');
  }
  if (
    previous.tag === next.tag &&
    (previous.releaseId !== next.releaseId ||
      previous.assetId !== next.assetId ||
      previous.sha256 !== next.sha256 ||
      previous.asset !== next.asset)
  ) {
    throw new Error('The installed GitHub release has changed. Use a new version tag.');
  }
}

function parseRequest(url: string) {
  const invalid = new Error('Enter a public GitHub repository, stable release tag or .rezext download URL.');
  if (typeof url !== 'string' || url.length > 512 || !url.startsWith('https://github.com/')) throw invalid;
  const [owner, repo, section, route, part, file, ...extra] = url
    .slice('https://github.com/'.length)
    .replace(/\/$/u, '')
    .split('/');
  const repository = `${owner}/${repo}`;
  if (!repo || !repositoryName.test(repository) || extra.length || (section !== undefined && section !== 'releases'))
    throw invalid;
  if ((route === undefined || route === 'latest') && part === undefined) return { repository };
  if (route === 'tag' && part && releaseTag.test(part) && file === undefined) return { repository, tag: part };
  if (file && assetName.test(file)) {
    if (route === 'download' && part && releaseTag.test(part)) return { repository, tag: part, asset: file };
    if (route === 'latest' && part === 'download') return { repository, asset: file };
  }
  throw invalid;
}

const cdnHosts = new Set(['release-assets.githubusercontent.com', 'objects.githubusercontent.com']);
function isAssetRedirect(location: string) {
  if (location.length > 8192 || !/^https:\/\/[^\s\\#@]+$/u.test(location)) return false;
  const url = URL.parse(location);
  return url !== null && cdnHosts.has(url.hostname) && !url.port && !url.username && !url.password;
}

class GitHubError extends Error {}

/** Keep signed CDN URLs and upstream response text out of errors and receipts. */
async function read(fetcher: typeof fetch, url: string, signal: AbortSignal, assetSize?: number): Promise<Uint8Array> {
  try {
    const limit = assetSize ?? 1024 * 1024;
    const headers = {
      accept: assetSize === undefined ? 'application/vnd.github+json' : 'application/octet-stream',
      'user-agent': 'REZICS-Launcher',
      'x-github-api-version': '2026-03-10',
    };
    const options = { credentials: 'omit', redirect: 'manual', cache: 'no-store', signal } as const;
    signal.throwIfAborted();
    let response = await fetcher(url, { ...options, headers });
    if (assetSize !== undefined && response.status === 302) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location || !isAssetRedirect(location))
        throw new GitHubError('GitHub returned an unsupported asset redirect.');
      signal.throwIfAborted();
      response = await fetcher(location, options);
    }
    if (response.status !== 200 || !response.body || Number(response.headers.get('content-length')) > limit) {
      await response.body?.cancel();
      if (response.status === 200) throw new GitHubError('The GitHub response is empty or exceeds its size limit.');
      const limited = gitHubRateLimitMessage(response, 'release requests');
      if (limited) throw new GitHubError(limited);
      if (response.status === 403) throw new GitHubError('GitHub denied access to this release (HTTP 403).');
      if (response.status === 404)
        throw new GitHubError(
          'GitHub could not find the public repository, release or asset (HTTP 404). Check the URL.',
        );
      throw new GitHubError(`GitHub could not provide the public release (HTTP ${response.status}).`);
    }
    const bytes = new Uint8Array(limit);
    let length = 0;
    for await (const chunk of response.body) {
      signal.throwIfAborted();
      if (chunk.byteLength > limit - length) throw new GitHubError('The GitHub response exceeds its size limit.');
      bytes.set(chunk, length);
      length += chunk.byteLength;
    }
    signal.throwIfAborted();
    return bytes.subarray(0, length);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof GitHubError) throw error;
    throw new Error('GitHub could not be reached. Check your connection and retry.');
  }
}

function json(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('GitHub returned invalid UTF-8 JSON.');
  }
}

type GitHubOptions = {
  previous?: GitHubExtensionSource;
  sha256?: string;
  signal?: AbortSignal;
  fetch?: typeof fetch;
};

export async function fetchGitHubExtension(
  url: string,
  options: GitHubOptions = {},
): Promise<{ manifest: ExtensionManifest; source: GitHubExtensionSource; bytes: Uint8Array }> {
  const request = parseRequest(url);
  const previous = options.previous;
  if (
    options.sha256 !== undefined &&
    (typeof options.sha256 !== 'string' || !sha256.test(options.sha256.toLowerCase()))
  ) {
    throw new Error('Supply a 64-digit SHA-256 digest.');
  }
  const pin = options.sha256?.toLowerCase();
  if (previous && previous.repository.toLowerCase() !== request.repository.toLowerCase()) {
    throw new Error('The extension belongs to a different GitHub repository.');
  }
  const fetcher = options.fetch ?? fetch;
  const timeout = AbortSignal.timeout(30_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const api = `https://api.github.com/repos/${request.repository}`;
  const ref = request.tag ? `tags/${request.tag}` : 'latest';
  const release = v.safeParse(releaseSchema, json(await read(fetcher, `${api}/releases/${ref}`, signal)));
  if (!release.success || (request.tag && request.tag !== release.output.tag_name)) {
    throw new Error('Expected a published GitHub release tagged with the extension version.');
  }
  const { tag_name: tag, assets } = release.output;
  const extensions = assets.filter(({ name }) => name.endsWith('.rezext'));
  // An explicit download is exact. Installed names only disambiguate releases with several extensions.
  const selected = request.asset ?? (extensions.length > 1 ? previous?.asset : undefined);
  const candidates = selected ? extensions.filter(({ name }) => name === selected) : extensions;
  const [asset] = candidates;
  if (!asset || candidates.length !== 1)
    throw new Error('Choose a release with one .rezext asset or paste its exact download URL.');
  if (
    asset.state !== 'uploaded' ||
    !assetName.test(asset.name) ||
    !Number.isSafeInteger(asset.size) ||
    asset.size < 1 ||
    asset.size > maxExtensionBytes
  ) {
    throw new Error('The GitHub extension has an invalid name, upload state or size.');
  }
  const digest = asset.digest == null ? pin : /^sha256:([a-f0-9]{64})$/iu.exec(asset.digest)?.[1]?.toLowerCase();
  if (!digest || (pin && pin !== digest)) throw new Error('A matching GitHub asset SHA-256 digest is required.');

  const project = v.safeParse(projectSchema, json(await read(fetcher, api, signal)));
  if (!project.success || project.output.full_name.toLowerCase() !== request.repository.toLowerCase()) {
    throw new Error('Expected the selected public GitHub repository.');
  }
  const repository = project.output.full_name;
  const source: GitHubExtensionSource = {
    kind: 'github',
    repository,
    repositoryId: project.output.id,
    tag,
    releaseId: release.output.id,
    asset: asset.name,
    assetId: asset.id,
    sha256: digest,
    url: downloadUrl(repository, tag, asset.name),
  };
  if (asset.browser_download_url !== source.url) throw new Error('GitHub returned an asset for a different release.');
  if (previous) assertGitHubExtensionUpdate(previous, source);

  const bytes = await read(fetcher, `${api}/releases/assets/${asset.id}`, signal, asset.size);
  if (bytes.length !== asset.size || createHash('sha256').update(bytes).digest('hex') !== digest) {
    throw new Error('The GitHub extension differs from its published size or SHA-256 digest.');
  }
  const manifest = validateExtensionManifest(json(bytes));
  if (manifest.version !== tag.replace(/^v/u, ''))
    throw new Error('The extension version does not match its GitHub release tag.');
  return { manifest, source, bytes };
}
