// GitHub Actions creates one immutable candidate. This entry point never opens an environment.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { WEBSITE_ORIGIN_LIMIT } from '../../packages/auth-contract/src/website-origins.ts';
import { candidate, target } from './catalogue.ts';

const component = target(process.argv[2] ?? '');
const { GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_RUN_ID } = process.env;
if (!GITHUB_REPOSITORY || !GITHUB_SHA || !GITHUB_RUN_ID) throw Error('Run the Product build workflow');
const attempt = Number(process.env.GITHUB_RUN_ATTEMPT);
if (!Number.isSafeInteger(attempt) || attempt < 1) throw Error('Missing workflow attempt');
const output = '.temp/candidate';
mkdirSync(output, { recursive: true });
function run(...cmd: string[]) {
  execFileSync(cmd[0]!, cmd.slice(1), { stdio: 'inherit', env: process.env });
}

let digest: string;
if (component === 'account-web' || component === 'main-web') {
  const app = component === 'account-web' ? 'apps/auth' : 'apps/web';
  execFileSync('node', ['node_modules/vite/bin/vite.js', 'build', '--config', 'vite.config.ts'], {
    cwd: app,
    stdio: 'inherit',
    env: {
      ...process.env,
      BUILD_ID: GITHUB_SHA,
      ...(component === 'account-web' ? { PUBLIC_ORIGIN: '' } : { REZICS_HOSTED_WEB_BUILD: '1' }),
    },
  });
  const archive = output + '/worker.tar';
  const capacity = '.cloudflare/website-origins.json';
  writeFileSync(app + '/' + capacity, JSON.stringify({ limit: WEBSITE_ORIGIN_LIMIT }));
  const files = ['.cloudflare/output/v1', capacity];
  if (component === 'main-web') {
    // Keep support for optional settings with the archived code, including on rollback.
    const contract = '.cloudflare/site-zones.json';
    writeFileSync(app + '/' + contract, JSON.stringify({ version: 1, productHosts: 1 }));
    files.push(contract);
  }
  run('tar', '-cf', archive, '-C', app, ...files);
  digest = 'sha256:' + createHash('sha256').update(readFileSync(archive)).digest('hex');
} else {
  if (component === 'vault-web') run('bun', 'run', '--cwd', 'apps/vault', 'build');
  const docker =
    component === 'vault-sync'
      ? ['--file', 'services/vault/Dockerfile']
      : component === 'vault-web'
        ? ['--file', 'apps/vault/host/Dockerfile']
        : ['--file', 'tools/release/Dockerfile', '--target', component];
  const image = 'ghcr.io/' + GITHUB_REPOSITORY.toLowerCase() + '/' + component;
  const metadata = '.temp/image.json';
  run(
    'docker',
    'buildx',
    'build',
    ...docker,
    '--push',
    '--metadata-file',
    metadata,
    '--tag',
    image + ':' + GITHUB_SHA + '-' + GITHUB_RUN_ID + '-' + attempt,
    '--label',
    'org.opencontainers.image.revision=' + GITHUB_SHA,
    '--label',
    'org.opencontainers.image.source=https://github.com/' + GITHUB_REPOSITORY,
    '.',
  );
  digest = JSON.parse(readFileSync(metadata, 'utf8'))['containerimage.digest'];
}
if (!/^sha256:[0-9a-f]{64}$/.test(digest)) throw Error('Missing artifact digest');
const record = candidate(component, GITHUB_SHA, GITHUB_RUN_ID, attempt, digest);
writeFileSync(output + '/candidate.json', JSON.stringify(record, null, 2));
console.log(record);
