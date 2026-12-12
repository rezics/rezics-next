/**
 * Seeded ratings and reviews walk. Runs inside `dev-stack.ts walk` for a worker whose brief lists native and browser
 * acceptance. It uses the stack's developer account, retires leftover seed journals,
 * seeds the development showcase, starts Auth pages and Web after the seed, then runs the journey from
 * apps/web so root bun-test preloads cannot send it to check hosts. Evidence stays under `.temp/ratings-walk/`.
 */
import { readWalkSeed, workIdentity, walkSeedEnvironment, waitForSeedIdentity } from './walk-showcase.ts';
import { walkAcceptanceId } from '../../../scripts/stack-run.ts';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { GLOBAL, QUESTION } from '../src/features/pages/subject-ratings-ids.ts';

const webRoot = resolve(import.meta.dir, '..');
const root = resolve(webRoot, '../..');
const seedResult = join(root, '.temp/cross-media-seed/result.json');
const evidenceDir = join(root, '.temp/ratings-walk');

export function walkWorkingDirectory(): string {
  return webRoot;
}

/** Installed Subject page types: the standard question and Global population. */
export function installedRatingsPage(questionId = QUESTION): { questionId: string; population: string } {
  return { questionId, population: GLOBAL };
}

async function runCommand(command: string[], env: NodeJS.ProcessEnv, cwd = root): Promise<number> {
  const child = Bun.spawn(command, { cwd, env, stdin: 'ignore', stdout: 'inherit', stderr: 'inherit' });
  return await child.exited;
}

async function run(): Promise<void> {
  if (process.cwd() !== webRoot) {
    const child = Bun.spawn([process.execPath, import.meta.path, ...process.argv.slice(2)], {
      cwd: webRoot,
      env: process.env,
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    });
    process.exit(await child.exited);
  }

  const pageTypes = installedRatingsPage();
  assert.equal(pageTypes.questionId, QUESTION);
  assert.equal(pageTypes.population, GLOBAL);

  if (!walkAcceptanceId(process.env, 'native'))
    throw new Error('The ratings walk runs on a walk stack whose brief lists native and browser acceptance');
  if (!process.env.REZICS_LOCAL_STACK_KERNEL_ORIGIN || !process.env.REZICS_LOCAL_STACK_ISSUER_ORIGIN)
    throw new Error('The ratings walk needs the walk stack origins from dev-stack.ts walk');

  const { startSeededFrontends } = await import('../../../services/auth/scripts/dev-stack.ts');

  await mkdir(evidenceDir, { recursive: true, mode: 0o700 });
  await mkdir('/tmp/rw', { recursive: true, mode: 0o700 });
  await waitForSeedIdentity();
  const stackEnv = {
    ...(await walkSeedEnvironment()),
    REZICS_RATINGS_WALK: '1',
    TMPDIR: '/tmp/rw',
  };
  const seedCode = await runCommand(['bun', 'scripts/datasets/cross-media-seed.ts', '--dev'], stackEnv);
  console.log(`ratings-walk: seed exit ${seedCode}; result ${seedResult}`);
  if (!(await Bun.file(seedResult).exists()))
    throw new Error(`Seeded ratings walk has no seed result after exit ${seedCode}`);
  const seed = await readWalkSeed();
  const identities = {
    vndbSteinsGate: workIdentity(seed, 'vndb', 'v2002') ?? null,
    bangumiSteinsGate: workIdentity(seed, 'bangumi', '10380') ?? null,
  };
  await writeFile(
    join(evidenceDir, 'seed-identities.json'),
    `${JSON.stringify({ seedExit: seedCode, identities, pageTypes }, null, 2)}\n`,
  );
  if (!identities.vndbSteinsGate)
    throw new Error(`Seed result has no native identity for VNDB v2002 after exit ${seedCode}`);

  const frontends = await startSeededFrontends();
  try {
    // apps/web bunfig has no root stack-lease preload, so this process keeps the walk-stack origins.
    const testCode = await runCommand(
      ['bun', 'test', 'tests/seeded-content-ratings-reviews.test.ts'],
      {
        ...stackEnv,
        REZICS_RATINGS_WALK_SEED_EXIT: String(seedCode),
      },
      webRoot,
    );
    if (testCode !== 0) throw new Error(`Seeded ratings walk exited ${testCode}`);
  } finally {
    await frontends.stop();
  }
}

if (import.meta.main) await run();
