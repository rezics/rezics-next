import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  downloadPrivateBytes,
  readPrivateGitHubRelease,
  type PrivateFile,
  type PrivateTransport,
} from '../src/private.ts';

const bytes = 'LAMP';
const identity = { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
const repository = 'north/lantern';
const tag = 'build/v1';
const name = 'lamp.glb';
const project = { id: 17, private: true, full_name: repository };
const uploaded = {
  id: 31,
  name,
  label: 'Publisher note for the internal build',
  size: identity.size,
  digest: 'sha256:' + identity.sha256,
  state: 'uploaded',
  browser_download_url: 'https://github.com/north/lantern/releases/download/build%2Fv1/lamp.glb',
};
const release = { id: 21, tag_name: tag, prerelease: false, draft: false, assets: [uploaded] };
const api = 'https://api.github.com/repos/' + repository;
const cdn = 'https://release-assets.githubusercontent.com/objects/31?temporary=opaque';
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });
const pin = {
  kind: 'github-release',
  repository,
  tag,
  name,
  repositoryId: project.id,
  releaseId: release.id,
  assetId: uploaded.id,
  ...identity,
} as const;

function account(...responses: unknown[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher: PrivateTransport = async (url, init) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next instanceof Response ? next : Response.json(next);
  };
  return { calls, fetcher, access: { kind: 'github-release' as const, repository, fetcher } };
}

test('private release review yields local pins and only the anonymous transport receives the CDN link', async () => {
  const auth = account(project, release, project, release, redirect(cdn));
  const anonymous = account(new Response(bytes));
  const review = await readPrivateGitHubRelease({ repository, tag, file: name }, auth);
  expect(review.assets).toHaveLength(1);
  expect(review.assets[0]).toMatchObject(pin);
  expect(review.assets[0]).not.toHaveProperty('publisherLabel');
  expect(JSON.stringify(review)).not.toContain('https:');
  expect(review.assets[0]).not.toHaveProperty('item');
  const result = await downloadPrivateBytes(pin, { access: auth.access, anonymousFetcher: anonymous.fetcher });
  const metadata = [api, api + '/releases/tags/build%2Fv1'];
  expect(auth.calls.map((call) => call.url)).toEqual([...metadata, ...metadata, api + '/releases/assets/31']);
  expect(new Headers(auth.calls.at(-1)!.init.headers).get('accept')).toBe('application/octet-stream');
  expect(anonymous.calls.map((call) => call.url)).toEqual([cdn]);
  expect(anonymous.calls[0]!.init.headers).toBeUndefined();
  for (const call of [...auth.calls, ...anonymous.calls])
    expect(call.init).toMatchObject({ method: 'GET', credentials: 'omit', redirect: 'manual', cache: 'no-store' });
  expect(result).toEqual({ bytes: new TextEncoder().encode(bytes), via: 'private' });
});

test('refuse unapproved repositories, public metadata, changed pins and conflicting evidence before requesting bytes', async () => {
  const other = account();
  await expect(readPrivateGitHubRelease({ repository: 'other/repo', tag }, other)).rejects.toThrow();
  expect(other.calls).toHaveLength(0);
  for (const auth of [
    account({ ...project, private: false }),
    account({ ...project, id: 18 }, release),
    account(project, { ...release, id: 22 }),
    account(project, { ...release, assets: [uploaded, { ...uploaded, name: 'other' }] }),
    ...[{ id: 32 }, { size: 5 }, { digest: 'sha256:' + 'a'.repeat(64) }].map((change) =>
      account(project, { ...release, assets: [{ ...uploaded, ...change }] }),
    ),
  ]) {
    await expect(downloadPrivateBytes(pin, auth)).rejects.toThrow();
    expect(auth.calls.some((call) => call.url.includes('/releases/assets/'))).toBe(false);
  }
  const missing = { ...release, assets: [{ ...uploaded, digest: null }] };
  const auth = account(project, missing, new Response(bytes));
  expect((await downloadPrivateBytes(pin, auth)).bytes).toEqual(new TextEncoder().encode(bytes));
});

test('release redirects require explicit anonymous access and an approved host', async () => {
  const anonymous = account(new Response(bytes));
  for (const location of [cdn, 'https://other.example/objects/31', cdn.replace('.com/', '.com:8080/')]) {
    const auth = account(project, release, redirect(location));
    await expect(
      downloadPrivateBytes(pin, {
        access: auth.access,
        anonymousFetcher: location === cdn ? undefined : anonymous.fetcher,
      }),
    ).rejects.toThrow();
    expect(auth.calls).toHaveLength(3);
  }
  expect(anonymous.calls).toHaveLength(0);
});

const direct = { kind: 'https', url: 'https://store.example/files/31' } as const;
const file = { ...direct, ...identity };

