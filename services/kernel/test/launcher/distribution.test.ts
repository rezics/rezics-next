import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createHash, generateKeyPairSync, randomUUID, sign, verify } from 'node:crypto';
import { validateExtensionManifest } from '@rezics/launcher-contract';
import {
  extensionRelease,
  extensionSigningPayload,
  type ExtensionSubmission,
} from '@rezics/launcher-contract/registry';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { newId } from '../../src/route/route.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { createRealAccess } from '../semantic/real-access.ts';
import { checkGrowth, openGrowthDatabase } from '../support/growth.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

async function distributionFixture() {
  const database = process.env.DATABASE_URL;
  if (!database) throw new Error('DATABASE_URL must name the migrated test database');
  const growth = await openGrowthDatabase(database);
  const pool = growth.pool;
  try {
    const accounts = { steward: newId(0x7102), outsider: newId(0x7103) };
    const auth = await createRealAccess(pool, accounts, [
      'exposure:open',
      'launcher:read',
      'launcher:report',
      'launcher:observe',
      'launcher:submit',
      'launcher:moderate',
      'launcher:revoke',
      'launcher:publish',
      'launcher:withdraw',
      'subject:create',
    ]);
    await bootstrapRelease(pool, bundledRelease);
    for (const action of [
      'exposure:open',
      'launcher:publish',
      'launcher:withdraw',
      'launcher:moderate',
      'launcher:revoke',
      'subject:create',
    ])
      await auth.grant(PLATFORM_RESOURCE, 'steward', action);
    let clockOffsetMs = 0;
    const kernel = createKernel({
      pool,
      access: auth.access,
      routeKey: new Uint8Array(32).fill(31),
      receiptKeys: testReceiptKeys(),
      requestDeadlineMs: 30_000,
      writeRate: auth.writeRate,
      ratePeer: () => '127.0.0.1',
      clock: () => new Date(Date.now() + clockOffsetMs),
    });
    function send(
      persona: 'anonymous' | 'steward' | 'outsider',
      method: 'GET' | 'POST',
      path: string,
      body?: unknown,
      key = randomUUID(),
      bearer?: string,
    ) {
      return kernel.handle(
        new Request(`http://kernel.test${path}`, {
          method,
          headers: {
            ...(persona === 'anonymous' ? {} : { authorization: `Bearer ${bearer ?? auth.bearer(persona)}` }),
            ...(method === 'POST' ? { 'idempotency-key': JSON.stringify(key) } : {}),
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    }
    return {
      growth,
      pool,
      auth,
      accounts,
      send,
      setClockOffset: (offset: number) => {
        clockOffsetMs = offset;
      },
      close: () => growth.close(),
    };
  } catch (error) {
    await growth.close();
    throw error;
  }
}

let fixture: Awaited<ReturnType<typeof distributionFixture>>;

beforeAll(async () => {
  fixture = await distributionFixture();
}, 120_000);

afterAll(async () => fixture?.close());

const collection = '/v1/launcher/packages';
const label = `launcher-${process.pid}`;
const pkg = {
  id: `${label}.guide`,
  kind: 'overlay-panel',
  title: 'Overlay Guide',
  publisher: 'REZICS',
  summary: 'A guide panel for the Overlay.',
};
const packagePath = `${collection}/${pkg.id}`;
const releases = `${packagePath}/releases`;
const guide = {
  packageId: pkg.id,
  id: 'guide-1',
  version: '1.0.0',
  compatibility: { kind: 'overlay-panel', launcherRange: '^1.0.0' },
  artifact: {
    url: 'https://example.test/guide.json',
    mirrors: [
      'https://github.com/example/guide/releases/download/v1/guide.json',
      'https://backup.example.test/guide.json',
    ],
    size: 123,
    sha256: 'a'.repeat(64),
  },
  requires: [],
};

async function status(response: Response, expected: number, code?: string) {
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(expected);
  if (code) expect(body.code).toBe(code);
  return body;
}

test('curated releases use native authorization, immutable publish, exact read and withdrawal', async () => {
  const path = `${releases}/${guide.id}`;
  const body = { package: pkg, release: guide };
  await status(await fixture.send('steward', 'POST', '/v1/platform/exposure/launcher_distribution:open'), 200);
  await status(await fixture.send('anonymous', 'POST', releases, body), 401, 'authentication_required');
  await status(await fixture.send('outsider', 'POST', releases, body), 403, 'forbidden');
  await status(
    await fixture.send('steward', 'POST', releases, {
      package: pkg,
      release: { ...guide, artifact: { ...guide.artifact, size: 16_385 } },
    }),
    400,
    'invalid_request',
  );
  const mod = { ...pkg, id: `${label}.fabric`, kind: 'minecraft-mod', title: 'Fixture Mod' };
  const publishMod = (size: number, license = 'MIT') =>
    fixture.send('steward', 'POST', `${collection}/${mod.id}/releases`, {
      package: mod,
      release: {
        ...guide,
        packageId: mod.id,
        compatibility: {
          kind: 'minecraft-mod',
          gameVersion: '1.21',
          loader: 'fabric',
          workshop: { license, changes: 'Fix generation in existing worlds.' },
        },
        artifact: { url: 'https://example.test/mod.jar', size, sha256: 'b'.repeat(64) },
      },
    });
  await status(await publishMod(32, '  '), 400, 'invalid_request');
  await status(await publishMod(2 * 1024 ** 3 + 1), 400, 'invalid_request');
  await status(await publishMod(2 * 1024 ** 3), 201);

  for (const mirrors of [
    [guide.artifact.url],
    ['https://EXAMPLE.test:443/guide.json'],
    ['https://user:password@example.test/panel'],
    ['http://fallback.example.test/panel'],
    ['https://github.com/example/panel/releases/latest'],
    Array.from({ length: 5 }, (_, index) => 'https://backup.example.test/' + index),
  ]) {
    await status(
      await fixture.send('steward', 'POST', releases, {
        package: pkg,
        release: { ...guide, artifact: { ...guide.artifact, mirrors } },
      }),
      400,
      'invalid_request',
    );
  }

  const key = randomUUID();
  expect(await status(await fixture.send('steward', 'POST', releases, body, key), 201)).toEqual(guide);
  expect(await status(await fixture.send('steward', 'POST', releases, body, key), 201)).toEqual(guide);
  await status(
    await fixture.send(
      'steward',
      'POST',
      releases,
      {
        package: pkg,
        release: { ...guide, artifact: { ...guide.artifact, sha256: 'b'.repeat(64) } },
      },
      key,
    ),
    422,
    'idempotency_conflict',
  );
  await status(await fixture.send('steward', 'POST', releases, body), 409, 'conflict');
  expect(await status(await fixture.send('anonymous', 'GET', packagePath), 200)).toEqual(pkg);
  expect(
    await status(await fixture.send('anonymous', 'GET', `${collection}?kind=overlay-panel&q=OVERLAY`), 200),
  ).toEqual({
    items: [pkg],
    nextCursor: null,
  });
  const fetched = await fixture.send('anonymous', 'GET', path);
  expect(fetched.headers.get('cache-control')).toBe('no-store');
  expect(await status(fetched, 200)).toEqual(guide);

  const utilityPackage = { ...pkg, id: `${label}.utility`, title: 'Utility Panel' };
  const utilityRelease = { ...guide, packageId: utilityPackage.id };
  expect(
    await status(
      await fixture.send('steward', 'POST', `${collection}/${utilityPackage.id}/releases`, {
        package: utilityPackage,
        release: utilityRelease,
      }),
      201,
    ),
  ).toEqual(utilityRelease);
  const update = {
    ...guide,
    id: 'guide-2',
    version: '1.1.0',
    requires: [{ packageId: utilityPackage.id, releaseId: utilityRelease.id }],
  };
  expect(await status(await fixture.send('steward', 'POST', releases, { package: pkg, release: update }), 201)).toEqual(
    update,
  );
  await status(await fixture.send('outsider', 'POST', `${path}:withdraw`), 403, 'forbidden');
  await status(
    await fixture.send('steward', 'POST', `${collection}/${utilityPackage.id}/releases/${utilityRelease.id}:withdraw`),
    200,
  );
  await status(
    await fixture.send('steward', 'POST', releases, {
      package: pkg,
      release: { ...update, id: 'guide-3', version: '1.2.0' },
    }),
    409,
    'conflict',
  );
  await status(await fixture.send('steward', 'POST', `${path}:withdraw`), 200);
  await status(await fixture.send('steward', 'POST', `${path}:withdraw`), 200);
  await status(await fixture.send('anonymous', 'GET', path), 404, 'not_found');
  expect(await status(await fixture.send('anonymous', 'GET', releases), 200)).toEqual({
    items: [update],
    nextCursor: null,
  });

  await status(await fixture.send('steward', 'POST', `${releases}/${update.id}:withdraw`), 200);
  await status(await fixture.send('anonymous', 'GET', packagePath), 404, 'not_found');
  expect(
    await status(await fixture.send('anonymous', 'GET', `${collection}?kind=overlay-panel&q=OVERLAY`), 200),
  ).toEqual({
    items: [],
    nextCursor: null,
  });
  await status(await fixture.send('steward', 'POST', releases, body), 409, 'conflict');
}, 120_000);

test('publishes and reads an exact native game release with a build larger than 4 GiB', async () => {
  const game = { ...pkg, id: `${label}.puzzle`, kind: 'native-game', title: 'Fixture Puzzle' };
  const gameReleases = `${collection}/${game.id}/releases`;
  const release = {
    packageId: game.id,
    id: 'v1.0.0',
    version: '1.0.0',
    compatibility: { kind: 'native-game' },
    requires: [],
    provenance: {
      repository: 'https://github.com/example/fixture-puzzle',
      commit: 'a'.repeat(40),
      license: 'MIT',
    },
    artifacts: [
      {
        platform: 'linux',
        arch: 'x64',
        url: 'https://example.test/puzzle-linux',
        saves: { directory: 'saves/linux', format: 'puzzle-1', portable: true },
        size: 128,
        sha256: 'b'.repeat(64),
      },
      {
        platform: 'win32',
        arch: 'arm64',
        url: 'https://example.test/puzzle-windows.exe',
        mirrors: ['https://github.com/example/fixture-puzzle/releases/download/v1.0.0/puzzle-windows.exe'],
        size: 4 * 1024 ** 3 + 1,
        sha256: 'c'.repeat(64),
      },
    ],
  };
  const exactPath = `${gameReleases}/${release.id}`;
  await status(await fixture.send('steward', 'POST', '/v1/platform/exposure/launcher_distribution:open'), 200);
  await status(await fixture.send('outsider', 'POST', gameReleases, { package: game, release }), 403, 'forbidden');
  for (const invalid of [
    ...[0, 1.5, Number.MAX_SAFE_INTEGER + 1].map((size) => ({
      ...release,
      artifacts: [{ ...release.artifacts[0], size }],
    })),
    { ...release, provenance: { ...release.provenance, repository: `${release.provenance.repository}/tree/main` } },
    { ...release, provenance: { ...release.provenance, commit: 'main' } },
    { ...release, provenance: { ...release.provenance, license: 'CC-BY-NC-4.0' } },
    {
      ...release,
      artifacts: [
        { ...release.artifacts[0], saves: { directory: 'saves/../cache', format: 'puzzle-1', portable: true } },
      ],
    },
    { ...release, artifacts: [release.artifacts[0], { ...release.artifacts[1], platform: 'linux', arch: 'x64' }] },
    { ...release, artifacts: [{ ...release.artifacts[0], url: 'https://user@example.test/puzzle' }] },
    { ...release, artifacts: [{ ...release.artifacts[0], mirrors: ['https://example.test/puzzle-linux'] }] },
    { ...release, requires: [{ packageId: pkg.id, releaseId: guide.id }] },
    { ...release, packageId: pkg.id },
  ]) {
    await status(
      await fixture.send('steward', 'POST', gameReleases, { package: game, release: invalid }),
      400,
      'invalid_request',
    );
  }

  const key = randomUUID();
  const body = { package: game, release };
  expect(await status(await fixture.send('steward', 'POST', gameReleases, body, key), 201)).toEqual(release);
  expect(await status(await fixture.send('steward', 'POST', gameReleases, body, key), 201)).toEqual(release);
  const changed = {
    ...body,
    release: { ...release, artifacts: release.artifacts.map((artifact) => ({ ...artifact, sha256: 'd'.repeat(64) })) },
  };
  await status(await fixture.send('steward', 'POST', gameReleases, changed, key), 422, 'idempotency_conflict');
  await status(await fixture.send('steward', 'POST', gameReleases, changed), 409, 'conflict');
  expect(
    await status(await fixture.send('anonymous', 'GET', `${collection}?kind=native-game&q=Fixture%20Puzzle`), 200),
  ).toEqual({ items: [game], nextCursor: null });
  expect(await status(await fixture.send('anonymous', 'GET', exactPath), 200)).toEqual(release);
  expect(await status(await fixture.send('anonymous', 'GET', gameReleases), 200)).toEqual({
    items: [release],
    nextCursor: null,
  });
  await status(await fixture.send('steward', 'POST', `${exactPath}:withdraw`), 200);
  await status(await fixture.send('anonymous', 'GET', exactPath), 404, 'not_found');
  expect(
    await status(await fixture.send('anonymous', 'GET', `${collection}?kind=native-game&q=Fixture%20Puzzle`), 200),
  ).toEqual({ items: [], nextCursor: null });
  const replacement = { ...release, id: 'replacement' };
  await status(await fixture.send('steward', 'POST', gameReleases, { package: game, release: replacement }), 201);
  expect(await status(await fixture.send('anonymous', 'GET', gameReleases + '/replacement'), 200)).toEqual(replacement);
  await status(await fixture.send('anonymous', 'GET', exactPath), 404, 'not_found');
}, 120_000);

test('hands off the exact published build with a direct platform grant and resolves the bounded proof privately', async () => {
  const gate = 'launcher_release_handoff';
  const packageId = `${label}.handoff-puzzle`;
  const releaseId = 'fixture-v1+x64';
  const version = '1.0.0';
  const path = `${collection}/${packageId}/releases/${encodeURIComponent(releaseId)}`;
  const createPath = `${path}/handoff`;
  const resolvePath = '/v1/launcher/handoff/resolve';
  const publicSubject = async (title: string) =>
    (
      await status(
        await fixture.send('steward', 'POST', '/v1/subjects', {
          type: 'schema:VideoGame',
          labels: { en: title },
        }),
        201,
      )
    ).subject.id as string;
  const subjectId = await publicSubject('Handoff fixture');
  const wrongSubjectId = await publicSubject('Other handoff fixture');
  const artifacts = [
    { platform: 'linux', arch: 'x64', size: 128, sha256: 'b'.repeat(64) },
    { platform: 'win32', arch: 'arm64', size: Number.MAX_SAFE_INTEGER, sha256: 'c'.repeat(64) },
  ];
  await status(await fixture.send('steward', 'POST', '/v1/platform/exposure/launcher_distribution:open'), 200);
  await status(
    await fixture.send('steward', 'POST', `${collection}/${packageId}/releases`, {
      package: { ...pkg, id: packageId, kind: 'native-game', subjectId },
      release: {
        packageId,
        id: releaseId,
        version,
        compatibility: { kind: 'native-game' },
        requires: [],
        provenance: {
          repository: 'https://github.com/example/fixture-puzzle',
          commit: 'a'.repeat(40),
          license: 'MIT',
        },
        artifacts: artifacts.map((artifact) => ({ ...artifact, url: `https://example.test/${artifact.platform}` })),
      },
    }),
    201,
  );

  const bySubject = async (id: string, viewer: 'anonymous' | 'steward' = 'anonymous') =>
    status(await fixture.send(viewer, 'GET', `${collection}?kind=native-game&subjectId=${id}`), 200);
  for (const viewer of ['anonymous', 'steward'] as const)
    expect((await bySubject(subjectId, viewer)).items).toEqual([
      { ...pkg, id: packageId, kind: 'native-game', subjectId },
    ]);
  expect(await bySubject(wrongSubjectId)).toEqual({ items: [], nextCursor: null });
  const issue = { subjectId, version };
  const directGrant = `gate:${gate}`;
  await fixture.auth.grant(PLATFORM_RESOURCE, 'outsider', 'gate:any');
  await status(await fixture.send('steward', 'POST', `/v1/platform/exposure/${gate}:open`), 403, 'forbidden');
  for (const persona of ['anonymous', 'outsider', 'steward'] as const) {
    const denied = await fixture.send(persona, 'POST', createPath, issue);
    expect(denied.headers.get('cache-control')).toBe('private, no-store');
    await status(denied, 403, 'platform_closed');
    const discovery = await status(await fixture.send(persona, 'GET', '/v1/platform/exposure'), 200);
    expect(discovery.admitted).not.toContain(gate);
  }
  await fixture.auth.grant(PLATFORM_RESOURCE, 'steward', directGrant);
  const discovery = await status(await fixture.send('steward', 'GET', '/v1/platform/exposure'), 200);
  expect(discovery.admitted).toContain(gate);
  const unscoped = await fixture.auth.bearerFor('steward', ['subject:create']);
  await status(
    await fixture.send('steward', 'POST', createPath, issue, randomUUID(), unscoped),
    403,
    'platform_closed',
  );
  await status(
    await fixture.send('steward', 'POST', createPath, { subjectId: wrongSubjectId, version }),
    404,
    'not_found',
  );
  await status(await fixture.send('steward', 'POST', createPath, { subjectId, version: '2.0.0' }), 404, 'not_found');
  await status(await fixture.send('steward', 'POST', `${path}-wrong/handoff`, issue), 404, 'not_found');
  await status(
    await fixture.send('steward', 'POST', createPath, { ...issue, artifactUrl: 'https://example.test/other' }),
    400,
    'invalid_request',
  );
  const created = await fixture.send('steward', 'POST', createPath, issue);
  expect(created.headers.get('cache-control')).toBe('private, no-store');
  const { ticket } = await status(created, 200);
  expect(typeof ticket).toBe('string');
  const proof = JSON.parse(Buffer.from(ticket.split('.')[0], 'base64url').subarray(2).toString('utf8'));
  expect(proof).toEqual({ packageId, releaseId, subjectId, version, artifacts, expiresAt: expect.any(Number) });

  const request = { packageId, releaseId, subjectId, ticket };
  const resolve = (body: typeof request = request) => fixture.send('anonymous', 'POST', resolvePath, body);
  const resolved = await resolve();
  expect(resolved.headers.get('cache-control')).toBe('private, no-store');
  expect(await status(resolved, 200)).toEqual({ version, artifacts });
  for (const invalid of [
    { ...request, subjectId: wrongSubjectId },
    { ...request, packageId: pkg.id },
    { ...request, releaseId: 'other' },
    { ...request, ticket: `${ticket[0] === 'A' ? 'B' : 'A'}${ticket.slice(1)}` },
  ])
    await status(await resolve(invalid), 404, 'not_found');
  await status(await fixture.send('steward', 'POST', `${path}:withdraw`), 200);
  expect(await bySubject(subjectId)).toEqual({ items: [], nextCursor: null });
  await status(await fixture.send('steward', 'POST', createPath, issue), 404, 'not_found');
  expect(await status(await resolve(), 200)).toEqual({ version, artifacts });
  try {
    fixture.setClockOffset(5 * 60_000);
    await status(await resolve(), 404, 'not_found');
  } finally {
    fixture.setClockOffset(0);
    await fixture.auth.revoke(PLATFORM_RESOURCE, 'outsider', 'gate:any');
    await fixture.auth.revoke(PLATFORM_RESOURCE, 'steward', directGrant);
  }
}, 120_000);

test('a studio proposes only its authorized game and a curator repairs an unbound package by exact build', async () => {
  const { send, accounts } = fixture;
  await status(await send('steward', 'POST', '/v1/platform/exposure/launcher_distribution:open'), 200);
  async function subject(type: string) {
    return (
      await status(
        await send('steward', 'POST', '/v1/subjects', {
          type,
          labels: { en: 'Lantern Coast' },
        }),
        201,
      )
    ).subject.id as string;
  }
  const game = await subject('schema:VideoGame');
  const edition = await subject('wd:Q20631656');
  const packageId = label + '.coast';
  const card = { ...pkg, id: packageId, kind: 'native-game', title: 'Lantern Coast', publisher: 'Coast Studio' };
  const release = {
    packageId,
    id: 'first',
    version: '1',
    compatibility: { kind: 'native-game' },
    requires: [],
    provenance: { repository: 'https://github.com/example/coast', commit: 'c'.repeat(40), license: 'MIT' },
    artifacts: [
      { platform: 'linux', arch: 'x64', url: 'https://example.test/coast', size: 123, sha256: 'a'.repeat(64) },
    ],
  };
  const path = collection + '/' + packageId + '/releases';
  const studio = '/v1/launcher/studio/';
  await status(await send('steward', 'POST', path, { package: card, release }), 201);
  const binding = { packageId, releaseId: release.id, subjectId: edition, previousSubjectId: null };
  await status(await send('outsider', 'POST', studio + 'bindings', binding), 403);
  await status(await send('steward', 'POST', studio + 'bindings', binding), 200);
  await status(await send('steward', 'POST', studio + 'bindings', { ...binding, subjectId: game }), 409);
  const subjectPackages = async (id: string) =>
    (await status(await send('anonymous', 'GET', collection + '?kind=native-game&subjectId=' + id), 200)).items;
  expect(await subjectPackages(edition)).toEqual([{ ...card, subjectId: edition }]);
  await status(
    await send('steward', 'POST', studio + 'bindings', { ...binding, previousSubjectId: edition, subjectId: game }),
    200,
  );
  expect(await subjectPackages(edition)).toEqual([]);
  expect(await subjectPackages(game)).toEqual([{ ...card, subjectId: game }]);
  // A mirrored archive and its index can legitimately exceed 16 KiB of JSON.
  const mirrors = (file: string) =>
    [1, 2, 3, 4].map((host) => 'https://mirror-' + host + '.example.test/' + 'a'.repeat(1950) + '/' + file);
  const archive = {
    ...release.artifacts[0]!,
    url: 'https://example.test/coast.zip',
    mirrors: mirrors('coast.zip'),
    payload: {
      url: 'https://example.test/coast.index',
      mirrors: mirrors('coast.index'),
      size: 85,
      sha256: 'c'.repeat(64),
    },
  };
  const proposal = {
    package: { ...card, subjectId: game },
    release: {
      ...release,
      id: 'second',
      channel: 'test',
      changes: 'New saves require updated mods.',
      artifacts: [archive],
    },
  };
  const member = { subjectId: game, accountId: accounts.outsider, role: 'submitter', publisher: card.publisher };
  await status(await send('steward', 'POST', studio + 'members', member), 200);
  await status(
    await send('outsider', 'POST', studio + 'submissions', { ...proposal, package: { ...card, subjectId: edition } }),
    403,
  );
  const other = label + '.coast-edition';
  await status(
    await send('steward', 'POST', collection + '/' + other + '/releases', {
      package: { ...card, id: other, subjectId: edition },
      release: { ...release, packageId: other },
    }),
    201,
  );
  await status(
    await send('outsider', 'POST', studio + 'submissions', {
      package: { ...proposal.package, id: other },
      release: { ...proposal.release, packageId: other },
    }),
    403,
  );
  await status(await send('outsider', 'POST', studio + 'submissions', proposal), 201);
  const approved = { ...proposal, submittedBy: accounts.outsider };
  await status(
    await send('steward', 'POST', path, { ...approved, release: { ...proposal.release, version: 'changed' } }),
    409,
  );
  await status(await send('steward', 'POST', studio + 'members', { ...member, role: 'remove' }), 200);
  await status(await send('steward', 'POST', path, approved), 403);
  await status(await send('steward', 'POST', studio + 'members', member), 200);
  await status(await send('steward', 'POST', path, approved), 201);
  const audit = path + '/second/reviews';
  await status(await send('outsider', 'GET', audit), 403);
  expect((await status(await send('steward', 'GET', audit), 200)).items).toMatchObject([
    { decision: 'approved', subjectId: game },
  ]);
  await compareGameInsights(packageId, member);
  const update = (input: Record<string, unknown>) =>
    send('steward', 'POST', studio + 'channels', { packageId, channel: 'test', ...input });
  const baseline = {
    action: 'promote',
    expectedRevision: 0,
    releaseId: 'first',
    compatibilityNotes: 'Original saves and mods.',
    rollout: 100,
  };
  await status(await update({ ...baseline, channel: 'stable' }), 200);
  await status(await update(baseline), 200);
  await status(await update({ ...baseline, expectedRevision: 1, releaseId: 'absent' }), 404);
  const gradual = {
    ...baseline,
    expectedRevision: 1,
    releaseId: 'second',
    compatibilityNotes: 'Back up saves and update mods.',
    rollout: 10,
  };
  expect(await status(await update(gradual), 200)).toMatchObject({ rollout: 10, previousReleaseId: 'first' });
  await status(await update(gradual), 409);
  expect(await status(await update({ action: 'pause', expectedRevision: 2 }), 200)).toMatchObject({
    paused: true,
    previousReleaseId: 'first',
  });
  const readChannel = async (channel: string) =>
    status(await send('anonymous', 'GET', collection + '/' + packageId + '/channels/' + channel), 200);
  expect(await readChannel('stable')).toMatchObject({ releaseId: 'first', revision: 1, paused: false });
  expect(await readChannel('test')).toMatchObject({
    paused: true,
    previousReleaseId: 'first',
    previousCompatibilityNotes: baseline.compatibilityNotes,
    compatibilityNotes: gradual.compatibilityNotes,
  });
  await status(await update({ action: 'rollback', expectedRevision: 3 }), 200);
  expect(await readChannel('test')).toMatchObject({
    releaseId: 'first',
    revision: 4,
    rollout: 100,
    paused: false,
    compatibilityNotes: baseline.compatibilityNotes,
  });
  expect(await status(await send('anonymous', 'GET', path + '/second'), 200)).toEqual(proposal.release);
  await status(await send('steward', 'POST', path + '/first:withdraw'), 200);
  expect(await readChannel('stable')).toMatchObject({ releaseId: 'first', paused: true });
  await status(await update({ ...baseline, expectedRevision: 4 }), 404);
}, 120_000);

async function compareGameInsights(
  packageId: string,
  member: { subjectId: string; publisher: string; accountId: string },
) {
  const { send } = fixture;
  const studio = '/v1/launcher/studio/';
  const day = new Date().toISOString().slice(0, 10);
  const target = { packageId, platform: 'linux', arch: 'x64', day };
  const report = (releaseId: string) =>
    send('outsider', 'GET', studio + 'insights?' + new URLSearchParams({ ...target, releaseId }));
  await status(await report('first'), 403);
  await status(await send('steward', 'POST', studio + 'members', { ...member, role: 'producer' }), 200);
  const observation = { ...target, releaseId: 'second', stages: ['download', 'downloaded', 'verification-error'] };
  await status(await send('outsider', 'POST', studio + 'observations', observation), 400);
  const reportsOnly = await fixture.auth.bearerFor('outsider', ['launcher:report']);
  await status(
    await send(
      'outsider',
      'POST',
      studio + 'observations',
      { ...observation, consent: true },
      randomUUID(),
      reportsOnly,
    ),
    403,
  );
  // Four consenting accounts per build form the private side of the reporting threshold.
  await fixture.pool.query(
    `INSERT INTO launcher.game_metric_count (subject_id, package_id, release_id, platform, arch, day, stage, bucket, accounts)
     SELECT $1::uuid, $2, r, 'linux', 'x64', $3::date, s, 0, 4
     FROM unnest(ARRAY['first','second']) r CROSS JOIN unnest(ARRAY['participants','download','downloaded','verified','first-launch','verification-error']) s`,
    [member.subjectId, packageId, day],
  );
  async function counts(id: string) {
    const result = await status(await report(id), 200);
    expect(result.unit).toBe('consenting-account-day');
    return Object.fromEntries(
      result.stages.map(({ stage, accounts }: { stage: string; accounts: number | null }) => [stage, accounts]),
    );
  }
  expect(Object.values(await counts('second')).every((count) => count === null)).toBeTrue();
  const observe = async (releaseId: string, stages: string[]) =>
    status(
      await send('outsider', 'POST', studio + 'observations', { ...target, releaseId, stages, consent: true }),
      200,
    );
  await observe('second', observation.stages);
  await observe('second', [...observation.stages, 'retry']);
  await observe('first', ['download', 'downloaded', 'verified', 'first-launch']);
  expect(await counts('first')).toMatchObject({
    participants: 5,
    downloaded: 5,
    verified: 5,
    'first-launch': 5,
    'verification-error': null,
  });
  expect(await counts('second')).toMatchObject({
    participants: 5,
    downloaded: 5,
    verified: null,
    'first-launch': null,
    'verification-error': 5,
    retry: null,
  });
}

test('cursor pages use title order and exact release order and reject reuse under a different query', async () => {
  // Seed released fixture facts directly to exercise growth without introducing an HTTP batch publisher.
  const entries = 33;
  const modId = `${label}.mods`;
  const prefix = 'MVP Fixture';
  // A test-local transaction keeps the release rows and the catalogue projection consistent.
  await fixture.pool.query(
    `WITH mods AS (
       INSERT INTO launcher.package (id, kind, publisher, title, title_key, summary, live_count)
       SELECT $1 || concat('.', n), 'minecraft-mod', 'Fixture', $2 || ' ' || n,
              lower($2 || ' ' || n) COLLATE "C", '', 1
       FROM generate_series(1, $3) n
       RETURNING id
     )
     INSERT INTO launcher.release (
       package_id, id, version, compatibility, artifact_url, artifact_size, artifact_sha256, requirements, published_at
     )
     SELECT id, '1', '1.0.0', '{"kind":"minecraft-mod","gameVersion":"1.21.1","loader":"fabric"}',
            'https://example.test/mod.jar', 123, repeat('b',64), '[]', now()
     FROM mods`,
    [modId, prefix, entries],
  );
  const query = `${collection}?kind=minecraft-mod`;
  const first = await status(await fixture.send('anonymous', 'GET', `${query}&q=MVP%20Fixture`), 200);
  expect(first.items).toHaveLength(25);
  expect(typeof first.nextCursor).toBe('string');
  const cursor = encodeURIComponent(first.nextCursor);
  const second = await status(await fixture.send('anonymous', 'GET', `${query}&q=mvp%20fixture&cursor=${cursor}`), 200);
  expect(second.items).toHaveLength(entries - 25);
  expect(new Set([...first.items, ...second.items].map((item) => item.id)).size).toBe(entries);
  expect(second.nextCursor).toBeNull();
  await status(await fixture.send('anonymous', 'GET', `${query}&q=other&cursor=${cursor}`), 400, 'invalid_cursor');

  const modReleases = (id: string) => `${collection}/${modId}.${id}/releases`;
  await fixture.pool.query(
    `INSERT INTO launcher.release (
       package_id, id, version, compatibility, artifact_url, artifact_size, artifact_sha256, requirements, published_at
     )
     SELECT package_id, n::text, concat('1.0.', n), compatibility, artifact_url, artifact_size,
            artifact_sha256, requirements, published_at
     FROM launcher.release, generate_series(2, $2) n
     WHERE package_id = $1 AND id = '1'`,
    [`${modId}.1`, entries],
  );
  await fixture.pool.query('UPDATE launcher.package SET live_count = $2 WHERE id = $1', [`${modId}.1`, entries]);
  const versions = await status(await fixture.send('anonymous', 'GET', modReleases('1')), 200);
  expect(versions.items).toHaveLength(25);
  expect(versions.items[0]?.id).toBe('9');
  const versionCursor = encodeURIComponent(versions.nextCursor);
  const remaining = await status(
    await fixture.send('anonymous', 'GET', `${modReleases('1')}?cursor=${versionCursor}`),
    200,
  );
  expect(remaining.items).toHaveLength(entries - 25);
  expect(remaining.items.at(-1)?.id).toBe('1');
  expect(new Set([...versions.items, ...remaining.items].map((item) => item.id)).size).toBe(entries);
  expect(remaining.nextCursor).toBeNull();
  await status(
    await fixture.send('anonymous', 'GET', `${modReleases('2')}?cursor=${versionCursor}`),
    400,
    'invalid_cursor',
  );

  const exactRelease = `${modReleases('1')}/1`;
  const browse = await status(await fixture.send('anonymous', 'GET', query), 200);
  const exact = await status(await fixture.send('anonymous', 'GET', exactRelease), 200);
  const scales = [256, 1024, 4096] as const;
  for (const axis of ['packages', 'withdrawals'] as const) {
    const catalogue = axis === 'packages';
    const report = await checkGrowth(fixture.growth, {
      name: `Launcher mounted ${axis}`,
      scales,
      repetitions: 3,
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      indexProbes: catalogue ? 3 : 4,
      seededRelations: catalogue ? ['launcher.package', 'launcher.release'] : ['launcher.release'],
      async grow(db, scale, previous) {
        if (catalogue) {
          await db.admin.query(
            `WITH mods AS (
               INSERT INTO launcher.package (id, kind, publisher, title, title_key, summary, live_count)
               SELECT 'zzz.' || $1 || concat('.', n), 'minecraft-mod', 'Fixture',
                      concat('Unrelated ', n), concat('unrelated ', n), '', 1
               FROM generate_series($2::integer, $3::integer) n
               RETURNING id
             )
             INSERT INTO launcher.release (
               package_id, id, version, compatibility, artifact_url, artifact_size, artifact_sha256,
               requirements, published_at
             )
             SELECT mods.id, r.id, r.version, r.compatibility, r.artifact_url, r.artifact_size, r.artifact_sha256,
                    r.requirements, r.published_at
             FROM mods CROSS JOIN launcher.release r WHERE r.package_id = $1 AND r.id = '1'`,
            [`${modId}.1`, previous + 1, scale],
          );
        } else {
          await db.admin.query(
            `INSERT INTO launcher.release (
               package_id, id, version, compatibility, artifact_url, artifact_size, artifact_sha256,
               requirements, published_at, withdrawn_at
             )
             SELECT package_id, concat('withdrawn-', n), concat('2.0.', n), compatibility, artifact_url,
                    artifact_size, artifact_sha256, requirements, now(), now()
             FROM launcher.release CROSS JOIN generate_series($2::integer, $3::integer) n
             WHERE package_id = $1 AND id = '1'`,
            [`${modId}.1`, previous + 1, scale],
          );
        }
      },
      async operation() {
        if (catalogue) {
          const page = await status(await fixture.send('anonymous', 'GET', query), 200);
          const matches = await status(await fixture.send('anonymous', 'GET', `${query}&q=MVP%20Fixture`), 200);
          const continued = await status(
            await fixture.send('anonymous', 'GET', `${query}&q=mvp%20fixture&cursor=${cursor}`),
            200,
          );
          expect(page.items).toEqual(browse.items);
          expect(matches.items).toEqual(first.items);
          expect(continued.items).toEqual(second.items);
          expect(continued.nextCursor).toBeNull();
        } else {
          const page = await status(await fixture.send('anonymous', 'GET', modReleases('1')), 200);
          const continued = await status(
            await fixture.send('anonymous', 'GET', `${modReleases('1')}?cursor=${versionCursor}`),
            200,
          );
          expect(page.items).toEqual(versions.items);
          expect(continued.items).toEqual(remaining.items);
          expect(continued.nextCursor).toBeNull();
          expect(await status(await fixture.send('anonymous', 'GET', exactRelease), 200)).toEqual(exact);
          await status(await fixture.send('anonymous', 'GET', `${modReleases('1')}/withdrawn-1`), 404, 'not_found');
        }
      },
    });
    console.info(
      'Launcher mounted growth',
      axis,
      report.samples.map(({ scale, cost }) => ({
        scale,
        rows: cost.rows,
        blocks: cost.blocks,
        statements: cost.statements,
      })),
    );
  }
}, 120_000);

test('publication needs the author, signing key, exact release and curator, while retirement keeps public evidence', async () => {
  const { send, accounts } = fixture;
  await status(await send('steward', 'POST', '/v1/platform/exposure/launcher_distribution:open'), 200);
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  function submission(
    id: string,
    version: string,
    accountId = accounts.outsider,
    repositoryId = 12,
  ): ExtensionSubmission {
    const manifest = validateExtensionManifest({
      id,
      version,
      schemaVersion: 1,
      name: 'Field guide',
      dependencies: [{ id: 'helper.api', version: '^2.0.0', optional: true }],
      contributes: {
        views: [{ id: 'details', location: 'game', game: 'rezics.local', title: 'Details', text: 'Hello' }],
      },
    });
    const bytes = Buffer.from(JSON.stringify(manifest));
    const tag = 'v' + version;
    const artifact = {
      kind: 'github' as const,
      repository: 'studio/guides',
      repositoryId,
      tag,
      releaseId: 28,
      asset: 'field.rezext',
      assetId: 13,
      url: `https://github.com/studio/guides/releases/download/${tag}/field.rezext`,
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
    const provenance = { accountId, publicKey: publicKey.export({ format: 'jwk' }).x!, signature: '' };
    const release = extensionRelease(manifest, artifact, provenance);
    provenance.signature = sign(null, Buffer.from(extensionSigningPayload(release)), privateKey).toString('base64url');
    return {
      package: { id, kind: 'workbench-extension', title: 'Field guide', publisher: 'Studio', summary: 'Reference' },
      artifact,
      provenance,
      content: bytes.toString('base64url'),
    };
  }
  const id = label + '.field';
  const pkgPath = collection + '/' + id;
  const publish = pkgPath + '/releases:publishExtension';
  const author = '/v1/launcher/submissions';
  const input = submission(id, '1.0.0');
  const exact = pkgPath + '/releases/v1.0.0';
  await status(await send('steward', 'POST', publish, input), 409);
  await status(await send('steward', 'POST', author, input), 403);
  await status(
    await send('outsider', 'POST', author, {
      ...input,
      content: Buffer.from(Buffer.from(input.content, 'base64url').toString().replace('Hello', 'World')).toString(
        'base64url',
      ),
    }),
    400,
  );
  await status(await send('outsider', 'POST', author, { ...input, artifact: { ...input.artifact, assetId: 77 } }), 400);
  await status(await send('outsider', 'POST', author, input), 201);
  await status(await send('outsider', 'POST', publish, input), 403);
  await status(
    await send('steward', 'POST', publish, { ...input, package: { ...input.package, publisher: 'Somebody else' } }),
    409,
  );
  const publishKey = randomUUID();
  const release = await status(await send('steward', 'POST', publish, input, publishKey), 201);
  expect(await status(await send('steward', 'POST', publish, input, publishKey), 201)).toEqual(release);
  const read = await status(await send('anonymous', 'GET', exact), 200);
  expect(read).toEqual(release);
  expect(
    verify(
      null,
      Buffer.from(extensionSigningPayload(read)),
      publicKey,
      Buffer.from(input.provenance.signature, 'base64url'),
    ),
  ).toBe(true);
  expect(read).toMatchObject({
    artifact: input.artifact,
    compatibility: { kind: 'workbench-extension', schemaVersion: 1, targets: ['rezics.local'] },
    permissions: [{ id: 'details', kind: 'views', location: 'game', game: 'rezics.local', title: 'Details' }],
    dependencies: [{ id: 'helper.api', version: '^2.0.0', optional: true }],
  });
  expect(
    (await status(await send('anonymous', 'GET', collection + '?kind=workbench-extension&q=Field'), 200)).items,
  ).toContainEqual(input.package);
  const usurper = submission(label + '.other', '1.0.0', accounts.steward);
  await status(await send('steward', 'POST', author, usurper), 201);
  await status(
    await send('steward', 'POST', collection + '/' + usurper.package.id + '/releases:publishExtension', usurper),
    409,
  );
  const transferred = submission(id, '2.0.0', accounts.outsider, 546);
  await status(await send('outsider', 'POST', author, transferred), 201);
  await status(await send('steward', 'POST', publish, transferred), 409);
  const next = submission(id, '2.0.0');
  await status(await send('outsider', 'POST', author, next), 201);
  await status(await send('steward', 'POST', publish, next), 201);

  const reports = '/v1/launcher/reports';
  const reason = { reason: 'The repository may have changed owners.' };
  const key = randomUUID();
  const report = await status(await send('outsider', 'POST', exact + '/reports', reason, key), 201);
  expect(await status(await send('outsider', 'POST', exact + '/reports', reason, key), 201)).toEqual(report);
  await status(await send('outsider', 'POST', exact + '/reports', reason), 409);
  await status(await send('outsider', 'GET', reports), 403);
  const queue = await status(await send('steward', 'GET', reports), 200);
  expect(queue.items[0]).toMatchObject({ ...report, ...reason, packageId: id, releaseId: 'v1.0.0' });
  expect(queue.items[0]).not.toHaveProperty('reporter');
  const close = reports + '/' + report.reportId + ':resolve';
  await status(await send('steward', 'POST', close, { decision: 'revoked' }), 409);
  await status(await send('steward', 'POST', exact + ':withdraw'), 200);
  expect(await status(await send('anonymous', 'GET', exact + '/status'), 200)).toEqual({ state: 'withdrawn', release });
  const warning = { reason: 'Unsafe downloaded content.' };
  await status(await send('outsider', 'POST', exact + ':revoke', warning), 403);
  await status(await send('steward', 'POST', exact + ':revoke', warning), 200);
  await status(await send('steward', 'POST', close, { decision: 'revoked' }), 200);
  expect((await status(await send('steward', 'GET', reports), 200)).items).toEqual([]);
  await status(await send('anonymous', 'GET', exact), 404);
  expect(await status(await send('anonymous', 'GET', exact + '/status'), 200)).toEqual({
    state: 'revoked',
    release,
    ...warning,
  });
  expect(await status(await send('anonymous', 'GET', pkgPath), 200)).toEqual(input.package);
  await status(await send('steward', 'POST', pkgPath + '/releases/v2.0.0:revoke', warning), 200);
  await status(await send('anonymous', 'GET', pkgPath), 404);
  const history = await status(await send('anonymous', 'GET', pkgPath + '/history'), 200);
  expect(history.items).toHaveLength(2);
  expect(history.items).toContainEqual(
    expect.objectContaining({ release, withdrawnAt: expect.any(String), revokedAt: expect.any(String) }),
  );
  expect(JSON.stringify(history)).not.toContain(reason.reason);
}, 30000);
