import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { applications } from './application.ts';
import { candidate } from './catalogue.ts';
import { execute } from './engine.ts';
import { buildId, recordPlan } from './plans.ts';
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
    for (const action of ['deploy', 'migrate'] as const) {
      const artifact = candidate('account-api', run.head_sha, '12', 1, 'sha256:' + 'b'.repeat(64));
      await expect(execute(p, action, 'account-api', recordPlan(p, artifact))).rejects.toThrow('main build');
    }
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
    const web = candidate('account-web', revision, '12', 1, digest(join(root, 'worker.tar')));
    const api = candidate('account-api', revision, '11', 1, 'sha256:fixture');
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
    const p = profile('staging', root);
    const id = await execute(p, 'plan', 'account-web', web.run);
    await expect(execute(p, 'deploy', 'account-web', id)).rejects.toThrow('node failed');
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

test('Account resumes each committed store after a lost reply and rejects a changed run before mutation', async () => {
  const temp = resolve(import.meta.dir, '../../.temp');
  mkdirSync(temp, { recursive: true });
  const root = mkdtempSync(join(temp, 'release-migration-'));
  const previous = process.env.PATH;
  const exitCode = process.exitCode;
  try {
    const name = 'account-api';
    const first = candidate(name, productRun.head_sha, '12', 1, 'sha256:' + 'b'.repeat(64));
    const rerun = { ...first, attempt: 2, digest: 'sha256:' + 'c'.repeat(64) };
    const json = (file: string, value: unknown) => writeFileSync(join(root, file), JSON.stringify(value));
    const command = (name: string, body: string) =>
      writeFileSync(join(root, name), '#!/bin/sh\nset -eu\n' + body + '\n', { mode: 0o700 });
    const select = (artifact: typeof first) => {
      json('job.json', { ...productRun, head_branch: 'main', run_attempt: artifact.attempt });
      json('candidate.json', artifact);
    };
    json('config.json', { context: 'rezics-production', domain: 'rezics.com', configRevision: '1' });
    writeFileSync(join(root, 'account-api.env'), '');
    const p = { ...profile('production', root), dockerHost: 'unix:///fixture.sock' };
    const state = () => read(join(root, 'installed.json'));
    command(
      'gh',
      `case "$*" in
  *compare/*) echo identical; exit 0;;
  api*) exec /bin/cat "$PATH/job.json";;
esac
while [ "$1" != --dir ]; do shift; done
/bin/cp "$PATH/candidate.json" "$2"`,
    );
    command(
      'docker',
      `case "$*" in
  *org.opencontainers.image.revision*) echo '${first.revision}';;
  *" ledger "*)
    for store in "$@"; do :; done
    count=0
    if [ -f "$PATH/$store" ]; then count=1; fi
    echo "$store $count" >> "$PATH/reads"
    printf '{"store":"%s","applied":%s,"expected":1}' "$store" "$count";;
  *" migrate "*)
    for store in "$@"; do :; done
    [ -s "$PATH/installed.json" ]
    echo "$store" >> "$PATH/writes"
    echo committed > "$PATH/$store"
    exit 1;;
  *" bindings") echo '{"WEBSITE_SCOPES":"scopes","AUTH_SECURITY_SCOPE_CONFIGURATION":"scope"}';;
  *" up "*)
    echo activated >> "$PATH/writes"
    if [ -f "$PATH/lost" ]; then exit 1; fi;;
  *State.Health*) exec /bin/cat "$PATH/live";;
esac`,
    );
    process.env.PATH = root;
    select(first);
    await expect(execute(p, 'plan', name, first.run, buildId(rerun))).rejects.toThrow('staging');
    const id = await execute(p, 'plan', name, first.run, buildId(first));
    select(rerun);
    await expect(execute(p, 'migrate', name, id)).rejects.toThrow('changed since planning');
    expect(existsSync(join(root, 'installed.json'))).toBe(false);
    select(first);
    await expect(execute(p, 'migrate', name, id)).rejects.toThrow('docker failed');
    expect(state().migrations[name]).toMatchObject({ id, before: { platform: { applied: 0 } } });
    await execute(p, 'status');
    expect(process.exitCode).toBe(1);
    expect(readFileSync(join(root, 'reads'), 'utf8')).toEndWith('platform 1\nauth 0\n');
    await expect(execute(p, 'rollback', 'platform')).rejects.toThrow('pending migration');
    await expect(execute(p, 'rollback', 'main-api')).rejects.toThrow('No previous');
    await expect(execute(p, 'deploy', name, id)).rejects.toThrow('pending migration');
    await expect(execute(p, 'resume', name, id)).rejects.toThrow('docker failed');
    expect(state().migrations[name].confirmed.platform.applied).toBe(1);
    await execute(p, 'status');
    expect(readFileSync(join(root, 'reads'), 'utf8')).toEndWith('platform 1\nauth 1\n');
    await execute(p, 'resume', name, id);
    expect(state().migrations).toEqual({});
    // The final save can succeed without the operator receiving the reply.
    await execute(p, 'migrate', name, id);
    await execute(p, 'resume', name, id);
    const history = join(root, 'history.jsonl');
    const { at, action, result, ...intent } = read(history);
    expect({ at, action, result }).toEqual({ at: intent.receipt.at, action: 'migrate', result: 'migrated' });
    expect(intent.confirmed.auth.applied).toBe(1);
    // Restore the last checkpoint before the final state rename. Another product has appended since.
    json('installed.json', { ...state(), migrations: { [name]: intent }, migrated: {} });
    const interleaved = readFileSync(history, 'utf8') + '{"action":"deploy","result":"verified"}\n';
    writeFileSync(history, interleaved);
    await execute(p, 'resume', name, id);
    expect(readFileSync(history, 'utf8')).toBe(interleaved);
    rmSync(join(root, 'platform'));
    await expect(execute(p, 'resume', name, id)).rejects.toThrow('Cannot confirm');
    await expect(execute(p, 'deploy', name, id)).rejects.toThrow('Cannot confirm');
    expect(readFileSync(join(root, 'reads'), 'utf8')).toEndWith('platform 0\nauth 1\n');
    writeFileSync(join(root, 'platform'), 'committed');
    select(rerun);
    await expect(execute(p, 'deploy', name, id)).rejects.toThrow('changed since planning');
    const replacement = await execute(p, 'plan', name, rerun.run, buildId(rerun));
    await expect(execute(p, 'deploy', name, replacement)).rejects.toThrow('migrated plan');
    select(first);
    await expect(execute({ ...p, configRevision: '2' }, 'deploy', name, id)).rejects.toThrow('profile changed');
    const live = (digest: string, config: string) =>
      writeFileSync(join(root, 'live'), `ghcr.io/rezics/rezics-next/account-api@${digest} running healthy ${config}`);
    // Docker accepted the original deployment, then the workflow reran before the reply arrived.
    writeFileSync(join(root, 'lost'), '');
    await expect(execute(p, 'deploy', name, id)).rejects.toThrow('docker failed');
    rmSync(join(root, 'lost'));
    expect(state().pending[name].plan).toBe(id);
    select(rerun);
    live(first.digest, '1 12 2');
    await expect(execute(p, 'deploy', name, id)).rejects.toThrow('changed since planning');
    live(first.digest, '1 12 1');
    await execute(p, 'deploy', name, id);
    expect(state().current[name]).toMatchObject(first);
    expect(state().migrated).toEqual({});
    const prior = { ...first, run: '11', digest: 'sha256:' + 'd'.repeat(64), configRevision: '0' };
    json('installed.json', { ...state(), previous: { [name]: prior } });
    live(prior.digest, '2');
    await execute({ ...p, configRevision: '2' }, 'rollback', name);
    expect(state().current[name]).toMatchObject({ ...prior, configRevision: '2' });
    expect(readFileSync(join(root, 'writes'), 'utf8')).toBe('platform\nauth\nactivated\nactivated\n');
  } finally {
    process.exitCode = exitCode;
    if (previous === undefined) delete process.env.PATH;
    else process.env.PATH = previous;
    rmSync(root, { recursive: true, force: true });
  }
});

