import { resolve } from 'node:path';
import {
  ensureAspireCredentials,
  readAspireCredentials,
  repository as root,
  type AspireCredentials,
} from './aspire-local.ts';

const credentialFile = 'credentials.json';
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
async function runCompose(keys: AspireCredentials, args: string[]) {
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
    const { browser } = await readAspireCredentials(credentialFile);
    console.log(`${dashboard}/login?t=${browser}`);
    break;
  }
  case 'stop':
    await runCompose(await readAspireCredentials(credentialFile), ['stop']);
    break;
  case 'start': {
    const keys = await ensureAspireCredentials(credentialFile);
    await runCompose(keys, ['up', '--detach']);
    await waitForDashboard(keys.api);
    console.log(`Aspire Dashboard: ${dashboard} (sign-in URL: bun run task --silent dev:telemetry:login)`);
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
