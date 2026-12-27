import { expect, test } from 'bun:test';
import { catalogueFileSources } from '../src/catalogue-files.ts';
import { readGitHubRelease } from '../src/github.ts';

const repository = 'north/lantern';
const tag = 'build/v1';
const origin = 'https://api.github.com/repos/' + repository;
const url = 'https://github.com/north/lantern/releases/download/build%2Fv1/lamp.glb';
const asset = {
  id: 31,
  name: 'lamp.glb',
  size: 1267,
  content_type: 'model/gltf-binary',
  digest: 'sha256:' + 'a'.repeat(64),
  state: 'uploaded',
  browser_download_url: url,
};
const project = { id: 17, private: false, full_name: repository };
const release = { id: 21, tag_name: tag, prerelease: false, draft: false, assets: [asset] };
function github(...responses: unknown[]) {
  const calls: { url: string; options?: RequestInit }[] = [];
  const fetcher = (async (input, options) => {
    calls.push({ url: String(input), options });
    const response = responses.shift();
    return response instanceof Response ? response : Response.json(response);
  }) as typeof fetch;
  return { fetcher, calls };
}

test('latest pins a tag, repository and asset from metadata alone and preserves absent digests', async () => {
  const other = {
    ...asset,
    id: 32,
    name: 'lamp.png',
    browser_download_url: url.replace('.glb', '.png'),
    content_type: 'image/png',
    digest: null,
  };
  const api = github(project, { ...release, assets: [asset, other] });
  const review = await readGitHubRelease({ repository, latest: true }, api);
  expect(api.calls.map((row) => row.url)).toEqual([origin, origin + '/releases/latest']);
  for (const { options } of api.calls) {
    expect(options).toMatchObject({ credentials: 'omit', method: 'GET', redirect: 'manual' });
    expect(new Headers(options?.headers).has('authorization')).toBe(false);
  }
  expect(review).toMatchObject({ repository, tag, repositoryId: 17, releaseId: 21 });
  expect(review.assets.map((file) => file.assetId)).toEqual([31, 32]);
  const locations = review.assets.map(
    (file) => catalogueFileSources(file.item.type, Object.values(file.item.statements).flat())[0],
  );
  expect(locations[0]).toMatchObject({
    status: 'complete',
    format: 'model/gltf-binary',
    size: 1267,
    sha256: 'a'.repeat(64),
  });
  expect(locations[1]).toMatchObject({ status: 'partial', size: 1267 });
  expect(review.assets[1]!.item.statements['wdt:P4092']).toBeUndefined();
  expect(review.assets[0]!.item.statements['schema:contentUrl']![0]!.references[0]!.parts[1]!.value.content).toBe(
    origin + '/releases/assets/31',
  );
});

test('each public file keeps its own publisher description without changing its identity or inferring a platform', async () => {
  const labels = [
    'Linux x64, glibc 2.34+',
    '  素材包  ',
    'x'.repeat(249) + ' (source only)',
    null,
    'bad\u0000label',
    '5.zip',
  ];
  const assets = labels.map((label, index) => ({
    ...asset,
    id: index + 1,
    name: index + '.zip',
    label,
    content_type: 'application/zip',
    browser_download_url: url.replace('lamp.glb', index + '.zip'),
  }));
  const { assets: files } = await readGitHubRelease({ repository, tag }, github(project, { ...release, assets }));
  expect(files.map((file) => file.item.descriptions)).toEqual([
    { und: labels[0] },
    { und: '素材包' },
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  expect(files[2]!.publisherLabel).toBe(labels[2]);
  expect(files[4]!.publisherLabel).toBeUndefined();
  expect(files[0]!.item.labels.en).toBe('0.zip');
  expect(Object.keys(files[0]!.item.statements).sort()).toEqual([
    'schema:contentUrl',
    'schema:encodingFormat',
    'wdt:P3575',
    'wdt:P4092',
  ]);
});

test('an exact download selects only its tagged file, even on an explicitly requested prerelease', async () => {
  const api = github(project, { ...release, prerelease: true });
  const review = await readGitHubRelease({ url }, api);
  expect(api.calls.map((row) => row.url)).toEqual([origin, origin + '/releases/tags/build%2Fv1']);
  expect(review.assets.map((asset) => asset.source.url)).toEqual([url]);
  await expect(readGitHubRelease({ repository, tag, file: 'absent' }, github(project, release))).rejects.toThrow(
    'absent',
  );
  const empty = github();
  await expect(readGitHubRelease({ url: 'https://example.org/lamp.glb' }, empty)).rejects.toThrow();
  expect(empty.calls).toEqual([]);
});

test('metadata denial, identity changes and ambiguous assets never produce a draft', async () => {
  for (const api of [
    github({ ...project, private: true }),
    github(new Response(null, { status: 302, headers: { location: url } })),
    github(project, new Response('x'.repeat(1024 * 1024 + 1))),
    github(project, { ...release, tag_name: 'v2' }),
    github(project, { ...release, draft: true }),
    github(project, { ...release, assets: [asset, asset] }),
    github(project, { ...release, assets: [{ ...asset, digest: 'sha256:bad' }] }),
    github(project, { ...release, assets: [{ ...asset, browser_download_url: url.replace('north', 'other') }] }),
  ]) {
    await expect(readGitHubRelease({ repository, tag }, api)).rejects.toThrow();
    expect(api.calls.every((call) => call.url.startsWith(origin))).toBe(true);
  }
});