test('persisted Main plans cannot start a migration or deploy across a private protocol change', async () => {
  const temp = resolve(import.meta.dir, '../../.temp');
  mkdirSync(temp, { recursive: true });
  const root = mkdtempSync(join(temp, 'release-main-'));
  const previous = process.env.PATH;
  try {
    const json = (file: string, value: unknown) => writeFileSync(join(root, file), JSON.stringify(value));
    const revision = productRun.head_sha;
    const artifact = (name: 'platform' | 'account-api' | 'main-worker') =>
      candidate(name, revision, '12', 1, 'sha256:' + 'b'.repeat(64));
    json('config.json', { context: 'fixture', domain: 'staging.example.test', configRevision: '1' });
    json('job.json', { ...productRun, head_branch: 'main' });
    writeFileSync(
      join(root, 'gh'),
      `#!/bin/sh
set -eu
if [ "$1" = api ]; then exec /bin/cat "$PATH/job.json"; fi
while [ "$1" != --dir ]; do shift; done
/bin/cp "$PATH/candidate.json" "$2"`,
      { mode: 0o700 },
    );
    writeFileSync(join(root, 'docker'), '#!/bin/sh\necho unexpected > "$PATH/calls"\nexit 1\n', { mode: 0o700 });
    process.env.PATH = root;
    const p = profile('staging', root);
    const worker = artifact('main-worker');
    const current = {
      'account-api': { ...artifact('account-api'), configRevision: '1' },
      platform: { ...artifact('platform'), provides: ['vault-access:1', 'main-authority:1'], configRevision: '1' },
    };
    const old = { ...worker, requires: ['oidc:1', 'main-authority:1'] };
    for (const selected of [worker, old]) {
      const id = recordPlan(p, selected);
      json('candidate.json', selected);
      json('installed.json', { current, previous: {}, pending: {} });
      const reason = selected === old ? 'Main authority' : 'main-authority:2';
      await expect(execute(p, 'migrate', 'main-worker', id)).rejects.toThrow(reason);
      await expect(execute(p, 'deploy', 'main-worker', id)).rejects.toThrow(reason);
    }
    expect(existsSync(join(root, 'calls'))).toBe(false);
  } finally {
    if (previous === undefined) delete process.env.PATH;
    else process.env.PATH = previous;
    rmSync(root, { recursive: true, force: true });
  }
});

