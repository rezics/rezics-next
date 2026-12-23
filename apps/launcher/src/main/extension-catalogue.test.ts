import { fixtureAccess } from '../../scripts/device-access-fixture';
import type { ExtensionManifest } from '@rezics/launcher-contract';
import { extensionRelease, extensionSigningPayload } from '@rezics/launcher-contract/registry';
import { createLauncher } from '@rezics/launcher-core';
import { expect, mock, test } from 'bun:test';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { workbenchRpc } from './workbench-rpc';

const pkg = { id: 'north.guide', kind: 'workbench-extension', title: 'Guide', summary: '', publisher: 'North' };
const endpoint = 'https://catalog.example.invalid/v1';
const packages = endpoint + '/launcher/packages';
const versions = packages + '/' + pkg.id + '/releases';
const owner = '10000000-0000-4000-8000-000000000000';
const repository = 'north/guide';
const github = 'https://api.github.com/repos/' + repository;

function signed(major: number) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const version = major + '.0.0';
  const tag = 'v' + version;
  const manifest: ExtensionManifest = {
    id: pkg.id,
    name: pkg.title,
    version,
    schemaVersion: 1,
    contributes: {
      settings: [{ id: 'tooltips', title: 'Tooltips', default: true }],
      ...(major > 1 && { games: [{ id: 'map', title: 'Map', executable: 'Map.exe' }] }),
    },
    ...(major > 1 && { dependencies: [{ id: 'north.routes', version: '^1.0.0' }] }),
  };
  const content = JSON.stringify(manifest);
  const release = extensionRelease(
    manifest,
    {
      kind: 'github',
      repository,
      tag,
      repositoryId: 13,
      releaseId: 20 + major,
      assetId: 30 + major,
      asset: 'guide.rezext',
      url: 'https://github.com/' + repository + '/releases/download/' + tag + '/guide.rezext',
      size: Buffer.byteLength(content),
      sha256: createHash('sha256').update(content).digest('hex'),
    },
    { accountId: owner, publicKey: publicKey.export({ format: 'jwk' }).x!, signature: '' },
  );
  function signRelease() {
    release.provenance.signature = sign(null, Buffer.from(extensionSigningPayload(release)), privateKey).toString(
      'base64url',
    );
    return { packageId: pkg.id, releaseId: tag, signature: release.provenance.signature };
  }
  return { content, release, ref: signRelease(), signRelease };
}

