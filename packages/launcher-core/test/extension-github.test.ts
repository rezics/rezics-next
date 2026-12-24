import { type ExtensionManifest, maxExtensionBytes } from '@rezics/launcher-contract';
import { expect, test } from 'bun:test';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import {
  extensionRelease,
  extensionSigningPayload,
  type ExtensionSubmission,
} from '@rezics/launcher-contract/registry';
import { inspectSubmission } from '../src/registry-cli.ts';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { ExtensionRegistry } from '../src/extensions/registry.ts';
import {
  assertGitHubExtensionUpdate,
  fetchGitHubExtension,
  isGitHubExtensionSource,
} from '../src/extensions/github.ts';

const manifest: ExtensionManifest = {
  schemaVersion: 1,
  id: 'example.guide',
  version: '1.0.0',
  name: 'Field guide',
  contributes: { views: [{ id: 'welcome', location: 'library', title: 'Field guide', text: 'Hello' }] },
};
const bytes = new TextEncoder().encode(JSON.stringify(manifest));
const sha256 = createHash('sha256').update(bytes).digest('hex');
const repository = 'Octocat/field-guide';
const page = `https://github.com/${repository}`;
const api = `https://api.github.com/repos/${repository}`;
const project = { id: 17, full_name: repository, private: false };
const asset = {
  id: 30,
  name: 'example.guide.rezext',
  state: 'uploaded',
  size: bytes.byteLength,
  digest: `sha256:${sha256}`,
  browser_download_url: `${page}/releases/download/v1.0.0/example.guide.rezext`,
};
const release = { id: 21, draft: false, prerelease: false, tag_name: 'v1.0.0', assets: [asset] };
const source = {
  kind: 'github' as const,
  repository,
  repositoryId: 17,
  tag: 'v1.0.0',
  releaseId: 21,
  asset: asset.name,
  assetId: 30,
  sha256,
  url: asset.browser_download_url,
};
const assetApi = `${api}/releases/assets/30`;
const cdn = 'https://release-assets.githubusercontent.com/assets/17/abcd?sig=redacted';

function fixture(overrides: Record<string, () => Response | Promise<Response>> = {}) {
  const calls: { url: string; options?: RequestInit }[] = [];
  const routes: typeof overrides = {
    [api]: () => Response.json(project),
    [`${api}/releases/latest`]: () => Response.json(release),
    [`${api}/releases/tags/v1.0.0`]: () => Response.json(release),
    [assetApi]: () => new Response(bytes),
    ...overrides,
  };
  const fetcher = (async (input, options) => {
    const url = input instanceof Request ? input.url : String(input);
    calls.push({ url, options });
    return routes[url]?.() ?? new Response(null, { status: 404 });
  }) as typeof fetch;
  return { fetch: fetcher, calls };
}

test('a player can use a public repository or tagged release without GitHub or REZICS credentials', async () => {
  for (const path of [
    '',
    '/',
    '/releases',
    '/releases/latest',
    `/releases/latest/download/${asset.name}`,
    '/releases/tag/v1.0.0',
  ]) {
    const client = fixture();
    const result = await fetchGitHubExtension(page + path, client);
    expect(result).toEqual({ manifest, source, bytes });
    expect(isGitHubExtensionSource(result.source)).toBe(true);
    expect(client.calls.map(({ url }) => url)).toEqual([
      `${api}/releases/${path.includes('/tag/') ? 'tags/v1.0.0' : 'latest'}`,
      api,
      assetApi,
    ]);
    for (const { options } of client.calls) {
      expect(options).toMatchObject({ redirect: 'manual', credentials: 'omit', cache: 'no-store' });
      expect(new Headers(options?.headers).has('authorization')).toBe(false);
      expect(options?.signal).toBeDefined();
    }
    expect(new Headers(client.calls[2].options?.headers).get('accept')).toBe('application/octet-stream');
  }
});

test('an explicit asset resolves ambiguity and keeps the signed redirect out of the receipt', async () => {
  const multiple = { ...release, assets: [asset, { ...asset, id: 31, name: 'second.rezext' }] };
  const client = fixture({
    [`${api}/releases/tags/v1.0.0`]: () => Response.json(multiple),
    [assetApi]: () => Response.redirect(cdn),
    [cdn]: () => new Response(bytes),
  });
  await expect(fetchGitHubExtension(`${page}/releases/tag/v1.0.0`, client)).rejects.toThrow('exact download URL');
  const result = await fetchGitHubExtension(source.url, { ...client, sha256: sha256.toUpperCase() });
  expect(result.source).toEqual(source);
  expect(client.calls.at(-1)).toMatchObject({ url: cdn, options: { redirect: 'manual', credentials: 'omit' } });
  expect(client.calls.at(-1)?.options?.headers).toBeUndefined();
});

