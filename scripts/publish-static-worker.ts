import { resolve } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import hub from '../apps/developer-hub/cloudflare.config.ts';
import handbook from '../apps/handbook/cloudflare.config.ts';
import storybook from '../apps/web/.storybook/cloudflare.config.ts';

const cli = resolve(import.meta.dir, '../node_modules/.bin/cf');

// Keep Storybook in its own project so cf never loads the Web server config.
const sites = {
  hub: { project: 'apps/developer-hub', directory: 'dist', name: hub.worker.name },
  handbook: { project: 'apps/handbook', directory: 'dist', name: handbook.worker.name },
  storybook: { project: 'apps/web/.storybook', directory: '../storybook-static', name: storybook.worker.name },
};

type Site = keyof typeof sites;
export type CloudflareCommand = (args: string[]) => Promise<string>;

export class CloudflareCommandError extends Error {
  readonly interruptedUpload: boolean;

  constructor(args: string[], code: number, output: string) {
    const operation = args.slice(0, 3).join(' ');
    super(`cf ${operation} failed with exit code ${code}`);
    // Match the pinned CLI's final diagnostic only. Never infer a failed upload from a missing ID.
    this.interruptedUpload =
      operation === 'workers versions create' &&
      code === 1 &&
      !/Worker Version ID:/i.test(output) &&
      output.trimEnd().split('\n').at(-1)?.trim() === '{"error":{"kind":"command","message":"fetch failed"}}';
  }
}

function commandFor(site: Site): CloudflareCommand {
  const cwd = resolve(import.meta.dir, '..', sites[site].project);
  return async (args) => {
    const child = Bun.spawn(['node', cli, ...args], {
      cwd,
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
    const output = stripVTControlCharacters(`${stdout}\n${stderr}`);
    if (code !== 0) throw new CloudflareCommandError(args, code, output);
    return output;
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
  const createVersion = () => cf([...upload, '--message', commit]);
  const output = await createVersion().catch(async (error: unknown) => {
    if (!(error instanceof CloudflareCommandError && error.interruptedUpload)) throw error;
    // A lost response can leave an inactive version. Only the acknowledged result may be activated.
    console.warn(`Retrying the ${name} version upload once after cf lost its connection.`);
    await Bun.sleep(1_000);
    return createVersion();
  });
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
  if ((site !== 'handbook' && site !== 'hub') || !['--publish', '--dry-run'].includes(mode ?? '') || rest.length)
    throw new Error('Expected hub or handbook followed by --dry-run or --publish.');
  await publishStaticWorker(site, mode === '--dry-run', process.env.GITHUB_SHA);
}
