import {
  ArtifactVerificationError,
  artifactSources,
  classifyArtifactSource,
  downloadVerifiedBytes,
  githubReleaseUrl,
  isGitHubRepository,
} from './artifacts.ts';
import type { PublishedArtifact } from './published-artifact.ts';
import { readPrivateGitHubRelease, type PrivateGitHubAccess, type PrivateTransport } from './github.ts';

export { readPrivateGitHubRelease, type PrivateGitHubAccess, type PrivateTransport };

type RepositoryFile = { commit: string; path: string };
type DirectFile =
  | { kind: 'https'; url: string }
  | ({ kind: 'github-file'; repository: string } & RepositoryFile)
  | ({ kind: 'gitlab-file'; projectId: number } & RepositoryFile);
type ReleaseFile = {
  kind: 'github-release';
  repository: string;
  repositoryId: number;
  tag: string;
  releaseId: number;
  assetId: number;
  name: string;
};

export type PrivateFile = (DirectFile | ReleaseFile) & { size: number; sha256: string };
/** Always supply this binding from local approval, independently of any publisher-provided descriptor. */
export type PrivateAccess = PrivateGitHubAccess | (DirectFile & { fetcher: PrivateTransport });
export type PrivateRequest = {
  access: PrivateAccess;
  anonymousFetcher?: PrivateTransport;
  publicFallback?: PublishedArtifact;
  signal?: AbortSignal;
  maxBytes?: number;
};