test('only an installed update can disambiguate the latest release without an explicit selector', async () => {
  const latest = `${api}/releases/latest`;
  const other = {
    ...asset,
    id: 32,
    name: 'another.rezext',
    browser_download_url: source.url.replace(asset.name, 'another.rezext'),
  };
  const client = fixture({ [latest]: () => Response.json({ ...release, assets: [other, asset] }) });
  await expect(fetchGitHubExtension(page, client)).rejects.toThrow('exact download URL');
  expect((await fetchGitHubExtension(page, { ...client, previous: source })).source).toEqual(source);
  expect(client.calls.map(({ url }) => url)).toEqual([latest, latest, api, assetApi]);
  await expect(
    fetchGitHubExtension(`${page}/releases/latest/download/missing.rezext`, {
      ...fixture(),
      previous: source,
    }),
  ).rejects.toThrow('exact download URL');
  for (const assets of [
    [other, { ...other, id: 33, name: 'third.rezext' }],
    [asset, { ...asset, id: 33 }],
  ]) {
    const ambiguous = fixture({ [latest]: () => Response.json({ ...release, assets }) });
    await expect(fetchGitHubExtension(page, { ...ambiguous, previous: source })).rejects.toThrow('exact download URL');
    expect(ambiguous.calls).toHaveLength(1);
  }
});