test('account authorization is bound to one direct URL and only verified bytes leave the reader', async () => {
  const auth = account(new Response(bytes));
  const access = { ...direct, fetcher: auth.fetcher };
  for (const url of [direct.url + '/other', 'https://other.example/files/31'])
    await expect(downloadPrivateBytes({ ...file, url }, { access })).rejects.toThrow();
  for (const url of [
    direct.url + '?temporary=opaque',
    'http://store.example/files/31',
    'https://user@store.example/31',
  ])
    await expect(downloadPrivateBytes({ ...file, url }, { access: { ...access, url } })).rejects.toThrow();
  await expect(downloadPrivateBytes(file, { access, maxBytes: 3 })).rejects.toThrow();
  expect(auth.calls).toHaveLength(0);
  expect((await downloadPrivateBytes(file, { access })).bytes).toEqual(new TextEncoder().encode(bytes));
  expect(auth.calls.map((call) => call.url)).toEqual([direct.url]);

  for (const response of [
    new Error('opaque'),
    redirect(direct.url + '/other'),
    redirect(cdn),
    new Response('opaque', { status: 403 }),
    new Response('fake'),
    new Response('short'),
  ]) {
    const attempt = account(response, new Response(bytes));
    await expect(
      downloadPrivateBytes(file, {
        access: { ...direct, fetcher: attempt.fetcher },
        anonymousFetcher: auth.fetcher,
      }),
    ).rejects.toThrow(/Access denied|Artifact download failed|does not match|larger than/);
    expect(attempt.calls).toHaveLength(1);
  }
  expect(auth.calls).toHaveLength(1);
});

test('repository file transports receive one encoded path at the approved commit only', async () => {
  const commit = 'c'.repeat(40);
  const path = 'kits/lamp #1.glb';
  const targets = [
    { kind: 'github-file', repository, path, commit },
    { kind: 'gitlab-file', projectId: 17, path, commit },
  ] as const;
  const auth = account(new Response(bytes), new Response(bytes));
  for (const target of targets) {
    const access = { ...target, fetcher: auth.fetcher };
    const file: PrivateFile = { ...target, ...identity };
    await expect(downloadPrivateBytes({ ...file, path: 'elsewhere' }, { access })).rejects.toThrow();
    for (const change of [{ commit: 'main' }, { path: '../outside' }])
      await expect(
        downloadPrivateBytes({ ...file, ...change }, { access: { ...access, ...change } }),
      ).rejects.toThrow();
    expect((await downloadPrivateBytes(file, { access })).bytes).toEqual(new TextEncoder().encode(bytes));
  }
  expect(auth.calls.map((call) => call.url)).toEqual([
    api + '/contents/kits/lamp%20%231.glb?ref=' + commit,
    'https://gitlab.com/api/v4/projects/17/repository/files/kits%2Flamp%20%231.glb/raw?ref=' + commit,
  ]);
  expect(new Headers(auth.calls[0]!.init.headers).get('accept')).toBe('application/vnd.github.raw+json');
});

test('public recovery requires a separate approved byte match and cannot bypass denial or stale pins', async () => {
  const publicFallback = { ...identity, url: 'https://public.example/lantern.glb' };
  const copy = account(new Response(bytes), new Response(bytes));
  const anonymousFetcher = copy.fetcher;
  const denied = account(new Response(null, { status: 403 }));
  const access = { ...direct, fetcher: denied.fetcher };
  for (const change of [{ sha256: '0'.repeat(64) }, { size: 5 }, { url: direct.url }])
    await expect(
      downloadPrivateBytes(file, { access, anonymousFetcher, publicFallback: { ...publicFallback, ...change } }),
    ).rejects.toThrow();
  await expect(
    downloadPrivateBytes(file, { access, anonymousFetcher: access.fetcher, publicFallback }),
  ).rejects.toThrow();
  expect(denied.calls).toHaveLength(0);
  await expect(downloadPrivateBytes(file, { access, anonymousFetcher, publicFallback })).rejects.toThrow(
    'Access denied',
  );
  expect(denied.calls).toHaveLength(1);
  const stale = account(project, { ...release, id: 99 });
  await expect(downloadPrivateBytes(pin, { access: stale.access, anonymousFetcher, publicFallback })).rejects.toThrow(
    'changed',
  );
  expect(copy.calls).toHaveLength(0);

  for (const failure of [new Response(null, { status: 503 }), new Response('fake')]) {
    const auth = account(failure);
    const result = await downloadPrivateBytes(file, {
      access: { ...direct, fetcher: auth.fetcher },
      anonymousFetcher,
      publicFallback,
    });
    expect(result).toEqual({ bytes: new TextEncoder().encode(bytes), via: 'public' });
    expect(auth.calls.map((call) => call.url)).toEqual([direct.url]);
  }
  expect(copy.calls.map((call) => call.url)).toEqual([publicFallback.url, publicFallback.url]);
  expect(copy.calls.every((call) => !call.init.headers && call.init.credentials === 'omit')).toBe(true);
});
