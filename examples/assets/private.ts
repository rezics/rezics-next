// Offline account file review. All transports use local responses, including the GitHub redirect.
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  downloadPrivateBytes,
  readPrivateGitHubRelease,
  type PrivateTransport,
} from '../../packages/distribution/src/private.ts';

const { values } = parseArgs({
  options: {
    source: { type: 'string' },
    deny: { type: 'boolean' },
    fallback: { type: 'boolean' },
    output: { type: 'string' },
  },
});
const source = values.source ?? 'github-release';
if (values.fallback && source !== 'https') throw new Error('Use --fallback with --source https.');
const repository = 'north-quay/harbour-lights';
const tag = 'v1.2.0';
const name = 'lantern.txt';
const commit = 'a'.repeat(40);
const path = 'models/' + name;
const url = 'https://files.example/lighting/lantern.txt';
const publicUrl = 'https://public.example/lighting/lantern.txt';
const api = 'https://api.github.com/repos/' + repository;
const cdn = 'https://release-assets.githubusercontent.com/demo';
const content = new TextEncoder().encode('Harbour Lights — signal lantern\n');
const identity = { size: content.byteLength, sha256: createHash('sha256').update(content).digest('hex') };

const fetcher: PrivateTransport = async (address) => {
  if (values.deny) return new Response(null, { status: 403 });
  if (values.fallback && address === url) return new Response(null, { status: 503 });
  if (address === api) return Response.json({ id: 17, full_name: repository, private: true });
  if (address === api + '/releases/tags/' + tag)
    return Response.json({
      id: 21,
      tag_name: tag,
      draft: false,
      prerelease: false,
      assets: [
        {
          id: 31,
          state: 'uploaded',
          name,
          size: identity.size,
          digest: 'sha256:' + identity.sha256,
          browser_download_url: `https://github.com/${repository}/releases/download/${tag}/${name}`,
        },
      ],
    });
  if (address === api + '/releases/assets/31') return new Response(null, { status: 302, headers: { location: cdn } });
  if (
    address === url ||
    address === `${api}/contents/${path}?ref=${commit}` ||
    address === `https://gitlab.com/api/v4/projects/17/repository/files/${encodeURIComponent(path)}/raw?ref=${commit}`
  )
    return new Response(content);
  return new Response(null, { status: 404 });
};

async function read() {
  if (source === 'github-release') {
    const access = { kind: source, repository, fetcher } as const;
    const review = await readPrivateGitHubRelease({ repository, tag, file: name }, { access });
    const asset = review.assets[0];
    if (!asset || asset.sha256 !== identity.sha256) throw new Error('Review the file identity.');
    return downloadPrivateBytes(
      { ...asset, sha256: identity.sha256 },
      {
        access,
        anonymousFetcher: async (address) =>
          address === cdn ? new Response(content) : new Response(null, { status: 404 }),
      },
    );
  }
  if (source === 'github-file')
    return downloadPrivateBytes(
      { kind: source, repository, path, commit, ...identity },
      {
        access: { kind: source, repository, path, commit, fetcher },
      },
    );
  if (source === 'gitlab-file')
    return downloadPrivateBytes(
      { kind: source, projectId: 17, path, commit, ...identity },
      {
        access: { kind: source, projectId: 17, path, commit, fetcher },
      },
    );
  if (source === 'https')
    return downloadPrivateBytes(
      { kind: source, url, ...identity },
      {
        access: { kind: source, url, fetcher },
        publicFallback: values.fallback ? { url: publicUrl, ...identity } : undefined,
        anonymousFetcher: async (address) =>
          address === publicUrl ? new Response(content) : new Response(null, { status: 404 }),
      },
    );
  throw new Error('Choose github-release, github-file, gitlab-file or https.');
}

const { bytes, via } = await read();
if (values.output) await writeFile(values.output, bytes, { flag: 'wx', mode: 0o600 });
console.log(JSON.stringify({ offline: true, source, via, ...identity, saved: !!values.output }));
