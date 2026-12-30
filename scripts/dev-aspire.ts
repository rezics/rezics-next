import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  kernelEnvironment,
  localDatabase,
  managedFrontendBindings,
  origins,
} from '../services/auth/scripts/dev-stack.ts';
import { aspireState, ensureAspireCredentials, readAspireCredentials, repository } from './aspire-local.ts';

const apphost = resolve(repository, 'aspire-apphost');
const dashboard = 'http://127.0.0.1:18891';
const credentials = 'apphost-credentials.json';
const cli = ['npx', '--yes', '@microsoft/aspire-cli@17.0.2'];

async function runAspire(action: 'run' | 'stop', env = process.env) {
  const child = Bun.spawn([...cli, action, '--apphost', 'apphost.mts', '--non-interactive'], {
    cwd: apphost,
    env,
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });
  const stop = () => child.kill('SIGTERM');
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    process.exitCode = await child.exited;
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}

switch (process.argv[2]) {
  case 'login': {
    const { browser } = await readAspireCredentials(credentials);
    console.log(`${dashboard}/login?t=${browser}`);
    break;
  }
  case 'stop':
    await runAspire('stop');
    break;
  case 'start': {
    const keys = await ensureAspireCredentials(credentials);
    const history = resolve(aspireState, 'managed-runs');
    await mkdir(history, { recursive: true, mode: 0o700 });
    const config = await kernelEnvironment();
    const postgres = localDatabase(config.DATABASE_URL!);
    const search = new URL(config.OPENSEARCH_URL!);
    const presence = new URL(config.KERNEL_PRESENCE_REDIS_URL!);
    const postgresAddress = `Host=${postgres.hostname};Port=${postgres.port || '5432'};Database=${postgres.pathname.slice(1)}`;
    const endpoints = {
      web: origins.web,
      issuer: origins.issuer,
      native: origins.native,
      kernel: origins.kernel,
      postgres: `postgresql://${postgres.hostname}:${postgres.port || '5432'}${postgres.pathname}`,
      search: search.origin,
      presence: `redis://${presence.host}`,
    };
    const env = {
      ...process.env,
      ASPNETCORE_URLS: dashboard,
      ASPIRE_ALLOW_UNSECURED_TRANSPORT: 'true',
      ASPIRE_RESOURCE_SERVICE_ENDPOINT_URL: 'http://127.0.0.1:18892',
      ASPIRE_DASHBOARD_OTLP_HTTP_ENDPOINT_URL: 'http://127.0.0.1:4319',
      ASPIRE_DASHBOARD_OTLP_ENDPOINT_URL: 'http://127.0.0.1:4320',
      ASPIRE_DASHBOARD_FRONTEND_BROWSERTOKEN: keys.browser,
      AppHost__DashboardApiKey: keys.api,
      AppHost__OtlpApiKey: keys.otlp,
      ASPIRE_DASHBOARD_UNSECURED_ALLOW_ANONYMOUS: 'false',
      ASPIRE_DASHBOARD_PERSISTENCE_MODE: 'Run',
      ASPIRE_DASHBOARD_DATA_DIRECTORY: history,
      ASPIRE_DASHBOARD_APPLICATION_NAME: 'rezics-next-managed',
      ASPIRE_DASHBOARD_TELEMETRY_OPTOUT: 'true',
      ASPIRE_TELEMETRY_OPTOUT: 'true',
      ConnectionStrings__postgresql: postgresAddress,
      ConnectionStrings__presence: presence.host,
      REZICS_ASPIRE_BUN: process.execPath,
      REZICS_ASPIRE_ENDPOINTS: JSON.stringify(endpoints),
    };
    // Capture the mounted declarations before the application processes create runtime schema objects.
    const bindings = resolve(aspireState, `frontend-bindings-${randomUUID()}.json`);
    await writeFile(bindings, JSON.stringify(await managedFrontendBindings()), { flag: 'wx', mode: 0o600 });
    try {
      console.log(`Aspire resources dashboard: ${dashboard} (sign-in URL: bun run task --silent dev:aspire:login)`);
      await runAspire('run', { ...env, REZICS_ASPIRE_FRONTEND_BINDINGS: bindings });
    } finally {
      await unlink(bindings);
    }
    break;
  }
  default:
    throw new Error('Expected start, login, or stop');
}