test('registry updates require an installed GitHub identity and bind the selected asset through installation', async () => {
  const root = join(import.meta.dir, '..', '.temp');
  await mkdir(root, { recursive: true });
  const profile = await mkdtemp(join(root, 'github-update-'));
  try {
    const other = {
      ...asset,
      id: 32,
      name: 'another.rezext',
      browser_download_url: source.url.replace(asset.name, 'another.rezext'),
    };
    let latest = { ...release, assets: [other, asset] };
    let content = bytes;
    function publish(version: string, name: string, id = manifest.id, multi = false) {
      content = new TextEncoder().encode(JSON.stringify({ ...manifest, id, version }));
      const tag = 'v' + version;
      const firstUpdate = version === '1.1.0';
      const current = {
        ...asset,
        id: firstUpdate ? 31 : 33,
        name,
        size: content.length,
        digest: 'sha256:' + createHash('sha256').update(content).digest('hex'),
        browser_download_url: `${page}/releases/download/${tag}/${name}`,
      };
      latest = {
        ...release,
        tag_name: tag,
        id: firstUpdate ? 22 : 23,
        assets: multi
          ? [{ ...other, browser_download_url: other.browser_download_url.replace('v1.0.0', tag) }, current]
          : [current],
      };
    }
    const client = fixture({
      [`${api}/releases/latest`]: () => Response.json(latest),
      [`${api}/releases/assets/31`]: () => new Response(content),
      [`${api}/releases/assets/33`]: () => new Response(content),
    });
    const registry = new ExtensionRegistry(profile, client.fetch);
    const update = { kind: 'github' as const, url: page, updateId: manifest.id };
    await expect(registry.review(update)).rejects.toThrow('installed GitHub extension');
    expect(client.calls).toHaveLength(0);
    const initial = { kind: 'github' as const, url: `${page}/releases/latest/download/${asset.name}` };
    await registry.review(initial, undefined, (await registry.review(initial)).revision);

    publish('1.1.0', asset.name, manifest.id, true);
    const stable = await registry.review(update);
    expect(stable.source).toMatchObject({ tag: 'v1.1.0', asset: asset.name, assetId: 31 });
    await registry.review(update, undefined, stable.revision);
    expect(client.calls.some(({ url }) => url.endsWith('/assets/32'))).toBe(false);

    publish('1.2.0', asset.name, 'another.extension');
    await expect(registry.review(update)).rejects.toThrow('another extension');
    publish('1.2.0', 'guide-1.2.0.rezext');
    const renamed = await registry.review(update);
    expect(renamed.source).toMatchObject({ asset: 'guide-1.2.0.rezext' });
    expect(renamed.replaces?.version).toBe('1.1.0');
    publish('1.2.0', 'release.rezext');
    await expect(registry.review(update, undefined, renamed.revision)).rejects.toThrow('Review it again');
    publish('1.2.0', 'guide-1.2.0.rezext');
    await registry.review(update, undefined, renamed.revision);
    expect((await registry.list()).extensions.map(({ manifest }) => manifest.id)).toEqual([manifest.id]);
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
});

test('removing a GitHub installation during an update download cannot turn it into a fresh install', async () => {
  const root = join(import.meta.dir, '..', '.temp');
  await mkdir(root, { recursive: true });
  const profile = await mkdtemp(join(root, 'github-removal-'));
  const received = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  try {
    let hold = false;
    const client = fixture({
      [assetApi]: async () => {
        if (hold) {
          received.resolve();
          await resume.promise;
        }
        return new Response(bytes);
      },
    });
    const registry = new ExtensionRegistry(profile, client.fetch);
    const initial = { kind: 'github' as const, url: page };
    await registry.review(initial, undefined, (await registry.review(initial)).revision);
    const installed = (await registry.list()).extensions[0];
    const update = { ...initial, updateId: manifest.id };
    const preview = await registry.review(update);
    hold = true;
    const applying = registry.review(update, undefined, preview.revision);
    await received.promise;
    await registry.edit({ action: 'remove', id: manifest.id, revision: installed.revision });
    resume.resolve();
    await expect(applying).rejects.toThrow('extension changed');
    expect((await registry.list()).extensions).toHaveLength(0);
  } finally {
    resume.resolve();
    await rm(profile, { recursive: true, force: true });
  }
});

test('URLs cannot supply credentials, change the request origin or request arbitrary paths', async () => {
  const client = fixture();
  for (const url of [
    'http://github.com/owner/repo',
    'https://github.com.evil.invalid/owner/repo',
    'https://user:pass@github.com/owner/repo',
    'https://github.com/owner/..',
    'https://github.com//repo',
    'https://github.com/owner/repo/issues',
    page + '?access_token=not-a-token',
    page + '#fragment',
    page + '/releases/tag/..',
    page + '/releases/download/v1.0.0/%2Fthing.rezext',
    page + '/releases/tag/v1.0.0-beta',
    page + '/releases/latest/download/installer.exe',
  ])
    await expect(fetchGitHubExtension(url, client)).rejects.toThrow('public GitHub');
  await expect(fetchGitHubExtension(page, { ...client, sha256: 'invalid' })).rejects.toThrow('SHA-256');
  expect(client.calls).toHaveLength(0);
});

test('metadata never redirects and only a single HTTPS GitHub asset redirect is followed', async () => {
  for (const location of [
    'http://release-assets.githubusercontent.com/assets',
    'https://objects.githubusercontent.com.evil.invalid/p',
    'https://github.com/owner/repo',
    'https://token@release-assets.githubusercontent.com/assets',
    'https://objects.githubusercontent.com:1234/path',
    'https://example.invalid/secret?sig=redacted',
  ]) {
    const client = fixture({ [assetApi]: () => Response.redirect(location) });
    await expect(fetchGitHubExtension(page, client)).rejects.toThrow('unsupported asset redirect');
    expect(client.calls).toHaveLength(3);
  }
  const chained = fixture({ [assetApi]: () => Response.redirect(cdn), [cdn]: () => Response.redirect(cdn) });
  await expect(fetchGitHubExtension(page, chained)).rejects.toThrow('HTTP 302');
  expect(chained.calls).toHaveLength(4);
  const metadata = fixture({ [api]: () => Response.redirect(cdn) });
  await expect(fetchGitHubExtension(page, metadata)).rejects.toThrow('HTTP 302');
  expect(metadata.calls).toHaveLength(2);
  const offline = fixture({
    [assetApi]: () => Response.redirect(cdn),
    [cdn]: () => {
      throw new Error(cdn);
    },
  });
  await expect(fetchGitHubExtension(page, offline)).rejects.toThrow('GitHub could not be reached');
});

test('published tag, asset state, bounds, digest and public repository are checked before transfer', async () => {
  for (const change of [
    { draft: true },
    { prerelease: true },
    { tag_name: 'v1.0.1' },
    { assets: [] },
    { id: 0 },
    ...[
      { size: 0 },
      { size: maxExtensionBytes + 1 },
      { size: 1.5 },
      { state: 'open' },
      { digest: null },
      { digest: 'sha256:abc' },
      { browser_download_url: source.url + '?token=secret' },
    ].map((fields) => ({ assets: [{ ...asset, ...fields }] })),
  ]) {
    const client = fixture({ [`${api}/releases/tags/v1.0.0`]: () => Response.json({ ...release, ...change }) });
    await expect(fetchGitHubExtension(source.url, client)).rejects.toThrow();
    expect(client.calls.some(({ url }) => url === assetApi)).toBe(false);
  }
  for (const change of [{ private: true }, { full_name: 'unrelated/repo' }, { id: null }]) {
    const client = fixture({ [api]: () => Response.json({ ...project, ...change }) });
    await expect(fetchGitHubExtension(page, client)).rejects.toThrow('public GitHub repository');
    expect(client.calls).toHaveLength(2);
  }
  const noDigest = fixture({
    [`${api}/releases/latest`]: () => Response.json({ ...release, assets: [{ ...asset, digest: null }] }),
  });
  expect((await fetchGitHubExtension(page, { ...noDigest, sha256 })).source).toEqual(source);
  await expect(fetchGitHubExtension(page, { ...fixture(), sha256: '0'.repeat(64) })).rejects.toThrow('SHA-256');
});

test('download checks streamed bytes, exact size and hash, then validates the version and the manifest', async () => {
  for (const body of [bytes.slice(1), new Uint8Array(bytes.length), new Uint8Array(bytes.length + 1)]) {
    const client = fixture({ [assetApi]: () => new Response(body) });
    await expect(fetchGitHubExtension(page, client)).rejects.toThrow(/size/);
  }
  for (const content of [JSON.stringify({ ...manifest, version: '2.0.0' }), '{}', 'not JSON', new Uint8Array([0xff])]) {
    const body = typeof content === 'string' ? new TextEncoder().encode(content) : content;
    const digest = 'sha256:' + createHash('sha256').update(body).digest('hex');
    const client = fixture({
      [`${api}/releases/latest`]: () =>
        Response.json({ ...release, assets: [{ ...asset, digest, size: body.length }] }),
      [assetApi]: () => new Response(body),
    });
    await expect(fetchGitHubExtension(page, client)).rejects.toThrow();
  }
});

test('the same repository can ship a new tag, while replacement releases and name reuse cannot change installed pins', async () => {
  const client = fixture();
  expect((await fetchGitHubExtension(page, { ...client, previous: source })).source).toEqual(source);
  expect(() =>
    assertGitHubExtensionUpdate(source, { ...source, tag: 'v1.1.0', assetId: 36, releaseId: 30 }),
  ).not.toThrow();
  for (const change of [
    { repositoryId: 29 },
    { assetId: 31 },
    { releaseId: 99 },
    { sha256: 'a'.repeat(64) },
    { repository: 'other/repo' },
  ]) {
    const client = fixture();
    await expect(fetchGitHubExtension(page, { ...client, previous: { ...source, ...change } })).rejects.toThrow();
    expect(client.calls.some(({ url }) => url === assetApi)).toBe(false);
  }
  for (const change of [{ url: cdn }, { sha256: 'invalid' }, { repositoryId: -1 }, { token: 'extra' }]) {
    expect(isGitHubExtensionSource({ ...source, ...change })).toBe(false);
  }
});

test('GitHub quota errors stop at the failed release, repository, asset or storage request', async () => {
  const latest = `${api}/releases/latest`;
  const reset = Math.floor(Date.now() / 1000) + 900;
  const utc = new Date(reset * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC');
  const routes = [latest, api, assetApi, cdn];
  for (const [index, route] of routes.entries()) {
    const client = fixture({
      [assetApi]: () => Response.redirect(cdn),
      [route]: () =>
        new Response('private', {
          status: index % 2 === 0 ? 403 : 429,
          headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset), 'retry-after': '1' },
        }),
    });
    const result = fetchGitHubExtension(page, client);
    await expect(result).rejects.toThrow(
      `GitHub is rate limiting release requests. Try again after ${utc} or open a local .rezext file.`,
    );
    await expect(result).rejects.not.toThrow('private');
    await expect(result).rejects.not.toThrow('sig=');
    expect(client.calls.map(({ url }) => url)).toEqual(routes.slice(0, index + 1));
  }
});

