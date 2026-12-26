import { classifyArtifactSource, githubReleaseUrl, isGitHubRepository, type ArtifactSource } from './artifacts.ts';

export type GitHubReleaseInput =
  | { repository: string; tag: string; file?: string }
  | { repository: string; latest: true; file?: string }
  | { url: string };

export type PrivateTransport = (url: string, init: RequestInit) => Promise<Response>;
export type PrivateGitHubAccess = { kind: 'github-release'; repository: string; fetcher: PrivateTransport };

type Target = { repository: string; tag?: string; file?: string };
type Metadata = Record<string, unknown>;
type ReleaseSource = Extract<ArtifactSource, { kind: 'github-release' }>;
type FilePart = {
  property: { id: string };
  value: { type: 'value'; content: string | { amount: string; unit: string } };
};
type FileClaim = FilePart & { qualifiers: FilePart[]; references: { parts: FilePart[] }[] };

export type GitHubReleaseFile = {
  assetId: number;
  name: string;
  publisherLabel?: string;
  source: ReleaseSource;
  apiUrl: string;
  size: number;
  sha256?: string;
  contentType?: string;
  item: {
    type: 'schema:MediaObject';
    labels: { en: string };
    descriptions?: { und: string };
    statements: Record<string, FileClaim[]>;
  };
};

export type GitHubReleaseReview = {
  repository: string;
  repositoryId: number;
  releaseId: number;
  tag: string;
  prerelease: boolean;
  url: string;
  assets: GitHubReleaseFile[];
};

function record(value: unknown): value is Metadata {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function positiveId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function target(input: GitHubReleaseInput): Target {
  if ('url' in input) {
    const source = classifyArtifactSource(input.url);
    if (source?.kind !== 'github-release' || input.url.includes('?') || Object.keys(input).length !== 1)
      throw new Error('Supply only an exact GitHub Release asset URL.');
    return { repository: source.owner + '/' + source.repo, tag: source.tag, file: source.file };
  }
  const latest = 'latest' in input;
  if (
    (latest && (input.latest !== true || 'tag' in input)) ||
    (!latest && typeof input.tag !== 'string') ||
    !isGitHubRepository(input.repository)
  )
    throw new Error('Specify owner/repository with one exact tag or latest.');
  const [owner, repo] = input.repository.split('/');
  // Validate all user-provided components with the same grammar used for exact downloads.
  githubReleaseUrl({
    owner: owner!,
    repo: repo!,
    tag: latest ? 'v1' : input.tag,
    file: input.file === undefined ? 'asset' : input.file,
  });
  return {
    repository: input.repository,
    ...(!latest ? { tag: input.tag } : {}),
    ...(input.file !== undefined ? { file: input.file } : {}),
  };
}

const metadataLimit = 1024 * 1024;
async function metadata(url: string, fetcher: PrivateTransport, signal: AbortSignal): Promise<Metadata> {
  signal.throwIfAborted();
  let response: Response;
  try {
    response = await fetcher(url, {
      method: 'GET',
      credentials: 'omit',
      redirect: 'manual',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal,
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2026-03-10',
        'user-agent': 'REZICS-Catalogue',
      },
    });
  } catch {
    signal.throwIfAborted();
    throw new Error('GitHub release metadata is unavailable.');
  }
  if (
    response.status !== 200 ||
    response.redirected ||
    !response.body ||
    Number(response.headers.get('content-length')) > metadataLimit
  ) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0'))
      throw new Error('GitHub rate limit reached. Retry later.');
    if (response.status === 200) throw new Error('Expected a direct GitHub metadata response up to 1 MiB.');
    throw new Error('Could not read GitHub metadata (HTTP ' + response.status + ').');
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(metadataLimit);
  let filled = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const chunk = await reader.read().catch(() => {
        signal.throwIfAborted();
        throw new Error('GitHub metadata transfer failed.');
      });
      if (chunk.done) break;
      if (chunk.value.byteLength > metadataLimit - filled) throw new Error('GitHub metadata exceeds 1 MiB.');
      bytes.set(chunk.value, filled);
      filled += chunk.value.byteLength;
    }
    signal.throwIfAborted();
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  try {
    const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, filled)));
    if (record(data)) return data;
  } catch {
    // Keep response bodies out of diagnostics.
  }
  throw new Error('Expected a GitHub metadata object encoded as UTF-8 JSON.');
}

