import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  artifactSources,
  classifyArtifactSource,
  consumeArtifact,
  downloadVerifiedBytes,
  githubReleaseUrl,
  groupArtifacts,
} from '../src/artifacts.ts';

const asset = { owner: 'harbour', repo: 'lights', tag: 'lighting/v2.1', file: 'signal lamp.glb' };
const url = githubReleaseUrl(asset);
const mirror = 'https://cdn.example.test/models/lantern';
const bytes = 'LAMP';
const sha256 = createHash('sha256').update(bytes).digest('hex');
const primary = { url, size: bytes.length, sha256 };
const file = { ...primary, mirrors: [mirror] };
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });

test('classifies an exact GitHub release file separately from ordinary public HTTPS and project pages', () => {
  expect(url).toBe('https://github.com/harbour/lights/releases/download/lighting%2Fv2.1/signal%20lamp.glb');
  expect(classifyArtifactSource(url)).toEqual({ kind: 'github-release', url, ...asset });
  expect(classifyArtifactSource(mirror)).toEqual({ kind: 'https', url: mirror });
  for (const invalid of [
    'https://github.com/harbour/lights/releases/latest',
    'https://github.com/harbour/lights/releases/download/v1/a%2Fb',
    'https://github.com/harbour/lights/releases/download/v1/%GG',
    'https://127.0.0.1/local',
    'https://[::1]/local',
    'https://user@site.example/x',
    'http://site.example/x',
    mirror + '#file',
    mirror + '\u202e',
  ])
    expect(classifyArtifactSource(invalid)).toBeUndefined();
  expect(() => githubReleaseUrl({ ...asset, file: '../another' })).toThrow();
});

test('only matching byte identities form a mirror set and publication order survives URL deduplication', () => {
  const other = { url: mirror + '-2', size: 4, sha256: '0'.repeat(64) };
  expect(
    groupArtifacts([
      primary,
      other,
      { ...primary, url: mirror },
      { ...primary, url: mirror, sha256: sha256.toUpperCase() },
    ]),
  ).toEqual([file, other]);
  expect(() => groupArtifacts([primary, { ...primary, size: 3, url: mirror }])).toThrow();
  expect(() => groupArtifacts([primary, { ...primary, sha256: other.sha256 }])).toThrow();
  expect(() => artifactSources({ ...file, mirrors: [url] })).toThrow();
  expect(() => artifactSources({ ...file, mirrors: Array.from({ length: 5 }, (_, i) => mirror + i) })).toThrow();
});

test('a verified transfer follows a GitHub asset redirect without retaining a signed URL or leaking credentials', async () => {
  const signed = 'https://release-assets.githubusercontent.com/harbour?temporary=opaque';
  const seen: string[] = [];
  const fetcher = (async (input, init) => {
    seen.push(String(input));
    expect(init?.credentials).toBe('omit');
    expect(init?.redirect).toBe('manual');
    return String(input) === url ? redirect(signed) : new Response(bytes);
  }) as typeof fetch;
  const result = await downloadVerifiedBytes(file, { fetcher });
  expect(seen).toEqual([url, signed]);
  expect(result.source.url).toBe(url);
  expect(new TextDecoder().decode(result.bytes)).toBe(bytes);
});

test('source failures can fall back but cannot introduce an unreviewed host or accept unverified bytes', async () => {
  for (const bad of [
    redirect('https://other.example.test/copy'),
    new Response('wrong'),
    new Response('fake'),
    new Response('x'),
    new Response(null, { status: 404 }),
  ]) {
    const seen: string[] = [];
    const fetcher = (async (input) => {
      seen.push(String(input));
      return String(input) === url ? bad : new Response(bytes);
    }) as typeof fetch;
    const result = await downloadVerifiedBytes(file, { fetcher });
    expect(seen).toEqual([url, mirror]);
    expect(result.source.url).toBe(mirror);
    expect(new TextDecoder().decode(result.bytes)).toBe(bytes);
  }
  await expect(
    downloadVerifiedBytes(file, { fetcher: (async () => new Response('fake')) as typeof fetch }),
  ).rejects.toThrow('digest');
});

test('limits, cancellation and local write failure stop all subsequent source attempts', async () => {
  let attempts = 0;
  const fetcher = (async () => {
    attempts++;
    return new Response(bytes);
  }) as typeof fetch;
  await expect(downloadVerifiedBytes(file, { fetcher, maxBytes: 3 })).rejects.toThrow();
  await expect(
    downloadVerifiedBytes({ ...file, mirrors: ['http://backup.example.test/'] }, { fetcher }),
  ).rejects.toThrow();
  expect(attempts).toBe(0);
  await expect(
    consumeArtifact(file, { fetcher }, async () => {
      throw new Error('Disk full');
    }),
  ).rejects.toThrow('Disk full');
  expect(attempts).toBe(1);
  const controller = new AbortController();
  await expect(
    downloadVerifiedBytes(file, {
      signal: controller.signal,
      fetcher: (async () => {
        attempts++;
        controller.abort(new Error('Stopped'));
        return new Response('fake');
      }) as typeof fetch,
    }),
  ).rejects.toThrow('Stopped');
  expect(attempts).toBe(2);
});
