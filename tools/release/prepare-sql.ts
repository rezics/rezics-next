// Analyze the committed SQL against a disposable schema. Runtime images never connect to a live
// application store to compile statements and never contain build database credentials.
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';
import { migrateExisting } from '../../services/kernel/scripts/migrations.ts';
import { rekeyEntries, reyloAnalysisCommand, writeReyloProject } from '../../services/kernel/scripts/reylo-project.ts';
import { nativeInstallationInputs } from './native-installation.ts';

const directory = resolve(import.meta.dir, 'analysis');
const workspace = resolve(import.meta.dir, '../../services/kernel');
const image = readFileSync(join(import.meta.dir, 'database.yaml'), 'utf8').match(
  /image: (postgres:[^\s]+@sha256:[a-f0-9]{64})/u,
)?.[1];
if (!image) throw Error('Expected a pinned database image');
const inputs = nativeInstallationInputs();
const name = 'rezics-analysis-' + randomUUID();
const password = randomBytes(24).toString('base64url');
const docker = (...args: string[]) =>
  execFileSync('docker', args, {
    env: { ...process.env, POSTGRES_PASSWORD: password },
    encoding: 'utf8',
  }).trim();
rmSync(directory, { recursive: true, force: true });
mkdirSync(directory);
docker(
  'run',
  '--detach',
  '--rm',
  '--name',
  name,
  '--publish',
  '127.0.0.1::5432',
  '--env',
  'POSTGRES_PASSWORD',
  '--env',
  'POSTGRES_DB=kernel',
  image,
);
try {
  const port = docker('port', name, '5432/tcp').split(':').at(-1);
  const url = 'postgres://postgres:' + password + '@127.0.0.1:' + port + '/kernel?sslmode=disable';
  for (let i = 0; i < 60; i++) {
    try {
      docker('exec', name, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres');
      break;
    } catch {
      if (i === 59) throw Error('Build database not ready');
      await Bun.sleep(1000);
    }
  }
  migrateExisting(url);
  // Keep the URL in the child environment. Only the offline configuration goes into the build context.
  const files = Array.from(new Bun.Glob('src/**/*.sql').scanSync({ cwd: workspace })).sort();
  const workers = Math.min(8, availableParallelism());
  const project = join(directory, '.reylo.yaml');
  await Bun.write(project, '{}\n');
  const jobs = Array.from(
    { length: workers },
    (_, i) =>
      Bun.spawn(reyloAnalysisCommand(files.filter((_, k) => k % workers === i)), {
        cwd: workspace,
        env: { ...process.env, DATABASE_URL: url, REYLO_CONFIG: project },
        stdout: 'inherit',
        stderr: 'inherit',
      }).exited,
  );
  if ((await Promise.all(jobs)).some((status) => status !== 0)) throw Error('SQL analysis failed');
  rekeyEntries(join(directory, 'reylo/.cache/queries'), null);
  writeReyloProject(directory, '');
  await Bun.write(join(directory, 'native-installation.json'), JSON.stringify(inputs) + '\n');
  console.log('Prepared offline SQL', files.length);
} finally {
  docker('rm', '--force', '--volumes', name);
}
