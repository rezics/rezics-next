// Local, opt-in reads. The operator approves a single source independently of the command.
import { writeFile } from 'node:fs/promises';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import {
  downloadPrivateBytes,
  readPrivateGitHubRelease,
  type PrivateTransport,
} from '../../packages/distribution/src/private.ts';

class SourceError extends Error {}
const usage = 'Check the source, pins and options in packages/distribution/PRIVATE.md.';
const text = { type: 'string' } as const;

function positive(value?: string) {
  if (!value || !/^[1-9][0-9]{0,15}$/.test(value) || !Number.isSafeInteger(Number(value))) throw new SourceError(usage);
  return Number(value);
}

function account(target: object, allowed: string[]): PrivateTransport {
  const scope = process.env.REZICS_PRIVATE_ASSET_SCOPE;
  if (!scope || !isDeepStrictEqual(JSON.parse(scope), target))
    throw new SourceError('The selected source does not match the operator approval.');
  if (process.env.BUN_CONFIG_VERBOSE_FETCH || process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0')
    throw new SourceError('Disable verbose network logging and enable TLS verification.');
  const bearer = process.env.REZICS_PRIVATE_ASSET_BEARER;
  if (!bearer || !/^[A-Za-z0-9._~+/-]+=*$/.test(bearer)) throw new SourceError('A scoped account bearer is required.');
  return async (address, init) => {
    const url = new URL(address);
    if (
      init.method !== 'GET' ||
      init.redirect !== 'manual' ||
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.hash ||
      url.href !== address ||
      !allowed.includes(address)
    )
      throw new SourceError('Refused an unexpected account request.');
    const headers = new Headers(init.headers);
    headers.set('authorization', 'Bearer ' + bearer);
    return fetch(url, { ...init, headers, credentials: 'omit', redirect: 'manual' });
  };
}

async function run() {
  const { values: args, tokens } = parseArgs({
    tokens: true,
    options: {
      source: text,
      repo: text,
      tag: text,
      file: text,
      project: text,
      path: text,
      commit: text,
      url: text,
      review: { type: 'boolean' },
      'allow-github-cdn': { type: 'boolean' },
      'repository-id': text,
      'release-id': text,
      'asset-id': text,
      size: text,
      sha256: text,
      output: text,
    },
  });
  const keys = Object.keys(args);
  if (tokens.length !== keys.length) throw new SourceError(usage);
  function only(...allowed: string[]) {
    if (keys.some((key) => !allowed.includes(key))) throw new SourceError(usage);
  }
  const { source: kind, repo: repository, tag, file: name, path, commit, url, sha256, output } = args;
  if (args.review) {
    only('review', 'source', 'repo', 'tag', 'file');
    if (kind !== 'github-release' || !repository || !tag || !name) throw new SourceError(usage);
    const target = { kind, repository, tag, name } as const;
    const api = 'https://api.github.com/repos/' + repository;
    const fetcher = account(target, [api, api + '/releases/tags/' + encodeURIComponent(tag)]);
    const review = await readPrivateGitHubRelease(
      { repository, tag, file: name },
      { access: { kind, repository, fetcher } },
    );
    const asset = review.assets[0];
    if (!asset) throw new SourceError('File unavailable.');
    const { repositoryId, releaseId, assetId, size, sha256 } = asset;
    return { repositoryId, releaseId, assetId, size, sha256: sha256 ?? null };
  }

  const size = positive(args.size);
  if (!output || !sha256 || !/^[0-9a-f]{64}$/i.test(sha256)) throw new SourceError(usage);
  const identity = { size, sha256 };
  const maxBytes = 256 * 1024 ** 2;
  const common = ['source', 'size', 'sha256', 'output'];
  async function transfer() {
    if (kind === 'github-release' && repository && tag && name) {
      only(...common, 'repo', 'tag', 'file', 'repository-id', 'release-id', 'asset-id', 'allow-github-cdn');
      const target = { kind, repository, tag, name } as const;
      const repositoryId = positive(args['repository-id']);
      const releaseId = positive(args['release-id']);
      const assetId = positive(args['asset-id']);
      const api = 'https://api.github.com/repos/' + repository;
      const fetcher = account(target, [
        api,
        api + '/releases/tags/' + encodeURIComponent(tag),
        api + '/releases/assets/' + assetId,
      ]);
      return downloadPrivateBytes(
        { ...target, repositoryId, releaseId, assetId, ...identity },
        {
          access: { kind, repository, fetcher },
          maxBytes,
          ...(args['allow-github-cdn'] ? { anonymousFetcher: fetch } : {}),
        },
      );
    }
    if (kind === 'github-file' && repository && path && commit) {
      only(...common, 'repo', 'path', 'commit');
      const target = { kind, repository, path, commit } as const;
      const encoded = path.split('/').map(encodeURIComponent).join('/');
      const fetcher = account(target, [`https://api.github.com/repos/${repository}/contents/${encoded}?ref=${commit}`]);
      return downloadPrivateBytes({ ...target, ...identity }, { access: { ...target, fetcher }, maxBytes });
    }
    if (kind === 'gitlab-file' && path && commit) {
      only(...common, 'project', 'path', 'commit');
      const projectId = positive(args.project);
      const target = { kind, projectId, path, commit } as const;
      const api = `https://gitlab.com/api/v4/projects/${projectId}/repository/files`;
      const fetcher = account(target, [`${api}/${encodeURIComponent(path)}/raw?ref=${commit}`]);
      return downloadPrivateBytes({ ...target, ...identity }, { access: { ...target, fetcher }, maxBytes });
    }
    if (kind === 'https' && url) {
      only(...common, 'url');
      const target = { kind, url } as const;
      const fetcher = account(target, [url]);
      return downloadPrivateBytes({ ...target, ...identity }, { access: { ...target, fetcher }, maxBytes });
    }
    throw new SourceError(usage);
  }

  const { bytes } = await transfer();
  await writeFile(output, bytes, { flag: 'wx', mode: 0o600 }).catch(() => {
    throw new SourceError('Could not save the verified file. Choose a writable, unused destination.');
  });
  return { saved: true, ...identity };
}

try {
  console.log(JSON.stringify(await run()));
} catch (error) {
  // Parser, network and filesystem errors may contain private inputs or response URLs.
  console.error(
    error instanceof SourceError ? error.message : 'Private source unavailable. Check access, approval and pins.',
  );
  process.exitCode = 1;
}
