import { catalogues, previewMarker, previewSource } from './storybook-publication.ts';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { restoreStorybookArchive, writeStorybookArchive } from './storybook-archive.ts';
import {
  localStorybookPublicationRevisionEnvironment,
  routeWebCheck,
  workspacePath,
  WebCheckFailure,
} from './check-placement.ts';

type DeploymentOptions = {
  dryRun: boolean;
  force?: boolean;
  commit?: string;
  cloudflareOutputDir?: string;
  keepRouting?: boolean;
  localPublication?: boolean;
  sourceOnly?: boolean;
  build: (localPublicationCommit?: string) => Promise<void>;
  smoke: () => Promise<void>;
  /** Build and return the committed static artifact; review checks run independently after publication. */
  validate?: (localPublicationCommit?: string) => Promise<void>;
  wrangler: (args: string[]) => Promise<string>;
  fetchBuild?: () => Promise<{ commit?: string }>;
  waitForLiveBuildRetry?: () => Promise<void>;
  isTreeClean?: () => Promise<string[]>;
  print: (line: string) => void;
};

export async function runDeployment(options: DeploymentOptions): Promise<void> {
  const expectedCommit = options.commit;
  const readLiveBuild = options.fetchBuild ?? fetchLiveBuild;
  if (!options.dryRun && !expectedCommit)
    throw new Error('The built commit SHA is required to verify the live Storybook.');
  if (options.localPublication && (!expectedCommit || !/^[0-9a-f]{40}$/.test(expectedCommit)))
    throw new Error('Local Storybook publication requires a full committed revision.');
  if (options.localPublication && !options.validate && !options.sourceOnly)
    throw new Error('Local Storybook publication requires the finite validation callback.');
  if (options.sourceOnly)
    options.print('Source-only Storybook publication: all six smoke reviews and acceptance are deferred.');
  if (!options.dryRun || options.localPublication) {
    const changedPaths = await (options.isTreeClean ?? getChangedPaths)();
    if (changedPaths.length > 0) {
      options.print(`Cannot publish from a dirty working tree:\n${changedPaths.join('\n')}`);
      throw new Error(`Cannot publish from a dirty working tree: ${changedPaths.join(', ')}`);
    }
    if (!options.force && !options.sourceOnly) {
      try {
        const liveBuild = await readLiveBuild();
        if (liveBuild.commit === expectedCommit) {
          options.print(`Already published ${expectedCommit}`);
          return;
        }
      } catch {
        // A new or unavailable domain should not prevent the first deployment.
      }
    }
  }
  if (options.localPublication)
    options.print(`Storybook ${options.sourceOnly ? 'build' : 'validation'} placement: local (${expectedCommit}).`);
  if (options.sourceOnly) await options.build(options.localPublication ? expectedCommit : undefined);
  else if (options.validate) await options.validate(options.localPublication ? expectedCommit : undefined);
  else {
    await options.build();
  }
  if (options.localPublication) {
    const currentCommit = getCurrentCommit();
    if (currentCommit !== expectedCommit)
      throw new Error(
        `Local Storybook ${options.sourceOnly ? 'build' : 'validation'} changed from committed snapshot ${expectedCommit}.`,
      );
    const changedPaths = await (options.isTreeClean ?? getChangedPaths)();
    if (changedPaths.length > 0) {
      const phase = options.sourceOnly ? 'build' : 'validation';
      options.print(`Cannot publish from a dirty working tree after ${phase}:\n${changedPaths.join('\n')}`);
      throw new Error(`Cannot publish from a dirty working tree after ${phase}: ${changedPaths.join(', ')}`);
    }
  }
  const cloudflareOutputDir = options.cloudflareOutputDir ?? resolve(import.meta.dir, '../.cloudflare/output');
  rmSync(cloudflareOutputDir, { recursive: true, force: true });
  options.print(`Removed leftover Cloudflare build output: ${cloudflareOutputDir}`);
  const config = resolve(import.meta.dir, '../storybook.wrangler.jsonc');
  if (options.dryRun) {
    options.print(
      options.sourceOnly
        ? `Dry run: source-only build ${options.commit ?? 'the built commit'}; all six smoke reviews and acceptance deferred; no version or domain changes.`
        : `Dry run: validate ${options.commit ?? 'the built commit'}; no version or domain changes.`,
    );
    options.print(await options.wrangler(['deploy', '--dry-run', '--config', config]));
    return;
  }

  const uploaded = await options.wrangler(['versions', 'upload', '--config', config]);
  const version = uploaded.match(/Version ID:\s*([\w-]+)/i)?.[1] ?? uploaded.match(/version\s+([\w-]+)/i)?.[1];
  if (!version) throw new Error('Wrangler upload did not report the uploaded version ID.');
  await options.wrangler(['versions', 'deploy', `${version}@100`, '--config', config, '--yes']);
  if (!options.keepRouting) await options.wrangler(['triggers', 'deploy', '--config', config]);
  await verifyLiveCommit(expectedCommit!, readLiveBuild, options.waitForLiveBuildRetry);
  options.print(
    options.sourceOnly
      ? `Published source-only ${version}\nSmoke reviews (all six): deferred.\nAcceptance: deferred.`
      : `Published ${version}`,
  );
}