test('a GitHub denial, missing release or missing package stays distinct from a quota error', async () => {
  const endpoint = `${api}/releases/latest`;
  for (const [response, message] of [
    [new Response(null, { status: 403 }), 'denied access'],
    [new Response(null, { status: 403, headers: { 'x-ratelimit-remaining': '10' } }), 'denied access'],
    [new Response(null, { status: 404, headers: { 'x-ratelimit-remaining': '0' } }), 'HTTP 404'],
    [Response.json({ ...release, assets: [] }), 'one .rezext asset'],
    [new Response(null, { status: 429 }), 'rate limiting release requests. Try again later'],
  ] as const) {
    const client = fixture({ [endpoint]: () => response });
    await expect(fetchGitHubExtension(page, client)).rejects.toThrow(message);
    expect(client.calls).toHaveLength(1);
  }
});

test('rate limits, metadata bounds and cancellation stop the request before it reads another resource', async () => {
  const endpoint = `${api}/releases/latest`;
  const limited = fixture({
    [endpoint]: () => new Response(null, { status: 403, headers: { 'x-ratelimit-remaining': '0' } }),
  });
  await expect(fetchGitHubExtension(page, limited)).rejects.toThrow('rate limiting');
  const oversized = fixture({ [endpoint]: () => new Response(new Uint8Array(1024 * 1024 + 1)) });
  await expect(fetchGitHubExtension(page, oversized)).rejects.toThrow('size limit');
  const abort = new AbortController();
  const client = fixture({
    [endpoint]: () => {
      abort.abort();
      return Response.json(release);
    },
  });
  await expect(fetchGitHubExtension(page, { ...client, signal: abort.signal })).rejects.toThrow();
  await expect(fetchGitHubExtension(page, { ...client, signal: abort.signal })).rejects.toThrow();
  expect(client.calls).toHaveLength(1);
});

