import { randomBytes } from 'node:crypto';
import { link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const git = Bun.spawnSync(['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root });
const checkout = git.success ? resolve(git.stdout.toString().trim(), '..') : root;
const directory = resolve(checkout, '.temp/local-stack/aspire');
const credentialsPath = resolve(directory, 'credentials.json');
const dashboard = 'http://127.0.0.1:18888';
const receiver = 'http://127.0.0.1:4318';
const compose = [
  'docker',
  'compose',
  '--project-name',
  'rezics-next-dev-telemetry',
  '--file',
  resolve(import.meta.dir, 'dev-telemetry.compose.yml'),
];
type Credentials = { browser: string; api: string; otlp: string };

async function readCredentials(): Promise<Credentials> {
  const value = JSON.parse(await readFile(credentialsPath, 'utf8')) as Partial<Credentials>;
  const { browser, api, otlp } = value;
  if (![browser, api, otlp].every((key) => typeof key === 'string' && /^[a-f0-9]{64}$/.test(key)))
    throw new Error('Invalid local Aspire Dashboard credentials');
  return { browser: browser!, api: api!, otlp: otlp! };
}

async function createCredentials() {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const key = () => randomBytes(32).toString('hex');
  const temporary = resolve(directory, `credentials-${randomBytes(8).toString('hex')}.tmp`);
  await writeFile(temporary, JSON.stringify({ browser: key(), api: key(), otlp: key() }), {
    flag: 'wx',
    mode: 0o600,
  });
  try {
    await link(temporary, credentialsPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  } finally {
    await unlink(temporary);
  }
  return readCredentials();
}

async function runCompose(keys: Credentials, args: string[]) {
  const processEnv = {
    ...process.env,
    REZICS_ASPIRE_BROWSER_TOKEN: keys.browser,
    REZICS_ASPIRE_API_KEY: keys.api,
    REZICS_ASPIRE_OTLP_KEY: keys.otlp,
  };
  const child = Bun.spawn([...compose, ...args], { cwd: root, env: processEnv, stdout: 'inherit', stderr: 'inherit' });
  if ((await child.exited) !== 0) throw new Error('Aspire Dashboard command failed');
}

async function waitForDashboard(apiKey: string) {
  const deadline = performance.now() + 15_000;
  while (performance.now() < deadline) {
    const response = await fetch(`${dashboard}/api/telemetry/resources`, {
      headers: { 'x-api-key': apiKey },
      signal: AbortSignal.timeout(1_000),
    }).catch(() => null);
    if (response?.ok) return;
    await Bun.sleep(250);
  }
  throw new Error('Aspire Dashboard did not become ready');
}

switch (process.argv[2]) {
  case 'login': {
    const { browser } = await readCredentials();
    console.log(`${dashboard}/login?t=${browser}`);
    break;
  }
  case 'stop':
    await runCompose(await readCredentials(), ['down']);
    break;
  case 'start': {
    const keys = await createCredentials();
    await runCompose(keys, ['up', '--detach']);
    await waitForDashboard(keys.api);
    console.log(`Aspire Dashboard: ${dashboard} (sign-in URL: go-task dev:telemetry:login)`);
    const child = Bun.spawn([process.execPath, 'services/auth/scripts/dev-stack.ts', 'start'], {
      cwd: root,
      env: {
        ...process.env,
        REZICS_KERNEL_TELEMETRY: '1',
        OTEL_EXPORTER_OTLP_ENDPOINT: receiver,
        REZICS_ASPIRE_OTLP_KEY: keys.otlp,
      },
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    });
    const interrupt = () => child.kill('SIGINT');
    const terminate = () => child.kill('SIGTERM');
    process.once('SIGINT', interrupt);
    process.once('SIGTERM', terminate);
    process.exitCode = await child.exited;
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', terminate);
    break;
  }
  default:
    throw new Error('Expected start, login, or stop');
}