test('a native packaging timeout and an unavailable operator profile have distinct private diagnostics', async () => {
  const temp = resolve(import.meta.dir, '../../.temp');
  mkdirSync(temp, { recursive: true });
  const root = mkdtempSync(join(temp, 'release-build-'));
  const previous = process.env.PATH;
  const prior = process.env.REZICS_SECRETS;
  const output: string[] = [];
  const log = console.error;
  try {
    writeFileSync(join(root, 'python3'), '#!/bin/sh\necho archive\necho private-marker >&2\nexec /bin/sleep 15\n', {
      mode: 0o700,
    });
    process.env.PATH = root;
    process.env.REZICS_SECRETS = join(root, 'private-marker');
    console.error = (...values) => output.push(values.join(' '));
    await expect(applications(['build', 'browser', '--timeout-seconds', '1'])).rejects.toThrow(
      /packaging archive .*timed out/,
    );
    expect(output.join('\n')).toContain('last completed output: native browser');
    expect(output.join('\n')).not.toContain('private-marker');
    await expect(applications(['renew', 'vault', '--channel', 'beta', '--approve'])).rejects.toThrow(
      /Preparing operator credentials failed/,
    );
  } finally {
    console.error = log;
    if (previous === undefined) delete process.env.PATH;
    else process.env.PATH = previous;
    if (prior === undefined) delete process.env.REZICS_SECRETS;
    else process.env.REZICS_SECRETS = prior;
    rmSync(root, { recursive: true, force: true });
  }
});