function part(id: string, content: FilePart['value']['content']): FilePart {
  return { property: { id }, value: { type: 'value', content } };
}

type UploadedAsset = Omit<GitHubReleaseFile, 'item'>;

function inspectAsset(data: Metadata, repository: string, tag: string): UploadedAsset {
  const { id: assetId, name, size, digest, content_type } = data;
  const source = classifyArtifactSource(data.browser_download_url);
  if (
    !positiveId(assetId) ||
    !positiveId(size) ||
    typeof name !== 'string' ||
    source?.kind !== 'github-release' ||
    source.url.length > 1500 ||
    source.url.includes('?') ||
    (source.owner + '/' + source.repo).toLowerCase() !== repository.toLowerCase() ||
    source.tag !== tag ||
    source.file !== name
  )
    throw new Error('The GitHub asset does not match its published file identity.');
  if (digest != null && (typeof digest !== 'string' || !/^sha256:[0-9a-f]{64}$/i.test(digest)))
    throw new Error('Unsupported or invalid GitHub asset digest.');
  const sha256 = typeof digest === 'string' ? digest.slice(7).toLowerCase() : undefined;
  const contentType =
    typeof content_type === 'string' &&
    content_type.length <= 128 &&
    /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(content_type)
      ? content_type
      : undefined;
  const apiUrl = 'https://api.github.com/repos/' + repository + '/releases/assets/' + assetId;
  const label = typeof data.label === 'string' ? data.label.trim() : '';
  return {
    assetId,
    name,
    ...(label && label.isWellFormed() && !/[\u0000-\u001f\u007f-\u009f]/u.test(label) ? { publisherLabel: label } : {}),
    size,
    source,
    apiUrl,
    ...(sha256 ? { sha256 } : {}),
    ...(contentType ? { contentType } : {}),
  };
}

function publicDraft(asset: UploadedAsset, releaseUrl: string): GitHubReleaseFile {
  const { assetId, name, publisherLabel, size, source, apiUrl, sha256, contentType } = asset;
  const statements: Record<string, FileClaim[]> = {};
  function claim(id: string, value: FilePart['value']['content'], qualifiers: FilePart[] = []) {
    statements[id] = [
      {
        ...part(id, value),
        qualifiers,
        references: [{ parts: [part('schema:url', releaseUrl), part('schema:url', apiUrl)] }],
      },
    ];
  }
  claim('schema:contentUrl', source.url);
  claim('wdt:P3575', { amount: '+' + size, unit: 'http://www.wikidata.org/entity/Q8799' });
  if (contentType) claim('schema:encodingFormat', contentType);
  if (sha256) claim('wdt:P4092', sha256, [part('rezics:hashAlgorithm', 'SHA-256')]);
  return {
    ...asset,
    item: {
      type: 'schema:MediaObject',
      labels: { en: name.length <= 250 ? name : 'GitHub release asset ' + assetId },
      // Never truncate a publisher's qualification or guess the language of a build description.
      ...(publisherLabel && publisherLabel !== name && publisherLabel.length <= 250
        ? { descriptions: { und: publisherLabel } }
        : {}),
      statements,
    },
  };
}

/** Resolve one public release to a reviewable snapshot. Only GitHub API metadata is requested. */
export async function readGitHubRelease(
  input: GitHubReleaseInput,
  options: { fetcher?: typeof fetch; signal?: AbortSignal } = {},
): Promise<GitHubReleaseReview> {
  const review = await readRelease(target(input), false, options.fetcher ?? fetch, options.signal);
  return { ...review, assets: review.assets.map((asset) => publicDraft(asset, review.url)) };
}

