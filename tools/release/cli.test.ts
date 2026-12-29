import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { applications } from './application.ts';
import { candidate } from './catalogue.ts';
import { execute } from './engine.ts';
import { digest, profile, read } from './runtime.ts';
import { updates } from './updates.ts';

const productRun = {
  path: '.github/workflows/product-build.yml',
  status: 'completed',
  conclusion: 'success',
  event: 'workflow_dispatch',
  head_sha: 'a'.repeat(40),
  run_attempt: 1,
  head_repository: { full_name: 'rezics/rezics-next' },
};

test('production rejects successful dev artifacts before download, migration or activation', async () => {
  const temp = resolve(import.meta.dir, '../../.temp');
  mkdirSync(temp, { recursive: true });
  const root = mkdtempSync(join(temp, 'release-test-'));
  const previous = process.env.PATH;
  try {
    writeFileSync(
      join(root, 'config.json'),
      JSON.stringify({ context: 'rezics-production', domain: 'rezics.com', configRevision: '1' }),
    );
    const run = { ...productRun, head_branch: 'dev' };
    writeFileSync(join(root, 'gh'), "#!/bin/sh\necho '" + JSON.stringify(run) + "'\n", { mode: 0o700 });
    process.env.PATH = root;
    const p = { ...profile('production', root), dockerHost: 'unix:///missing.sock' };
    await expect(execute(p, 'deploy', 'account-api', '12')).rejects.toThrow('main build');
    await expect(execute(p, 'migrate', 'platform', '12')).rejects.toThrow('main build');
    expect(existsSync(join(root, 'installed.json'))).toBe(false);
  } finally {
    if (previous === undefined) delete process.env.PATH;
    else process.env.PATH = previous;
    rmSync(root, { recursive: true, force: true });
  }
});

test('reapplying Account Pages repairs its exact archive and identifies an interrupted fallback', async () => {
  const temp = resolve(import.meta.dir, '../../.temp');
  mkdirSync(temp, { recursive: true });
  const root = mkdtempSync(join(temp, 'release-reapply-'));
  const previous = process.env.PATH;
  try {
    const json = (file: string, value: unknown) => writeFileSync(join(root, file), JSON.stringify(value));
    const command = (name: string, body: string) =>
      writeFileSync(join(root, name), '#!/bin/sh\nset -eu\n' + body + '\n', { mode: 0o700 });
    const revision = productRun.head_sha;
    const path = '.cloudflare/output/v1/workers/default';
    const settings = {
      KERNEL_ORIGIN: 'https://api.example.test',
      TURNSTILE_SITE_KEY: 'test',
      PRIVACY_CONTACT_URL: 'https://example.test/privacy',
    };
    mkdirSync(join(root, path), { recursive: true });
    json(path + '/worker.config.json', {
      name: 'rezics-auth-pages',
      env: {
        ...settings,
        AUTH_SECURITY_SCOPE_CONFIGURATION: {},
        BUILD_ID: { value: revision },
        SITE_ORIGINS: { type: 'text', value: '' },
      },
      triggers: [],
    });
    execFileSync('tar', ['-cf', 'worker.tar', '.cloudflare'], { cwd: root });
    symlinkSync(Bun.which('tar')!, join(root, 'tar'));
    const web = candidate('account-web', revision, '12', digest(join(root, 'worker.tar')));
    const api = candidate('account-api', revision, '11', 'sha256:fixture');
    const prior = { ...web, configRevision: '1', bindingId: 'old' };
    const current = { 'account-api': { ...api, configRevision: '1' }, 'account-web': prior };
    json('installed.json', { current, pending: {}, previous: {} });
    json('config.json', { context: 'fixture', domain: 'staging.example.test', configRevision: '2' });
    json('catalogue-fixture.json', { AUTH_SECURITY_SCOPE_CONFIGURATION: 'fixture', SITE_ORIGINS: '' });
    json('account-web.json', settings);
    json('candidate.json', web);
    json('job.json', { ...productRun, head_branch: 'main' });
    command(
      'gh',
      `if [ "$1" = api ]; then exec /bin/cat "$PATH/job.json"; fi
while [ "$1" != --dir ]; do shift; done
/bin/cp "$PATH/candidate.json" "$PATH/worker.tar" "$2"`,
    );
    command('docker', `echo 'ghcr.io/rezics/rezics-next/account-api@${api.digest} running healthy 1'`);
    // Capture each prepared config and the last durable record before the provider loses its reply.
    command(
      'node',
      `case "$*" in *--dry-run*) exit 0;; esac
/bin/cat ${path}/worker.config.json >> "$PATH/calls"
echo >> "$PATH/calls"
/bin/cp "$PATH/history.jsonl" "$PATH/at-command"
exit 1`,
    );
    process.env.PATH = root;
    await expect(execute(profile('staging', root), 'deploy', 'account-web', web.run)).rejects.toThrow('node failed');
    const rows = (file: string) =>
      readFileSync(join(root, file), 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));
    const ids = rows('calls').map((config) => config.env.RELEASE_BINDING_ID.value);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(digest(join(root, web.digest.slice(7) + '.tar'))).toBe(web.digest);
    const state = read(join(root, 'installed.json'));
    expect(state.current).toEqual(current);
    expect(state.pending['account-web'].bindingId).toBe(ids[0]);
    expect(rows('at-command').at(-1)).toMatchObject({
      result: 'restoring',
      to: { ...web, configRevision: '2', bindingId: ids[1] },
    });
  } finally {
    if (previous === undefined) delete process.env.PATH;
    else process.env.PATH = previous;
    rmSync(root, { recursive: true, force: true });
  }
});

test('channel changes require approval and Worker rollback requires an exact version', async () => {
  await expect(applications(['promote', 'vault', '--channel', 'stable'])).rejects.toThrow('--approve');
  await expect(updates('rollback', 'latest', '.')).rejects.toThrow('version ID');
});