async function verifyLiveCommit(
  expectedCommit: string,
  readLiveBuild: NonNullable<DeploymentOptions['fetchBuild']>,
  waitForRetry = () => Bun.sleep(2000),
): Promise<void> {
  let observation = 'no commit returned';
  for (let attempt = 0; attempt < 30; attempt++) {
    if (attempt > 0) await waitForRetry();
    try {
      const { commit } = await readLiveBuild();
      if (commit === expectedCommit) return;
      observation = `found ${commit ?? 'none'}`;
    } catch (error) {
      observation = `last read failed: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
  throw new Error(`Live Storybook is not ready for commit ${expectedCommit} (${observation}).`);
}

type StatusOptions = {
  localCommit: string;
  fetchBuild?: () => Promise<{ commit?: string }>;
  print: (line: string) => void;
};

export async function runStatus(options: StatusOptions): Promise<0 | 2 | 3> {
  let liveCommit: string | undefined;
  try {
    liveCommit = (await (options.fetchBuild ?? fetchLiveBuild)()).commit;
    if (!liveCommit) throw new Error('The live build has no commit.');
  } catch (error) {
    options.print(`Could not read the live Storybook build: ${error instanceof Error ? error.message : error}`);
    return 2;
  }
  options.print(`Live commit: ${liveCommit}`);
  options.print(`Local commit: ${options.localCommit}`);
  return liveCommit === options.localCommit ? 0 : 3;
}

async function getChangedPaths(): Promise<string[]> {
  const repositoryRoot = resolve(import.meta.dir, '../../..');
  const result = Bun.spawnSync(['git', 'status', '--porcelain'], { cwd: repositoryRoot });
  if (result.exitCode !== 0) throw new Error('Could not check whether the working tree is clean.');
  return result.stdout
    .toString()
    .split('\n')
    .filter(Boolean)
    .map((line) => line.slice(3));
}

function getCurrentCommit(): string {
  const repositoryRoot = resolve(import.meta.dir, '../../..');
  const result = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: repositoryRoot });
  if (result.exitCode !== 0) throw new Error('Could not read the current Git commit SHA.');
  const commit = result.stdout.toString().trim();
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('Git did not return a full commit SHA.');
  return commit;
}

/** A commit marker can arrive before the corresponding preview HTML or immutable assets. */
export async function fetchLiveBuild(
  request: (url: URL, options: RequestInit) => Promise<Response> = fetch,
): Promise<{ commit?: string }> {
  const origin = 'https://storybook.rezics.com';
  async function read(url: URL) {
    const response = await request(url, {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'rezics-storybook-publication/1.0' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url.pathname}`);
    return response;
  }
  const metadata = await read(new URL('/build.json', origin));
  const { commit, artifactIdentity } = (await metadata.json()) as { commit?: string; artifactIdentity?: string };
  if (!commit || !artifactIdentity) throw new Error('Incomplete Storybook build metadata.');
  await Promise.all(
    catalogues.map(async (id) => {
      const address = new URL(id ? `/${id}/iframe` : '/iframe', origin);
      const html = await (await read(address)).text();
      if (!html.includes(previewMarker(artifactIdentity))) throw new Error(`Stale preview at ${address.pathname}`);
      // The entry can be just a one-line import of the actual preview runtime.
      const assets = new Set([previewSource(html)]);
      for (const link of html.matchAll(/<link rel="modulepreload"[^>]* href="(\.\/assets\/iframe-[\w-]+\.js)"/g)) {
        assets.add(link[1]!);
      }
      for (const link of html.matchAll(/<link rel="stylesheet"[^>]* href="(\.\/assets\/[\w.-]+\.css)"/g)) {
        assets.add(link[1]!);
      }
      await Promise.all(
        Array.from(assets, async (source) => {
          const asset = new URL(source, address);
          const response = await read(asset);
          const css = source.endsWith('.css');
          const expected = css ? /text\/css/i : /javascript/i;
          if (
            !expected.test(response.headers.get('content-type') ?? '') ||
            !(await response.arrayBuffer()).byteLength
          ) {
            throw new Error(`Invalid preview ${css ? 'stylesheet' : 'module'} at ${asset.pathname}`);
          }
        }),
      );
    }),
  );
  return { commit };
}

