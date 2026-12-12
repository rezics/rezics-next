import { resolve } from 'node:path';
import { walkOrigin } from './walk-origins.ts';
import { parseEnv } from 'node:util';
import {
  issuerJwksUrl,
  walkIssuerForward,
  walkOriginListening,
  waitUntilIdentityBootstrapRemainingZero,
} from '../../../scripts/walk-stack.ts';
import { readFile } from 'node:fs/promises';
import type { DevelopmentShowcaseReport } from '../../../scripts/datasets/cross-media-seed.ts';
import type { CrossMediaSeedResult } from '../../../services/importer/src/dev-fixtures/seed/cross-media-seed.ts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function identity(id: string, kind: string) {
  if (!uuid.test(id)) throw new Error('Invalid seeded ' + kind + ' identity');
  return id;
}

type Seed = CrossMediaSeedResult & {
  developmentShowcase?: DevelopmentShowcaseReport;
  accountId?: string;
  handle?: string;
};

export async function readWalkSeed(): Promise<Seed> {
  const seed = JSON.parse(
    await readFile(new URL('../../../.temp/cross-media-seed/result.json', import.meta.url), 'utf8'),
  ) as Seed;
  if (!Array.isArray(seed.readings) || !Array.isArray(seed.workLinks))
    throw new Error('The cross-media seed has no recorded work readings');
  return seed;
}

/** Each provider keeps its own recorded identity, including a resolved cross-provider link. */
export function workIdentity(
  seed: Pick<Seed, 'readings' | 'workLinks'>,
  provider: 'vndb' | 'bangumi',
  externalId: string,
) {
  const read = seed.readings.find((row) => row.source === provider && row.externalId === externalId);
  if (read) return identity(read.subject.subject.id, 'work');
  for (const { source, reference } of seed.workLinks) {
    const work = provider === 'vndb' ? source : reference.status === 'current' ? reference : null;
    if (work?.externalId === externalId && work.subject) return identity(work.subject.subjectId, 'linked work');
  }
  return undefined;
}

export function currentCollections(report?: DevelopmentShowcaseReport) {
  return (report?.collections.collections ?? []).flatMap((row) =>
    row.status === 'current'
      ? [
          {
            id: identity(row.public.id, 'Collection'),
            memberIds: row.members.map((member) => identity(member.subjectId, 'Collection member')),
          },
        ]
      : [],
  );
}

/** Only visits that depend on the published Global thread require this stage. */
export async function readWalkShowcase() {
  const { developmentShowcase: report } = await readWalkSeed();
  const community = report?.community;
  if (community?.state !== 'published') throw new Error('The seed did not publish the Global discussion');
  return {
    workId: identity(community.source.subjectId, 'work'),
    placeId: identity(community.placeId, 'publication place'),
    threadId: identity(community.thread.threadId, 'thread'),
    collections: currentCollections(report),
    ...(report?.offer?.state === 'created' ? { offerId: identity(report.offer.offerId, 'offer') } : {}),
  };
}

/** The admitted host resets its journals and provisions the developer before it accepts a walk. */
export async function waitForSeedIdentity() {
  const { identityEpochBootstrapRemaining, kernelEnvironment } =
    await import('../../../services/auth/scripts/dev-stack.ts');
  const { DATABASE_URL } = await kernelEnvironment();
  if (!DATABASE_URL) throw new Error('Missing Kernel database for this walk');
  await waitUntilIdentityBootstrapRemainingZero(() => identityEpochBootstrapRemaining(DATABASE_URL));
}

export async function walkSeedEnvironment() {
  const issuer = walkOrigin('issuer');
  const kernel = walkOrigin('kernel');
  const values = parseEnv(await readFile(new URL('../../../.temp/local-stack/seed.env', import.meta.url), 'utf8'));
  if (values.KERNEL_ORIGIN !== kernel || !values.REZICS_DEV_PERSONA_ACCOUNT)
    throw new Error('The seed needs the developer account for the current walk');
  return { ...process.env, ...values, AUTH_ORIGIN: issuer, KERNEL_ORIGIN: kernel };
}

/** Keep the registered issuer for seed requests when the lightweight host defers Auth pages. */
export async function withIssuerSeedProxy<T>(run: () => Promise<T>): Promise<T> {
  const issuer = walkOrigin('issuer');
  if (await walkOriginListening(issuer)) return run();
  const native = walkOrigin('native');
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: Number(new URL(issuer).port || '80'),
    fetch(request) {
      return fetch(walkIssuerForward(request, native));
    },
  });
  try {
    return await run();
  } finally {
    await server.stop(true);
  }
}

export async function seedWalkCatalogue() {
  await waitForSeedIdentity();
  const env = await walkSeedEnvironment();
  await withIssuerSeedProxy(async () => {
    const jwks = await fetch(issuerJwksUrl(env.AUTH_ORIGIN), { signal: AbortSignal.timeout(5_000) });
    if (!jwks.ok) throw new Error('Issuer keys unavailable before seeding');
    const child = Bun.spawn([process.execPath, '--smol', 'scripts/datasets/cross-media-seed.ts', '--dev'], {
      cwd: resolve(import.meta.dir, '../../..'),
      stdin: 'ignore',
      stdout: 'inherit',
      stderr: 'inherit',
      env,
    });
    if ((await child.exited) !== 0) throw new Error('Cross-media seed failed');
  });
  const seed = await readWalkSeed();
  const publication = seed.developmentShowcase;
  if (publication?.state !== 'complete') throw new Error('Incomplete seed publication');
  return { ...seed, developmentShowcase: publication };
}
