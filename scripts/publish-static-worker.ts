import { resolve } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import handbook from '../apps/handbook/cloudflare.config.ts';
import storybook from '../apps/web/.storybook/cloudflare.config.ts';

// Resolve each CLI from its own workspace. Storybook must never load the Web server config.
const sites = {
  handbook: { app: 'handbook', project: '.', directory: 'dist', name: handbook.worker.name },
  storybook: { app: 'web', project: '.storybook', directory: '../storybook-static', name: storybook.worker.name },
};

type Site = keyof typeof sites;
export type CloudflareCommand = (args: string[]) => Promise<string>;

function commandFor(site: Site): CloudflareCommand {
  const { app, project } = sites[site];
  const workspace = resolve(import.meta.dir, '../apps', app);
  return async (args) => {
    const cli = resolve(workspace, 'node_modules/.bin/cf');
    const child = Bun.spawn(['node', cli, ...args], {
      cwd: resolve(workspace, project),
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
    if (code !== 0) throw new Error(`cf ${args.slice(0, 3).join(' ')} failed with exit code ${code}`);
    return stripVTControlCharacters(`${stdout}\n${stderr}`);
  };
}

/** A release changes only the selected Worker's version. Domain changes require separate credentials. */
export async function publishStaticWorker(
  site: Site,
  dryRun: boolean,
  commit?: string,
  cf = commandFor(site),
): Promise<string | undefined> {
  const { name, directory } = sites[site];
  const upload = ['workers', 'versions', 'create', directory];
  if (dryRun) {
    await cf([...upload, '--dry-run']);
    return;
  }
  if (!commit || !/^[0-9a-f]{40}$/.test(commit)) throw new Error('Expected a full Git commit SHA.');
  const output = await cf([...upload, '--message', commit]);
  // The project command reports the ID on stderr. Never deploy the latest version by position.
  const version = output.match(/Worker Version ID:\s*([0-9a-f-]{36})\b/i)?.[1];
  if (!version) throw new Error(`Missing uploaded Worker version ID for ${name}.`);
  await cf([
    'workers',
    'deployments',
    'create',
    '--worker',
    name,
    '--strategy',
    'percentage',
    '--versions',
    JSON.stringify([{ version_id: version, percentage: 100 }]),
  ]);
  return version;
}

if (import.meta.main) {
  const [site, mode, ...rest] = Bun.argv.slice(2);
  if (site !== 'handbook' || !['--publish', '--dry-run'].includes(mode ?? '') || rest.length)
    throw new Error('Expected handbook --dry-run or handbook --publish.');
  await publishStaticWorker(site, mode === '--dry-run', process.env.GITHUB_SHA);
}