test('the local registry requires a fresh review for a changed release and retains the verified update offline', async () => {
  const root = join(import.meta.dir, '..', '.temp');
  await mkdir(root, { recursive: true });
  const profile = await mkdtemp(join(root, 'github-extension-'));
  try {
    const upgrade = { ...manifest, version: '1.0.1' };
    const content = new TextEncoder().encode(JSON.stringify(upgrade));
    const nextRelease = {
      ...release,
      id: 22,
      tag_name: 'v1.0.1',
      assets: [
        {
          ...asset,
          id: 31,
          size: content.length,
          digest: 'sha256:' + createHash('sha256').update(content).digest('hex'),
          browser_download_url: source.url.replace('v1.0.0', 'v1.0.1'),
        },
      ],
    };
    let latest = release;
    const client = fixture({
      [`${api}/releases/latest`]: () => Response.json(latest),
      [`${api}/releases/assets/31`]: () => new Response(content),
    });
    const registry = new ExtensionRegistry(profile, client.fetch);
    const request = { kind: 'github' as const, url: page };
    const first = await registry.review(request);

    // A tag published after the initial review cannot replace what the player chose.
    latest = nextRelease;
    await expect(registry.review(request, undefined, first.revision)).rejects.toThrow('Review');
    expect((await registry.list()).extensions).toEqual([]);
    latest = release;
    await registry.review(request, undefined, first.revision);
    latest = { ...release, id: 23 };
    await expect(registry.review(request)).rejects.toThrow('changed');
    latest = nextRelease;
    const reviewed = await registry.review(request);
    expect(reviewed.replaces?.version).toBe('1.0.0');
    await registry.review(request, undefined, reviewed.revision);
    latest = release;
    await expect(registry.review(request)).rejects.toThrow('newer');

    // A fresh host reads the saved bytes and receipt without contacting GitHub.
    const offline = fixture();
    const state = await new ExtensionRegistry(profile, offline.fetch).list();
    expect(state.issues).toEqual([]);
    expect(state.extensions).toHaveLength(1);
    expect(state.extensions[0].manifest).toEqual(upgrade);
    expect(state.extensions[0].source).toMatchObject({ tag: 'v1.0.1', assetId: 31, releaseId: 22 });
    expect(offline.calls).toHaveLength(0);
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
});

test('curator inspection re-fetches the exact asset and rejects a recreated GitHub repository or forged signature', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const provenance = {
    accountId: '00000000-0000-8000-8000-000000000123',
    publicKey: publicKey.export({ format: 'jwk' }).x!,
    signature: '',
  };
  const input: ExtensionSubmission = {
    package: {
      id: manifest.id,
      kind: 'workbench-extension',
      title: manifest.name,
      publisher: 'Studio',
      summary: 'Guide',
    },
    artifact: { ...source, size: bytes.length },
    content: Buffer.from(bytes).toString('base64url'),
    provenance,
  };
  const signed = extensionRelease(manifest, input.artifact, provenance);
  provenance.signature = sign(null, Buffer.from(extensionSigningPayload(signed)), privateKey).toString('base64url');
  expect((await inspectSubmission(input, fixture().fetch)).release).toEqual(signed);
  const recreated = fixture({ [api]: () => Response.json({ ...project, id: 12345 }) });
  await expect(inspectSubmission(input, recreated.fetch)).rejects.toThrow('differs');
  await expect(
    inspectSubmission({ ...input, provenance: { ...provenance, signature: 'A'.repeat(86) } }, fixture().fetch),
  ).rejects.toThrow('invalid');
});