/** Keep private IDs local. Only the public reader prepares Catalogue statements. */
export async function readPrivateGitHubRelease(
  input: { repository: string; tag: string; file?: string },
  options: { access: PrivateGitHubAccess; signal?: AbortSignal },
) {
  const { repository, tag, file } = input;
  const { access, signal } = options;
  if (
    'latest' in input ||
    'url' in input ||
    access.kind !== 'github-release' ||
    typeof access.fetcher !== 'function' ||
    !isGitHubRepository(access.repository) ||
    !isGitHubRepository(repository) ||
    repository.toLowerCase() !== access.repository.toLowerCase()
  )
    throw new Error('Choose a tagged release in the approved GitHub repository.');
  const request = target({ repository, tag, ...(file === undefined ? {} : { file }) });
  const review = await readRelease(request, true, access.fetcher, signal);
  const pin = { repository: review.repository, repositoryId: review.repositoryId, tag, releaseId: review.releaseId };
  const assets = review.assets.map(({ assetId, name, size, sha256, contentType }) => ({
    kind: 'github-release' as const,
    ...pin,
    assetId,
    name,
    size,
    sha256,
    contentType,
  }));
  return { ...pin, prerelease: review.prerelease, assets };
}

async function readRelease(request: Target, isPrivate: boolean, fetcher: PrivateTransport, cancellation?: AbortSignal) {
  const timeout = AbortSignal.timeout(30_000);
  const signal = cancellation ? AbortSignal.any([timeout, cancellation]) : timeout;
  const api = 'https://api.github.com/repos/' + request.repository;
  const project = await metadata(api, fetcher, signal);
  const { id: repositoryId, full_name: repository } = project;
  if (
    project.private !== isPrivate ||
    !positiveId(repositoryId) ||
    typeof repository !== 'string' ||
    repository.toLowerCase() !== request.repository.toLowerCase()
  )
    throw new Error(
      isPrivate ? 'Expected the named private GitHub repository.' : 'Expected the named public GitHub repository.',
    );
  const selector = request.tag === undefined ? 'latest' : 'tags/' + encodeURIComponent(request.tag);
  const release = await metadata(api + '/releases/' + selector, fetcher, signal);
  const { id: releaseId, tag_name: tag, assets: rows, prerelease } = release;
  if (
    !positiveId(releaseId) ||
    release.draft !== false ||
    typeof prerelease !== 'boolean' ||
    typeof tag !== 'string' ||
    (request.tag === undefined ? prerelease : tag !== request.tag) ||
    !Array.isArray(rows) ||
    rows.length > 1024
  )
    throw new Error('Expected the selected published GitHub release with at most 1,024 assets.');
  const [owner, repo] = repository.split('/');
  githubReleaseUrl({ owner: owner!, repo: repo!, tag, file: request.file ?? 'asset' });
  const url = 'https://github.com/' + repository + '/releases/tag/' + encodeURIComponent(tag);
  const ids = new Set<number>();
  const names = new Set<string>();
  const assets: UploadedAsset[] = [];
  for (const row of rows) {
    if (!record(row) || typeof row.name !== 'string' || typeof row.state !== 'string')
      throw new Error('Invalid GitHub release asset metadata.');
    if (row.state !== 'uploaded' || (!isPrivate && request.file !== undefined && request.file !== row.name)) continue;
    if (names.has(row.name) || (positiveId(row.id) && ids.has(row.id)))
      throw new Error('Ambiguous GitHub asset identity.');
    if (positiveId(row.id)) ids.add(row.id);
    names.add(row.name);
    if (request.file === undefined || request.file === row.name) assets.push(inspectAsset(row, repository, tag));
  }
  if (request.file !== undefined && !assets.length)
    throw new Error('The exact file is absent from this GitHub release.');
  return { repository, repositoryId, releaseId, tag, prerelease, url, assets };
}