async function fixture() {
  const temp = join(import.meta.dir, '../../.temp');
  await mkdir(temp, { recursive: true });
  const dataDir = await mkdtemp(join(temp, 'extension-listing-'));
  const calls: { url: string; options: RequestInit | undefined }[] = [];
  const server = {
    current: signed(1),
    state: 'published',
    projectId: 13,
    revokeOnDownload: false,
    offline: false,
  };
  const fetcher = (async (input, options) => {
    const url = String(input);
    calls.push({ url, options });
    if (server.offline) throw new Error('Offline');
    const { release, content } = server.current;
    const { artifact } = release;
    if (url.startsWith(packages + '?')) return Response.json({ items: [pkg], nextCursor: 'another' });
    if (url === packages + '/' + pkg.id) return Response.json(pkg);
    if (url === versions) return Response.json({ items: [release], nextCursor: null });
    if (url === versions + '/' + release.id + '/status')
      return Response.json({
        release,
        state: server.state,
        ...(server.state === 'revoked' && { reason: 'Compromised signing key' }),
      });
    if (url === versions + '/' + release.id + '/reports') return Response.json({ reportId: owner }, { status: 201 });
    if (url === github) return Response.json({ id: server.projectId, full_name: repository, private: false });
    if (url === github + '/releases/tags/' + release.id)
      return Response.json({
        id: artifact.releaseId,
        draft: false,
        prerelease: false,
        tag_name: release.id,
        assets: [
          {
            id: artifact.assetId,
            name: artifact.asset,
            size: artifact.size,
            state: 'uploaded',
            browser_download_url: artifact.url,
          },
        ],
      });
    if (url === github + '/releases/assets/' + artifact.assetId) {
      if (server.revokeOnDownload) server.state = 'revoked';
      return new Response(content);
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;
  const authorize = mock(async (_scopes: readonly string[]) => ({
    accountId: owner,
    signal: new AbortController().signal,
    ...fixtureAccess(endpoint, 'fixture-report'),
  }));
  function open() {
    const { workbench } = createLauncher({
      catalogUrl: endpoint,
      dataDir,
      webUrl: 'https://web.example.invalid',
      launcherVersion: '0.1.0',
      fetch: fetcher,
      openExternal: async () => {},
    });
    return workbenchRpc(
      workbench,
      async () => null,
      () => {},
      () => {},
      authorize,
    ).handlers;
  }
  return { server, open, calls, authorize, dispose: () => rm(dataDir, { recursive: true, force: true }) };
}

test('listed installs verify signed metadata, preserve the old copy on revocation and roll back offline', async () => {
  const { server, open, calls, authorize, dispose } = await fixture();
  try {
    const api = open();
    expect((await api.searchExtensionCatalogue('Gui')).items).toEqual([pkg]);
    expect(calls[0]?.url).toBe(packages + '?kind=workbench-extension&q=Gui');
    const original = server.current;
    const versionsPage = await api.listExtensionVersions(pkg.id);
    expect(versionsPage.items[0]?.proof.signature).toBe(original.ref.signature);
    const review = await api.previewListedExtension(original.ref);
    expect(review.source).toMatchObject({ catalogue: { publisher: 'North', ...original.release.provenance } });
    expect((await api.listWorkbenchExtensions()).extensions).toHaveLength(0);
    await api.installWorkbenchExtension(review.revision);

    server.current = signed(2);
    const update = await api.previewListedExtension(server.current.ref);
    expect(update.dependencyPlan?.blocked).toBe(true);
    expect(update.permissions?.added).toMatchObject([{ kind: 'games', executable: 'Map.exe' }]);
    server.revokeOnDownload = true;
    await expect(api.installWorkbenchExtension(update.revision)).rejects.toThrow('Compromised signing key');
    expect((await api.listWorkbenchExtensions()).extensions[0]?.manifest.version).toBe('1.0.0');
    server.revokeOnDownload = false;
    server.current = signed(3);
    server.state = 'published';
    const newer = await api.previewListedExtension(server.current.ref);
    await api.installWorkbenchExtension(newer.revision);
    server.state = 'withdrawn';
    expect((await api.checkExtensionListing(server.current.ref)).state).toBe('withdrawn');
    await expect(api.previewListedExtension(server.current.ref)).rejects.toThrow('withdrawn');

    const count = calls.length;
    server.offline = true;
    const offline = open();
    const installed = (await offline.listWorkbenchExtensions()).extensions[0]!;
    expect(installed.rollback?.source).toMatchObject({ catalogue: { signature: original.ref.signature } });
    const restored = await offline.editWorkbenchExtension({
      action: 'rollback',
      id: pkg.id,
      revision: installed.revision,
    });
    expect(restored.extensions[0]?.manifest.version).toBe('1.0.0');
    expect(calls).toHaveLength(count);
    expect(authorize).not.toHaveBeenCalled();
    for (const { options } of calls) {
      expect(options?.credentials).toBe('omit');
      expect(new Headers(options?.headers).has('authorization')).toBe(false);
    }
  } finally {
    await dispose();
  }
});

test('a listing cannot substitute a repository or omit a signed permission, even with the same asset digest', async () => {
  const { server, open, dispose } = await fixture();
  try {
    const api = open();
    const { ref, release, signRelease } = server.current;
    server.projectId++;
    await expect(api.previewListedExtension(ref)).rejects.toThrow('signed release');
    server.projectId--;
    release.permissions = [];
    await expect(api.listExtensionVersions(pkg.id)).rejects.toThrow('invalid or unsigned');
    const altered = signRelease();
    await expect(api.previewListedExtension(ref)).rejects.toThrow('listing changed');
    await expect(api.previewListedExtension(altered)).rejects.toThrow('signed release');
    await expect(api.installWorkbenchExtension('unreviewed')).rejects.toThrow('Review');
  } finally {
    await dispose();
  }
});

test('reporting checks account and exact signed release and sends credentials only with the report', async () => {
  const { server, open, calls, authorize, dispose } = await fixture();
  try {
    const api = open();
    const { ref } = server.current;
    await expect(api.reportExtensionListing(ref, 'Problem', 'another-account')).rejects.toThrow('Account changed');
    await expect(api.reportExtensionListing(ref, 'Problem\nwith release', owner)).rejects.toThrow('one line');
    expect(calls).toHaveLength(0);
    await api.reportExtensionListing(ref, ' Wrong publisher ', owner);
    expect(authorize).toHaveBeenCalledWith(['launcher:report']);
    expect(calls).toHaveLength(2);
    expect(new Headers(calls[0]?.options?.headers).has('authorization')).toBe(false);
    const report = calls[1]!;
    expect(report.url).toBe(versions + '/v1.0.0/reports');
    expect(report.options).toMatchObject({ method: 'POST', redirect: 'error', body: '{"reason":"Wrong publisher"}' });
    const headers = new Headers(report.options?.headers);
    expect(headers.get('authorization')).toBe('DPoP fixture-report');
    expect(headers.get('idempotency-key')).toMatch(/^"[a-f0-9-]{36}"$/u);
  } finally {
    await dispose();
  }
});