async function wrangler(args: string[]): Promise<string> {
  const app = resolve(import.meta.dir, '..');
  const child = Bun.spawn(['./node_modules/.bin/wrangler', ...args], {
    cwd: app,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (stdout) process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);
  if (code !== 0) throw new Error(`wrangler ${args.join(' ')} failed with exit code ${code}`);
  return `${stdout}\n${stderr}`;
}

/** No credentials or publication command crosses this finite remote validation boundary. */
export async function validateStorybook(localPublicationCommit?: string): Promise<void> {
  const app = resolve(import.meta.dir, '..');
  const root = resolve(app, '../..');
  const output = resolve(process.env.STORYBOOK_OUTPUT_DIR ?? resolve(app, 'storybook-static'));
  const commit = getCurrentCommit();
  const archive = resolve(root, '.temp/storybook-publication/validated-output.archive');
  const validationEnvironment = { ...process.env };
  delete validationEnvironment.CLOUDFLARE_API_TOKEN;
  delete validationEnvironment[localStorybookPublicationRevisionEnvironment];
  delete validationEnvironment.STORYBOOK_SOURCE_ONLY_PUBLICATION;
  if (localPublicationCommit)
    validationEnvironment[localStorybookPublicationRevisionEnvironment] = localPublicationCommit;
  const code = await routeWebCheck(
    {
      root,
      cwd: app,
      command: ['bun', 'scripts/storybook-deploy.ts', '--validate-only'],
      returns: [workspacePath(root, archive)],
    },
    validationEnvironment,
  );
  if (code !== null) {
    if (code !== 0) throw new WebCheckFailure(code, 'Storybook validation');
    restoreStorybookArchive(archive, output, commit);
    console.log(`Storybook publication archive verified and restored: ${commit}`);
    return;
  }
  for (const script of ['scripts/storybook-build.ts']) {
    const child = Bun.spawn(['bun', script], {
      cwd: app,
      env: validationEnvironment,
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    });
    const status = await child.exited;
    if (status !== 0) throw new WebCheckFailure(status, script);
  }
  writeStorybookArchive(output, archive, commit);
  console.log(`Storybook publication archive prepared after build: ${commit}; review checks remain independent.`);
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    if (args.includes('--validate-only')) {
      if (args.length !== 1) throw new Error('--validate-only cannot be combined with publication options');
      await validateStorybook();
    } else {
      const app = resolve(import.meta.dir, '..');
      const commit = getCurrentCommit();
      const localPublication = args.includes('--local');
      const sourceOnly = args.includes('--source-only');
      if (args.includes('--status')) {
        if (localPublication) throw new Error('--local is only supported for Storybook publication, not --status.');
        if (sourceOnly) throw new Error('--source-only is only supported for Storybook publication, not --status.');
        process.exitCode = await runStatus({
          localCommit: commit,
          fetchBuild: fetchLiveBuild,
          print: (line) => console.log(line),
        });
      } else {
        const run = async (script: string, localPublicationCommit?: string) => {
          const environment = { ...process.env };
          delete environment[localStorybookPublicationRevisionEnvironment];
          delete environment.STORYBOOK_SOURCE_ONLY_PUBLICATION;
          if (localPublicationCommit)
            environment[localStorybookPublicationRevisionEnvironment] = localPublicationCommit;
          if (sourceOnly) environment.STORYBOOK_SOURCE_ONLY_PUBLICATION = '1';
          const result = Bun.spawn(['bun', script], {
            cwd: app,
            env: environment,
            stdin: 'inherit',
            stdout: 'inherit',
            stderr: 'inherit',
          });
          const code = await result.exited;
          if (code !== 0) throw new WebCheckFailure(code, script);
        };
        await runDeployment({
          dryRun: args.includes('--dry-run'),
          force: args.includes('--force'),
          keepRouting: args.includes('--keep-routing'),
          localPublication,
          sourceOnly,
          validate: validateStorybook,
          build: (localPublicationCommit) => run('scripts/storybook-build.ts', localPublicationCommit),
          smoke: () => run('scripts/storybook-smoke.ts'),
          commit,
          wrangler,
          fetchBuild: fetchLiveBuild,
          print: (line) => console.log(line),
        });
      }
    }
  } catch (error) {
    console.error(error);
    process.exitCode = error instanceof WebCheckFailure ? error.code : 1;
  }
}