function pathParts({ commit, path }: RepositoryFile) {
  if (
    typeof commit !== 'string' ||
    !/^[0-9a-f]{40}$/iu.test(commit) ||
    typeof path !== 'string' ||
    path.length > 1024 ||
    /[\\\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(path) ||
    path.split('/').some((part) => !part || part === '.' || part === '..')
  )
    throw new Error('Choose a full commit SHA and repository-relative file path.');
  return path.split('/');
}

function endpoint(file: PrivateFile, access: PrivateAccess) {
  const denied = new Error('The file is outside the approved account source.');
  if (typeof access.fetcher !== 'function') throw denied;
  if (file.kind === 'https') {
    if (
      access.kind !== file.kind ||
      access.url !== file.url ||
      classifyArtifactSource(file.url)?.kind !== 'https' ||
      file.url.includes('?') ||
      new URL(file.url).href !== file.url
    )
      throw denied;
    return file.url;
  }
  if (file.kind === 'github-release') {
    if (
      access.kind !== file.kind ||
      !isGitHubRepository(access.repository) ||
      !isGitHubRepository(file.repository) ||
      file.repository.toLowerCase() !== access.repository.toLowerCase() ||
      ![file.repositoryId, file.releaseId, file.assetId].every((id) => Number.isSafeInteger(id) && id > 0)
    )
      throw denied;
    // The transfer reader applies its GitHub asset redirect policy to this stable link.
    const [owner, repo] = file.repository.split('/');
    return githubReleaseUrl({ owner: owner!, repo: repo!, tag: file.tag, file: file.name });
  }
  if (
    (access.kind !== 'github-file' && access.kind !== 'gitlab-file') ||
    file.commit !== access.commit ||
    file.path !== access.path
  )
    throw denied;
  const parts = pathParts(file);
  if (file.kind === 'github-file' && access.kind === file.kind && access.repository === file.repository) {
    if (!isGitHubRepository(file.repository)) throw denied;
    const path = parts.map(encodeURIComponent).join('/');
    return `https://api.github.com/repos/${file.repository}/contents/${path}?ref=${file.commit}`;
  }
  if (
    file.kind === 'gitlab-file' &&
    access.kind === file.kind &&
    file.projectId === access.projectId &&
    Number.isSafeInteger(file.projectId) &&
    file.projectId > 0
  ) {
    const base = `https://gitlab.com/api/v4/projects/${file.projectId}/repository/files`;
    return `${base}/${encodeURIComponent(file.path)}/raw?ref=${file.commit}`;
  }
  throw denied;
}

function releaseApi(file: ReleaseFile) {
  return `https://api.github.com/repos/${file.repository}/releases/assets/${file.assetId}`;
}

function approvedFallback(file: PrivateFile, url: string, fallback: PublishedArtifact) {
  const sources = artifactSources(fallback);
  const privateUrls = new Set([new URL(url).href]);
  if (file.kind === 'github-release') privateUrls.add(releaseApi(file));
  if (
    fallback.size !== file.size ||
    typeof file.sha256 !== 'string' ||
    fallback.sha256.toLowerCase() !== file.sha256.toLowerCase() ||
    sources.some((source) => source.url.includes('?') || privateUrls.has(new URL(source.url).href))
  )
    throw new Error('Approve a different public source with the same byte count and SHA-256.');
  const [first, ...others] = sources;
  return {
    url: first!.url,
    ...(others.length ? { mirrors: others.map((source) => source.url) } : {}),
    size: file.size,
    sha256: file.sha256,
  };
}

/** Recheck the release at transfer time. Private redirects never use the account transport. */
export async function downloadPrivateBytes(input: PrivateFile, options: PrivateRequest) {
  const file = { ...input };
  const access = { ...options.access };
  const { maxBytes, anonymousFetcher, publicFallback } = options;
  const url = endpoint(file, access);
  const fallback = publicFallback && approvedFallback(file, url, publicFallback);
  if (fallback && (typeof anonymousFetcher !== 'function' || anonymousFetcher === access.fetcher))
    throw new Error('Approve a separate anonymous transport for public copies.');
  const deadline = AbortSignal.timeout(300_000);
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
  const limits = { signal, ...(maxBytes === undefined ? {} : { maxBytes }) };
  let failure: Error | undefined;
  let requested = false;
  let recoverable = false;
  function observe(response: Response) {
    if (response.status === 401 || response.status === 403)
      failure = new Error('Access denied. Check the selected account and file permissions.');
    // Only temporary service failures and a failed transfer of an accepted body permit recovery.
    recoverable =
      !response.redirected &&
      ((response.status === 200 && !!response.body) || [502, 503, 504].includes(response.status));
    return response;
  }
  const fetcher = (async (input, init) => {
    if (requested) {
      // Only the shared reader's approved GitHub CDN hosts can reach this branch.
      if (file.kind !== 'github-release' || !anonymousFetcher || anonymousFetcher === access.fetcher) {
        failure = new Error('An anonymous asset transport is required.');
        throw failure;
      }
      return observe(await anonymousFetcher(String(input), { ...init, method: 'GET' }));
    }
    requested = true;
    let target = url;
    if (file.kind === 'github-release' && access.kind === 'github-release') {
      const { repository, tag, name } = file;
      const review = await readPrivateGitHubRelease(
        { repository, tag, file: name },
        { access, signal: init?.signal ?? signal },
      );
      const asset = review.assets[0];
      if (
        !asset ||
        asset.repositoryId !== file.repositoryId ||
        asset.releaseId !== file.releaseId ||
        asset.assetId !== file.assetId ||
        asset.size !== file.size ||
        (asset.sha256 !== undefined && asset.sha256 !== file.sha256.toLowerCase())
      ) {
        failure = new Error('The reviewed GitHub asset changed.');
        throw failure;
      }
      target = releaseApi(file);
    }
    const headers = new Headers({ accept: 'application/octet-stream' });
    if (file.kind === 'github-file' || file.kind === 'github-release') {
      if (file.kind === 'github-file') headers.set('accept', 'application/vnd.github.raw+json');
      headers.set('x-github-api-version', '2026-03-10');
      headers.set('user-agent', 'REZICS-Distribution');
    }
    signal.throwIfAborted();
    const response = observe(await access.fetcher(target, { ...init, method: 'GET', headers }));
    if (response.status === 200 || (file.kind === 'github-release' && response.status === 302)) return response;
    await response.body?.cancel();
    throw new Error('Account file unavailable.');
  }) as typeof fetch;
  try {
    const { bytes } = await downloadVerifiedBytes(
      { url, size: file.size, sha256: file.sha256 },
      { fetcher, ...limits },
    );
    return { bytes, via: 'private' as const };
  } catch (error) {
    signal.throwIfAborted();
    if (failure) throw failure;
    if (!fallback || !anonymousFetcher || !recoverable || !(error instanceof ArtifactVerificationError)) throw error;
    const anonymous = (async (input, init) =>
      anonymousFetcher(String(input), { ...init, method: 'GET' })) as typeof fetch;
    const { bytes } = await downloadVerifiedBytes(fallback, { fetcher: anonymous, ...limits });
    return { bytes, via: 'public' as const };
  }
}
