import { afterEach, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { loadManifest } from './architecture-map.ts';
import { sourceCallers, sourceImportReview } from './architecture.ts';
import { acquireDirectoryLease } from './directory-lease.ts';
import { stageCheckGit } from './check-git.ts';

const script = join(import.meta.dir, 'finish-worktree.ts');
const branch = 'codex/credit-closeout';
const ref = 'refs/heads/' + branch;
const temporary = join(import.meta.dir, '..', '.temp');
const fixtures: string[] = [];

afterEach(() => {
  for (const path of fixtures.splice(0)) rmSync(path, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr || result.error?.message || String(result.status));
  return result.stdout.trim();
}

function fixture(leaseWaitMs = 50) {
  mkdirSync(temporary, { recursive: true });
  const directory = mkdtempSync(join(temporary, 'finish-worktree-test-'));
  fixtures.push(directory);
  const origin = join(directory, 'origin.git');
  const root = join(directory, 'primary');
  const work = join(directory, 'task with spaces');
  const stateDirectory = join(root, '.temp', 'goal');
  const devLeasePath = join(stateDirectory, 'train.lease');
  const taskPath = join(root, '.temp', 'finish-worktree', createHash('sha256').update(ref).digest('hex') + '.lease');
  const env = {
    ...process.env,
    GOAL_STATE_DIRECTORY: stateDirectory,
    GOAL_LOCAL_CONFIG: join(stateDirectory, 'local.json'),
    CLOSEOUT_TEST_PRIMARY: root,
  };
  git(directory, 'init', '--bare', origin);
  git(directory, 'init', '-b', 'dev', root);
  git(root, 'config', 'user.name', 'Closeout Test');
  git(root, 'config', 'user.email', 'closeout@example.test');
  git(root, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(root, '.gitignore'), '/.temp/\n');
  writeFileSync(join(root, 'shared.txt'), 'start\n');
  git(root, 'add', '.');
  git(root, 'commit', '-m', 'Start shared development');
  const base = git(root, 'rev-parse', 'HEAD');
  git(root, 'remote', 'add', 'origin', origin);
  git(root, 'push', 'origin', 'dev');
  git(root, 'worktree', 'add', '-b', branch, work);
  mkdirSync(stateDirectory, { recursive: true });
  writeFileSync(env.GOAL_LOCAL_CONFIG, JSON.stringify({ policy: { leases: { waitMs: leaseWaitMs } } }));
  function commit(cwd: string, path: string, value: string) {
    writeFileSync(join(cwd, path), value + '\n');
    git(cwd, 'add', '--', path);
    git(cwd, 'commit', '-m', value);
    return git(cwd, 'rev-parse', 'HEAD');
  }
  function finish(name = branch, cwd = root, options: string[] = []) {
    const result = spawnSync(process.execPath, ['--no-env-file', script, ...options, name], {
      cwd,
      env,
      encoding: 'utf8',
    });
    return { status: result.status, message: result.stdout + result.stderr };
  }
  const startFinish = () =>
    Bun.spawn([process.execPath, '--no-env-file', script, branch], { cwd: root, env, stdout: 'pipe', stderr: 'pipe' });
  const refs = () => ({
    local: git(root, 'for-each-ref', '--format=%(objectname)', ref),
    remote: git(origin, 'for-each-ref', '--format=%(objectname)', ref),
    live: git(origin, 'rev-parse', 'refs/heads/dev'),
    dev: git(root, 'rev-parse', 'refs/heads/dev'),
  });
  return { origin, root, work, base, devLeasePath, taskPath, commit, finish, startFinish, refs };
}

test('requires owner integration of divergent dev and publishes the exact reviewed source', () => {
  const f = fixture();
  const source = f.commit(f.work, 'task.txt', 'task source');
  git(f.work, 'push', '--set-upstream', 'origin', branch);
  git(f.root, 'config', `branch.${branch}.child.remote`, 'origin');
  const other = f.commit(f.root, 'other.txt', 'upstream change');
  git(f.root, 'push', 'origin', 'dev');
  git(f.root, 'reset', '--hard', f.base);

  expect(f.finish().message).toContain('Integrate Origin dev ' + other);
  expect(f.refs()).toEqual({ dev: f.base, live: other, local: source, remote: source });
  expect(existsSync(f.work)).toBe(true);

  git(f.work, 'merge', '--no-ff', '-m', 'Integrate the reviewed task with current dev', other);
  const reviewed = git(f.work, 'rev-parse', 'HEAD');
  const run = f.finish();
  expect(run.status, run.message).toBe(0);
  expect(f.refs()).toEqual({ dev: reviewed, live: reviewed, local: '', remote: '' });
  expect(git(f.root, 'show', 'HEAD:task.txt')).toBe('task source');
  expect(git(f.root, 'show', 'HEAD:other.txt')).toBe('upstream change');
  const tracking = git(f.root, 'config', '--local', '--name-only', '--list').split('\n');
  expect(tracking).not.toContain(`branch.${branch}.remote`);
  expect(tracking).not.toContain(`branch.${branch}.merge`);
  expect(tracking).toContain(`branch.${branch}.child.remote`);
  expect(existsSync(f.work)).toBe(false);
});

test('a patch-only publication follows the selected DBOS installer without claiming an Auth migration', () => {
  const f = fixture();
  const active = 'patches/dbos.patch';
  mkdirSync(join(f.work, 'patches'));
  for (const service of ['auth', 'kernel']) {
    mkdirSync(join(f.work, 'services', service), { recursive: true });
    f.commit(
      f.work,
      `services/${service}/package.json`,
      JSON.stringify({ dependencies: { '@dbos-inc/dbos-sdk': '5.9.0' }, devDependencies: { dbmate: '2.39.0' } }),
    );
  }
  f.commit(f.work, 'package.json', JSON.stringify({ patchedDependencies: { '@dbos-inc/dbos-sdk@5.9.0': active } }));
  f.commit(f.work, active, 'initial SDK patch');
  git(f.work, 'push', 'origin', 'HEAD:dev');
  const tip = f.commit(f.work, active, 'change a workflow index');
  const result = f.finish();
  expect(result.status, result.message).toBe(0);
  expect(result.message).toContain(`Review Main and Platform installation, Auth DBOS startup at ${tip}`);
  expect(result.message).not.toContain('Auth migration');
});

test.each([
  ['services/auth/scripts/production.ts', 'Account installation entry', 'dispatch Platform before Auth'],
  ['services/auth/src/adapters/request-retention.ts', 'Auth DBOS startup', 'install the request trigger'],
])('publishing %s alone flags %s for review', (file, review, change) => {
  const f = fixture();
  mkdirSync(dirname(join(f.work, file)), { recursive: true });
  const tip = f.commit(f.work, file, change);
  const result = f.finish();
  expect(result.status, result.message).toBe(0);
  expect(result.message).toContain(`Review ${review} at ${tip}`);
  expect(result.message).not.toContain('Auth migration');
});

test('a message-only edit identifies an unchanged Web case still quoting the old label', () => {
  const f = fixture();
  const file = 'apps/web/messages/zh-Hant.json';
  const canvas = 'apps/web/tests/book-canvas.test.tsx';
  mkdirSync(join(f.work, 'apps/web/messages'), { recursive: true });
  mkdirSync(join(f.work, 'apps/web/tests'), { recursive: true });
  f.commit(f.work, canvas, "expect(label).toBe('繪本主題清單');");
  f.commit(f.work, 'apps/web/tests/reader.test.ts', "expect(title).toBe('書籍動態');");
  f.commit(f.work, file, JSON.stringify({ collections: '繪本主題清單', feed: '書籍動態' }));
  git(f.work, 'push', 'origin', 'HEAD:dev');
  f.commit(f.work, file, JSON.stringify({ collections: '主題繪本集', activity: '書籍動態' }));
  const result = f.finish();
  expect(result.status, result.message).toBe(0);
  expect(result.message).toContain(`Review ${canvas}:1 — still quotes the former text of zh-Hant collections`);
  expect(result.message).not.toContain('reader.test.ts');
});

test('a moved story identifies the still-cited path at publication without changing the reviewed tip', () => {
  const f = fixture();
  const old = 'apps/web/src/old.stories.tsx';
  const edited = 'apps/web/src/shelf.stories.tsx';
  const input = 'apps/web/src/stories/label.ts';
  const cases = ['library', 'reader'].map((name) => `apps/web/src/${name}.stories.tsx`);
  const shelf = (page: number) =>
    `import type { Label } from './stories/label';
    const title: Label = '📚 Reader’s shelf'; export const Guest = { title }, Member = { page: ${page} };`;
  const inventory = 'apps/web/.storybook/coverage/library.md';
  const route = 'apps/web/src/routes/@{$handle}.tsx';
  mkdirSync(join(f.work, 'apps/web/src/stories'), { recursive: true });
  mkdirSync(join(f.work, 'apps/web/src/routes'));
  mkdirSync(join(f.work, 'apps/web/.storybook/coverage'), { recursive: true });
  f.commit(f.work, input, "export type Label = string; export const title = 'Books';");
  for (const file of cases)
    f.commit(f.work, file, "import { title } from './stories/label'; export const Guest = { title };");
  f.commit(f.work, old, 'export const Guest = {}');
  f.commit(f.work, edited, shelf(1));
  const retired = 'apps/web/src/retired.tsx';
  f.commit(f.work, retired, 'export const page = true;');
  f.commit(
    f.work,
    inventory,
    `| ${old}#Guest |\n| ${edited}#Guest |\n| ${edited}#Member |\n| ${cases.join(' | ')} |\n` +
      `| ${route} | Open shelf | guest | ${cases[0]}#Guest | missing |\n\n` +
      `| ${route} | Return to book | guest | ${cases[1]}#Guest |`,
  );
  const shared = 'access/migrations/20261025100000_shared.sql';
  const sql = 'services/kernel/db/' + shared;
  const mainDump = 'services/kernel/db/access/schema.sql';
  const authDump = 'services/auth/db/schema.sql';
  mkdirSync(join(f.work, 'services/kernel/db/access/migrations'), { recursive: true });
  mkdirSync(join(f.work, 'services/platform/db'), { recursive: true });
  f.commit(f.work, 'services/platform/db/shared.txt', shared);
  const previous = 'services/kernel/db/access/migrations/20261025140000_local.sql';
  writeFileSync(join(f.work, previous), '-- migrate:up\nselect 3;');
  writeFileSync(join(f.work, mainDump), '-- access schema');
  writeFileSync(join(f.work, route), 'export const preload = true;');
  git(f.work, 'add', mainDump, previous, route);
  f.commit(f.work, sql, '-- migrate:up\nselect 1;');
  git(f.work, 'push', 'origin', 'HEAD:dev');
  git(f.work, 'mv', previous, previous.replace('20261025140000', '20261025120000'));
  f.commit(f.work, edited, shelf(2));
  f.commit(f.work, input, "export type Label = string; export const title = 'New books';");
  git(f.work, 'rm', mainDump);
  mkdirSync(join(f.work, 'services/auth/db'), { recursive: true });
  writeFileSync(join(f.work, authDump), '-- auth schema');
  writeFileSync(join(f.work, route), 'export const preload = false;');
  git(f.work, 'add', authDump, route);
  f.commit(f.work, sql, '-- migrate:up\nselect 2;');
  git(f.work, 'mv', old, 'apps/web/src/current.stories.tsx');
  git(f.work, 'rm', retired);
  mkdirSync(join(f.work, 'docs/architecture'), { recursive: true });
  f.commit(
    f.work,
    'docs/architecture/modules.json',
    JSON.stringify({
      version: 1,
      sourceRoots: [{ path: 'apps/web/src', extensions: ['.tsx'], exclude: ['**/*.stories.*'] }],
      modules: [{ id: 'web', paths: ['apps/web/src/owned.tsx'], publicEntries: [retired] }],
    }),
  );
  f.commit(f.work, 'apps/web/src/owned.tsx', 'export const page = true;');
  f.commit(f.work, 'apps/web/src/unowned.tsx', 'export const orphan = true;');
  mkdirSync(join(f.work, 'packages/new/src'), { recursive: true });
  f.commit(f.work, 'packages/new/src/index.ts', 'export const value = 1;');
  const tip = git(f.work, 'rev-parse', 'HEAD');
  const result = f.finish();
  expect(result.status, result.message).toBe(0);
  expect(result.message).toContain(inventory + ':1');
  expect(result.message.indexOf(inventory + ':3 #Member')).toBeGreaterThan(result.message.indexOf(inventory + ':1'));
  expect(result.message).not.toContain(inventory + ':2');
  expect(result.message).toContain(inventory + ':4 — 2 cited files');
  expect(result.message).toContain(`bun run guide --path '${input}' --all`);
  expect(result.message).toContain(inventory + ':5 — 2 mapped route outcomes');
  expect(result.message).toContain(`bun run guide --path '${route}' --all`);
  expect(result.message).toContain(`Review Main, Platform migration inputs at ${tip}.`);
  expect(result.message).toContain(
    'Main — 1 edited in place (20261025100000). 1 removed (20261025140000). 1 added (20261025120000). ' +
      '1 same SQL under a new version (20261025140000 → 20261025120000).',
  );
  expect(result.message).toContain(
    'Platform — 1 edited in place (20261025100000). ' +
      'Recheck each affected store’s evidence for fresh installs, restored copies and same-edition replay.',
  );
  expect(result.message).toContain('earlier pre-release histories in Main, Platform, use separate empty databases');
  expect(result.message).toContain(
    'before reusing data. Recheck Auth and Main schema.sql changes against captured dumps.',
  );
  expect(result.message).toContain('removed ' + retired + ' — still listed in web.publicEntries');
  expect(result.message).toContain(old);
  expect(result.message).toContain('apps/web/src/unowned.tsx');
  expect(result.message).toContain('missing source root for packages/new/src');
  expect(result.message).not.toContain('apps/web/src/owned.tsx');
  expect(result.message).not.toContain('current.stories.tsx');
  expect(f.refs()).toEqual({ dev: tip, live: tip, local: '', remote: '' });
});

test('publication reports new private imports, external code and omitted data under production roots', () => {
  const f = fixture();
  const page = 'apps/web/src/page.tsx';
  const config = 'apps/web/tsconfig.json';
  const peer = 'apps/web/src/peer';
  mkdirSync(join(f.work, peer), { recursive: true });
  mkdirSync(join(f.work, 'docs/architecture'), { recursive: true });
  f.commit(f.work, config, JSON.stringify({ compilerOptions: { paths: { 'peer/*': ['src/peer/*'] } } }));
  f.commit(
    f.work,
    'docs/architecture/modules.json',
    JSON.stringify({
      version: 1,
      sourceRoots: [{ path: 'apps/web/src', extensions: ['.tsx'], exclude: ['**/fixture.json'] }],
      modules: [
        { id: 'web', kind: 'adapter', paths: [page], publicEntries: [], allowedDependencies: ['peer'] },
        {
          id: 'peer',
          kind: 'adapter',
          paths: [peer + '/**'],
          publicEntries: [peer + '/read.tsx'],
          compositionEntries: [peer + '/bind.tsx'],
          allowedDependencies: [],
        },
      ],
    }),
  );
  for (const name of ['old', 'read', 'bind', 'retired'])
    writeFileSync(join(f.work, peer, name + '.tsx'), 'export type Item = string;');
  git(f.work, 'add', peer);
  mkdirSync(join(f.work, 'apps/web/scripts'), { recursive: true });
  f.commit(f.work, 'apps/web/scripts/shared.ts', 'export const name = "shared";');
  f.commit(f.work, 'apps/web/scripts/names.json', '[]');
  f.commit(f.work, peer + '/mapping.json', '{}');
  f.commit(f.work, peer + '/fixture.json', '{}');
  const old = "import 'peer/old';";
  const retired = `type import "peer/retired" #1 => ${peer}/retired.tsx`;
  const exceptions = [`value import "peer/old" #1 => ${peer}/old.tsx`, retired].map((edge) => ({
    rule: 'rule 2',
    file: page,
    edge,
  }));
  f.commit(
    f.work,
    'docs/architecture/boundary-baseline.json',
    JSON.stringify({ version: 1, modules: { web: { owner: 'web', reason: 'existing', violations: exceptions } } }),
  );
  const base = f.commit(f.work, page, old + "\nimport type { Item } from 'peer/retired';");
  git(f.work, 'push', 'origin', 'HEAD:dev');
  git(f.root, 'merge', '--ff-only', base);
  writeFileSync(join(f.root, config), '{}');
  const tip = f.commit(
    f.work,
    page,
    [
      old,
      "import 'peer/read';",
      "import type { Item } from 'peer/bind';",
      "import '../scripts/shared';",
      "import '../scripts/names.json';",
      "import 'peer/mapping.json';",
      "import 'peer/fixture.json';",
    ].join('\n'),
  );
  const result = f.finish(branch, f.work);
  expect(result.status, result.message).toBe(0);
  expect(result.message).toContain(`Review ${page}:3 — web -> peer via ${peer}/bind.tsx (private entry)`);
  expect(result.message).not.toContain(peer + '/read.tsx');
  expect(result.message).not.toContain(peer + '/old.tsx');
  expect(result.message).toContain(`boundary-baseline.json for ${page} — ${retired}`);
  expect(result.message).toContain(page + ':4 — apps/web/scripts/shared.ts is outside production roots');
  expect(result.message).not.toContain('names.json');
  expect(result.message).toContain(page + ':6 — ' + peer + '/mapping.json is omitted');
  expect(result.message).not.toContain('fixture.json');
  expect(readFileSync(join(f.root, config), 'utf8')).toBe('{}');
  expect(f.refs()).toEqual({ dev: tip, live: tip, local: '', remote: '' });
});

test('tracked JSON, WebP, SVG and CSS moves reach unchanged production and story imports', () => {
  const f = fixture();
  for (const dir of ['docs/architecture', 'src', 'stories', 'fixtures'])
    mkdirSync(join(f.work, dir), { recursive: true });
  const art = 'fixtures/harbour.webp';
  const data = 'fixtures/shelf.json';
  const mark = 'fixtures/reader.svg';
  const style = 'src/styles.css';
  const generated = 'src/generated.json';
  for (const file of [art, data, generated, 'stories/harbour.webp', 'fixtures/kept.json'])
    writeFileSync(join(f.work, file), '{}');
  writeFileSync(join(f.work, mark), '<svg/>');
  writeFileSync(join(f.work, style), 'body { color: inherit }');
  writeFileSync(
    join(f.work, 'src/page.ts'),
    `import cover from '../fixtures/harbour.webp?url';
import shelf from '../fixtures/shelf.json';
import './generated.json';
import './already-missing.json';
import '../fixtures/kept.json';
const stylesheet = () => import('./styles.css?url');
import '@rezics/ui/styles.css';
import mark from '../fixtures/reader.svg?url';
import '@rezics/ui/brand/reader.svg?url';
const logo = '../fixtures/reader.svg';`,
  );
  writeFileSync(
    join(f.work, 'stories/page.ts'),
    `import cover from '../fixtures/harbour.webp#preview';
const load = () => import('../fixtures/shelf.json');
import './harbour.webp?url';
// import '../fixtures/shelf.json';
import '../src/styles.css';
import icon from '../fixtures/reader.svg?raw';`,
  );
  for (let i = 0; i < 129; i++) writeFileSync(join(f.work, 'stories', i + '.ts'), "import '../fixtures/kept.json';");
  git(f.work, 'add', 'src', 'stories', 'fixtures');
  f.commit(
    f.work,
    'docs/architecture/modules.json',
    JSON.stringify({
      version: 1,
      sourceRoots: [{ path: 'src', extensions: ['.ts', '.css'], generatedEntries: [generated] }],
      modules: [{ id: 'web', kind: 'adapter', paths: ['src/**'], publicEntries: [], allowedDependencies: [] }],
    }),
  );
  git(f.work, 'push', 'origin', 'HEAD:dev');
  const manifest = loadManifest(f.work);
  const callers = sourceCallers(f.work, manifest, art);
  const marks = sourceCallers(f.work, manifest, mark);
  const styles = sourceCallers(f.work, manifest, style);
  const popular = sourceCallers(f.work, manifest, 'fixtures/kept.json', true);
  git(f.work, 'mv', art, 'fixtures/port.webp');
  git(f.work, 'mv', mark, 'fixtures/book.svg');
  git(f.work, 'mv', style, 'src/site.css');
  git(f.work, 'rm', data, generated);
  f.commit(f.work, 'fixtures/kept.json', '{"updated":true}');
  const result = f.finish();
  expect(result.status, result.message).toBe(0);
  expect(result.message.split('\n').filter((line) => line.includes('still points to deleted'))).toEqual([
    `Review src/page.ts:1 — ../fixtures/harbour.webp?url still points to deleted ${art}`,
    `Review src/page.ts:2 — ../fixtures/shelf.json still points to deleted ${data}`,
    `Review src/page.ts:6 — ./styles.css?url still points to deleted ${style}`,
    `Review src/page.ts:8 — ../fixtures/reader.svg?url still points to deleted ${mark}`,
    `Review stories/page.ts:1 — ../fixtures/harbour.webp#preview still points to deleted ${art}`,
    `Review stories/page.ts:2 — ../fixtures/shelf.json still points to deleted ${data}`,
    `Review stories/page.ts:5 — ../src/styles.css still points to deleted ${style}`,
    `Review stories/page.ts:6 — ../fixtures/reader.svg?raw still points to deleted ${mark}`,
  ]);
  expect(callers?.callersInProduction).toEqual(['src/page.ts:1 — ../fixtures/harbour.webp?url']);
  expect(callers?.callersOutsideProduction).toEqual(['stories/page.ts:1 — ../fixtures/harbour.webp#preview']);
  expect(marks?.callersInProduction).toEqual(['src/page.ts:8 — ../fixtures/reader.svg?url']);
  expect(marks?.callersOutsideProduction).toEqual(['stories/page.ts:6 — ../fixtures/reader.svg?raw']);
  expect(styles?.callersInProduction).toEqual(['src/page.ts:6 — ./styles.css?url']);
  expect(styles?.callersOutsideProduction).toEqual(['stories/page.ts:5 — ../src/styles.css']);
  expect(popular?.callersInProduction).toEqual(['src/page.ts:5 — ../fixtures/kept.json']);
  expect(popular?.callersOutsideProduction).toContain('Over 128 candidate files');
});

test('a manifest-only restriction reaches unchanged callers without revoking composition access', () => {
  const f = fixture();
  const dir = 'apps/web/src';
  const page = dir + '/page.ts';
  const root = dir + '/root.ts';
  const view = dir + '/peer/view.ts';
  const bind = dir + '/peer/bind.ts';
  const manifest = (restrict: boolean) =>
    JSON.stringify({
      version: 1,
      sourceRoots: [{ path: dir, extensions: ['.ts'] }],
      modules: [
        { id: 'web', kind: 'adapter', paths: [page], publicEntries: [], allowedDependencies: ['peer'] },
        { id: 'routes', kind: 'composition root', paths: [root], publicEntries: [], allowedDependencies: ['peer'] },
        {
          id: 'peer',
          kind: 'adapter',
          paths: [dir + '/peer/**'],
          allowedDependencies: [],
          publicEntries: restrict ? [] : [view],
          compositionEntries: restrict ? [view] : [bind],
        },
      ],
    });
  mkdirSync(join(f.work, dir, 'peer'), { recursive: true });
  mkdirSync(join(f.work, 'docs/architecture'), { recursive: true });
  writeFileSync(join(f.work, page), "import type { View } from './peer/view';");
  writeFileSync(join(f.work, root), "import './peer/view';\nimport './peer/bind';");
  writeFileSync(join(f.work, view), 'export type View = string;');
  writeFileSync(join(f.work, bind), 'export const bind = true;');
  git(f.work, 'add', dir);
  f.commit(f.work, 'docs/architecture/modules.json', manifest(false));
  git(f.work, 'push', 'origin', 'HEAD:dev');
  f.commit(f.work, 'docs/architecture/modules.json', manifest(true));
  const result = f.finish();
  expect(result.status, result.message).toBe(0);
  expect(result.message).toContain(page + ':1 — web -> peer via ' + view + ' (private entry)');
  expect(result.message).toContain(root + ':2 — routes -> peer via ' + bind + ' (private entry)');
  expect(result.message).not.toContain(root + ':1 —');
});

test('publication follows withdrawn package names across deletion, restriction and replacement', () => {
  const f = fixture();
  const pkg = 'packages/distribution';
  const src = 'apps/web/src';
  const page = src + '/plan.ts';
  const reader = src + '/reader.ts';
  const root = src + '/root.ts';
  const support = 'apps/web/tests/plan.ts';
  const config = 'apps/web/tsconfig.json';
  const provider = pkg + '/src/provider.ts';
  const view = pkg + '/src/view.ts';
  const replacement = pkg + '/src/current.ts';
  const manifest = (before: boolean) =>
    JSON.stringify({
      version: 1,
      sourceRoots: [src, pkg + '/src'].map((path) => ({ path, extensions: ['.ts'] })),
      modules: [
        {
          id: 'web',
          kind: 'application',
          paths: [page, reader],
          publicEntries: [],
          allowedDependencies: ['distribution'],
        },
        {
          id: 'routes',
          kind: 'composition root',
          paths: [root],
          publicEntries: [],
          allowedDependencies: ['distribution'],
        },
        {
          id: 'distribution',
          kind: 'core',
          paths: [pkg + '/src/**'],
          publicEntries: before
            ? ['@fixture/dist/kernel', '@fixture/dist/read', '@fixture/dist/moved', '@fixture/dist/conditional']
            : [replacement],
          compositionEntries: before ? [] : [view],
          allowedDependencies: [],
        },
      ],
    });
  const metadata = (before: boolean) =>
    JSON.stringify({
      name: '@fixture/dist',
      exports: {
        ...(before
          ? {
              './kernel': './src/provider.ts',
              './conditional': { types: './src/view.ts', default: './src/provider.ts' },
            }
          : {}),
        './read': './src/view.ts',
        './moved': before ? './src/provider.ts' : './src/current.ts',
      },
    });
  for (const dir of ['docs/architecture', src, 'apps/web/tests', pkg + '/src'])
    mkdirSync(join(f.work, dir), { recursive: true });
  for (const file of [provider, view, replacement]) writeFileSync(join(f.work, file), 'export type Plan = string;');
  writeFileSync(join(f.work, page), "import type { Plan } from '@fixture/dist/kernel';");
  writeFileSync(join(f.work, reader), 'export type { Plan } from "@fixture/dist/read";');
  writeFileSync(
    join(f.work, root),
    "import '@fixture/dist/read';\nimport '@fixture/dist/moved';\nimport '@fixture/dist/conditional';",
  );
  writeFileSync(join(f.work, support), "import '@fixture/dist/kernel';\nimport '@fixture/dist/read';");
  writeFileSync(join(f.work, pkg, 'package.json'), metadata(true));
  writeFileSync(join(f.work, config), '{}');
  git(f.work, 'add', 'apps', pkg);
  const base = f.commit(f.work, 'docs/architecture/modules.json', manifest(true));
  git(f.work, 'push', 'origin', 'HEAD:dev');
  git(f.root, 'merge', '--ff-only', base);
  // A local mapping would make the retired name resolve to a public file.
  writeFileSync(
    join(f.root, config),
    JSON.stringify({ compilerOptions: { paths: { '@fixture/dist/kernel': ['../../' + replacement] } } }),
  );
  git(f.work, 'rm', provider);
  writeFileSync(join(f.work, pkg, 'package.json'), metadata(false));
  git(f.work, 'add', pkg);
  f.commit(f.work, 'docs/architecture/modules.json', manifest(false));
  const result = f.finish(branch, f.work);
  expect(result.status, result.message).toBe(0);
  expect(result.message).toContain(page + ':1 — @fixture/dist/kernel has no published target after entry withdrawal');
  expect(result.message).toContain(reader + ':1 — web -> distribution via ' + view + ' (private entry)');
  expect(result.message).not.toContain(root + ':');
  expect(result.message).not.toContain(support + ':');
});

function kernelSources(f: ReturnType<typeof fixture>) {
  const { work } = f;
  const dir = 'services/kernel/src';
  mkdirSync(join(work, dir), { recursive: true });
  mkdirSync(join(work, 'docs/architecture'), { recursive: true });
  f.commit(
    work,
    'docs/architecture/modules.json',
    JSON.stringify({
      version: 1,
      sourceRoots: [{ path: dir, extensions: ['.ts'] }],
      modules: [{ id: 'kernel', kind: 'adapter', paths: [dir + '/**'], publicEntries: [], allowedDependencies: [] }],
    }),
  );
  return dir;
}

test('a published Kernel provider loses its literal exemption for unchanged direct callers', () => {
  const f = fixture();
  const dir = kernelSources(f);
  const leaf = dir + '/defaults.ts';
  f.commit(f.work, leaf, 'export const cap = 4;');
  f.commit(f.work, dir + '/prior.ts', 'export const count = Number("1");');
  const base = f.commit(
    f.work,
    dir + '/unchanged.ts',
    [
      "import { cap } from './defaults';",
      "import { count } from './prior';",
      'export const existing = count;',
      'export const ceiling = cap;',
      'export function deferred() { return cap; }',
    ].join('\n'),
  );
  git(f.work, 'push', 'origin', 'HEAD:dev');
  git(f.root, 'merge', '--ff-only', base);
  f.commit(f.work, leaf, 'export const cap = Number("4");');
  const helper = 'apps/web/.storybook/registration.stories.tsx';
  mkdirSync(join(f.work, 'apps/web/.storybook'), { recursive: true });
  f.commit(f.work, helper, "import { count, previous as start } from '../../../services/kernel/src/prior.ts';");
  const missing = helper + ':1 — ' + dir + '/prior.ts does not export previous';
  expect(sourceImportReview(f.work, loadManifest(f.work), helper)?.missingExports).toEqual([missing]);
  const result = f.finish(branch, f.work);
  expect(result.status, result.message).toBe(0);
  expect(result.message).toContain('Review ' + missing);
  expect(result.message).toContain('ceiling reads cap from ./defaults at load time');
  expect(result.message).not.toContain('existing reads count');
  expect(result.message).not.toContain('deferred reads cap');
});

test('published Kernel initializers and removed native bindings stay visible with a dirty local dependency', () => {
  const f = fixture();
  const dir = kernelSources(f);
  const provider = dir + '/provider.ts';
  const caller = dir + '/consumer.ts';
  const native = 'apps/web/tests/native/stack.tsx';
  mkdirSync(join(f.work, 'apps/web/tests/native'), { recursive: true });
  const setup = '../../../../services/kernel/src/provider.ts';
  f.commit(
    f.work,
    native,
    [
      `const { readSetup: start = () => 0 } = await import('${setup}');`,
      `import * as panel from '${setup}';`,
      'const preview = <panel.Setup />;',
      'const read = panel.readSetup;',
      `const load = (await import('${setup}')).readSetup;`,
      `const [{ readSetup: retry }] = await Promise.all([import('${setup}')]);`,
      `import * as local from '${setup}';`,
      'const render = (local: typeof panel) => local.sample;',
      'type Example = { [panel.sample]: boolean };',
      "const key = panel['sample'];",
      `// import { sample } from '${setup}'`,
      `import type { Snapshot as Captured, Token } from '${setup}';`,
    ].join('\n'),
  );
  const definition = 'export const count = Number("2");';
  f.commit(
    f.work,
    provider,
    definition +
      ' export const readSetup = () => count; export const Setup = () => null; export const sample = 1;' +
      ' export interface Snapshot { count: number } export class Token {}',
  );
  f.commit(f.work, dir + '/limits.ts', 'export const limit = 1;');
  const imports = "import { count } from './provider';\nimport { limit } from './limits';\n";
  const base = f.commit(f.work, caller, imports + 'export function size() { return count + limit; }');
  git(f.work, 'push', 'origin', 'HEAD:dev');
  git(f.root, 'merge', '--ff-only', base);
  writeFileSync(join(f.root, provider), 'export const count = 1; export const readSetup = () => count;');
  f.commit(f.work, provider, definition + ' export type Token = string;');
  const tip = f.commit(
    f.work,
    caller,
    imports + "export type { MissingInput } from './limits';\nexport const size = count + limit;",
  );
  // Let the owner see both groups in the task checkout before handing it off.
  const manifest = loadManifest(f.work);
  const uses = sourceCallers(f.work, manifest, provider, true);
  expect(uses?.callersInProduction).toEqual([`${caller}:1 — count`]);
  expect(uses?.callersOutsideProduction).toContain(`${native}:12 — type Snapshot, type Token`);
  expect(sourceCallers(f.work, manifest, dir + '/limits.ts')?.missingExports).toEqual([
    `${caller}:3 — ${dir}/limits.ts does not export MissingInput`,
  ]);
  const result = f.finish(branch, f.work);
  expect(result.status, result.message).toBe(0);
  expect(result.message).toContain('size reads count from ./provider at load time');
  expect(result.message).not.toContain('reads limit');
  expect(result.message).toContain(`Review ${native}:3 — ${provider} no longer exports Setup`);
  for (const line of [1, 4, 5, 6])
    expect(result.message).toContain(`Review ${native}:${line} — ${provider} no longer exports readSetup`);
  expect(result.message).toContain(`Review ${native}:12 — ${provider} no longer exports Snapshot`);
  expect(result.message).toContain(`Review ${caller}:3 — ${dir}/limits.ts does not export MissingInput`);
  expect(result.message).not.toContain('no longer exports Token');
  expect(result.message).not.toContain('no longer exports sample');
  expect(f.refs()).toEqual({ dev: tip, live: tip, local: '', remote: '' });
});

test('merges local dev before pushing and preserves disjoint primary edits', () => {
  const f = fixture();
  const source = f.commit(f.work, 'task.txt', 'task source');
  git(f.work, 'push', 'origin', branch);
  const editing = 'primary edit in progress\n';
  const primaryFile = join(f.root, 'shared.txt');
  writeFileSync(primaryFile, editing);
  writeFileSync(
    join(f.origin, 'hooks', 'pre-receive'),
    '#!/bin/sh\nwhile read old new ref; do\n' +
      '  if [ "$ref" = refs/heads/dev ]; then\n' +
      '    test "$(git --git-dir="$CLOSEOUT_TEST_PRIMARY/.git" rev-parse refs/heads/dev)" = "$new" || exit 1\n' +
      '  fi\n' +
      'done\n',
    { mode: 0o755 },
  );

  const run = f.finish(branch, f.work);

  expect(run.status, run.message).toBe(0);
  expect(f.refs()).toEqual({ dev: source, live: source, local: '', remote: '' });
  expect(readFileSync(primaryFile, 'utf8')).toBe(editing);
  expect(git(f.root, 'status', '--porcelain')).toBe('M shared.txt');
  expect(existsSync(f.work)).toBe(false);
});

test('keeps both refs and the worktree when incoming dev would overwrite primary edits', () => {
  const f = fixture();
  const source = f.commit(f.work, 'shared.txt', 'task update');
  const primaryFile = join(f.root, 'shared.txt');
  writeFileSync(primaryFile, 'uncommitted primary edit\n');

  const run = f.finish(branch, f.work);
  expect(run.status).toBe(1);
  expect(run.message).toContain('would be overwritten');
  expect(f.refs()).toEqual({ dev: f.base, live: f.base, local: source, remote: '' });
  expect(readFileSync(primaryFile, 'utf8')).toBe('uncommitted primary edit\n');
  expect(existsSync(f.work)).toBe(true);
});

test('the pre-push guard refuses a raw dev update before local integration', () => {
  const f = fixture();
  const source = f.commit(f.work, 'task.txt', 'task source');
  symlinkSync(join(import.meta.dir, 'check-local-dev-push.sh'), join(f.root, '.git', 'hooks', 'pre-push'));
  const push = spawnSync('git', ['push', 'origin', 'HEAD:refs/heads/dev'], { cwd: f.work, encoding: 'utf8' });
  expect(push.status).toBe(1);
  expect(push.stderr).toContain('Integrate the reviewed changes into local dev');
  expect(f.refs()).toEqual({ dev: f.base, live: f.base, local: source, remote: '' });

  git(f.root, 'merge', '--ff-only', source);
  git(f.root, 'push', 'origin', 'refs/heads/dev:refs/heads/dev');
  expect(f.refs()).toEqual({ dev: source, live: source, local: source, remote: '' });
});

test('waits for the writer and checks the new Origin dev before publishing', async () => {
  const f = fixture(4_000);
  const source = f.commit(f.work, 'task.txt', 'task source');
  const devLease = acquireDirectoryLease(f.devLeasePath);
  const indexLock = join(f.root, '.git', 'index.lock');
  writeFileSync(indexLock, '', { flag: 'wx' });
  const finish = f.startFinish();
  try {
    const deadline = Date.now() + 2_000;
    while (!existsSync(f.taskPath) && finish.exitCode === null && Date.now() < deadline) await Bun.sleep(10);
    expect(existsSync(f.taskPath)).toBe(true);
    expect(finish.exitCode).toBeNull();
    expect(f.refs()).toEqual({ dev: f.base, live: f.base, local: source, remote: '' });

    rmSync(indexLock);
    const other = f.commit(f.root, 'other.txt', 'source from the active writer');
    git(f.root, 'push', 'origin', 'dev');
    devLease.release();

    const message = await new Response(finish.stderr).text();
    expect(await finish.exited, message).toBe(1);
    expect(message).toContain('Integrate Origin dev ' + other);
    expect(f.refs()).toEqual({ dev: other, live: other, local: source, remote: '' });
    expect(existsSync(f.work)).toBe(true);
    expect(existsSync(f.taskPath)).toBe(false);
  } finally {
    if (finish.exitCode === null) {
      finish.kill();
      await finish.exited;
    }
    devLease.release();
  }
});

test('locally retires a published task while the dev lock is held', () => {
  const f = fixture();
  const source = f.commit(f.work, 'task.txt', 'task source');
  const noUpdatePrimary = ['--no-update-primary'];
  const devLease = acquireDirectoryLease(f.devLeasePath);
  try {
    expect(f.finish(branch, f.work, noUpdatePrimary).message).toContain('only retires tasks already published');
    expect(f.refs()).toEqual({ dev: f.base, live: f.base, local: source, remote: '' });

    git(f.work, 'push', 'origin', source + ':refs/heads/dev', branch);
    expect(f.finish(branch, f.work, noUpdatePrimary).message).toContain('without a remote task branch');
    expect(f.refs()).toEqual({ dev: f.base, live: source, local: source, remote: source });
    git(f.work, 'push', 'origin', ':' + ref);

    const peer = join(f.root, '.temp', 'publisher');
    git(f.root, 'clone', '-b', 'dev', f.origin, peer);
    git(peer, 'config', 'user.name', 'Closeout Test');
    git(peer, 'config', 'user.email', 'closeout@example.test');
    git(peer, 'config', 'commit.gpgsign', 'false');
    const published = f.commit(peer, 'later.txt', 'later dev source');
    git(peer, 'push', 'origin', 'dev');
    const tracking = git(f.root, 'rev-parse', 'refs/remotes/origin/dev');
    const owner = readdirSync(f.devLeasePath);
    const timeout = f.finish();
    expect(timeout.status).toBe(1);
    expect(timeout.message).toContain('Lease held after waiting 50ms: ' + f.devLeasePath);
    expect(readdirSync(f.devLeasePath)).toEqual(owner);
    expect(f.refs()).toEqual({ dev: f.base, live: published, local: source, remote: '' });
    expect(existsSync(f.work)).toBe(true);
    expect(existsSync(f.taskPath)).toBe(false);

    const task = acquireDirectoryLease(f.taskPath);
    try {
      expect(f.finish(branch, f.work, noUpdatePrimary).message).toContain('Lease held: ' + f.taskPath);
      expect(f.finish().message).toContain('Lease held: ' + f.taskPath);
    } finally {
      task.release();
    }
    const run = f.finish(branch, f.work, noUpdatePrimary);
    expect(run.status, run.message).toBe(0);
    expect(f.refs()).toEqual({ dev: f.base, live: published, local: '', remote: '' });
    expect(git(f.root, 'rev-parse', 'refs/remotes/origin/dev')).toBe(tracking);
    expect(existsSync(f.work)).toBe(false);
  } finally {
    devLease.release();
  }
});

test('retries failed publication and then exact remote retirement after source removal', () => {
  const f = fixture();
  const source = f.commit(f.work, 'task.txt', 'task source');
  git(f.work, 'push', 'origin', branch);
  const hook = join(f.origin, 'hooks', 'pre-receive');
  writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  expect(f.finish().message).toContain('pre-receive hook declined');
  expect(f.refs()).toEqual({ dev: source, live: f.base, local: source, remote: source });
  expect(existsSync(f.work)).toBe(true);
  rmSync(hook);
  git(f.origin, 'config', 'receive.denyDeletes', 'true');

  const first = f.finish();
  expect(first.status, first.message).toBe(1);
  expect(first.message).toContain('deletion prohibited');
  expect(f.refs()).toEqual({ dev: source, live: source, local: source, remote: source });
  expect(existsSync(f.work)).toBe(false);

  git(f.origin, 'config', '--unset', 'receive.denyDeletes');
  const retry = f.finish();
  expect(retry.status, retry.message).toBe(0);
  expect(f.refs()).toEqual({ dev: source, live: source, local: '', remote: '' });
});

test('preserves a failed local landing while the task owner integrates a concurrent Origin change', () => {
  const f = fixture();
  const source = f.commit(f.work, 'task.txt', 'task source');
  const hook = join(f.origin, 'hooks', 'pre-receive');
  writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  expect(f.finish().status).toBe(1);
  expect(f.refs()).toEqual({ dev: source, live: f.base, local: source, remote: '' });
  rmSync(hook);

  const peer = join(f.root, '.temp', 'publisher');
  git(f.root, 'worktree', 'add', '--detach', peer, f.base);
  const other = f.commit(peer, 'other.txt', 'concurrent Origin change');
  git(peer, 'push', 'origin', 'HEAD:refs/heads/dev');
  expect(f.finish().message).toContain('Integrate Origin dev');
  git(f.work, 'merge', '--no-ff', '-m', 'Review the task together with the current dev', other);
  const reviewed = git(f.work, 'rev-parse', 'HEAD');

  const run = f.finish(branch, f.work);
  expect(run.status, run.message).toBe(0);
  expect(f.refs()).toEqual({ dev: reviewed, live: reviewed, local: '', remote: '' });
});

test('retires the ignored immutable Git snapshot cache only after source approval', async () => {
  const f = fixture();
  const source = f.commit(f.work, 'task.txt', 'task source');
  mkdirSync(join(f.work, '.temp'));
  await stageCheckGit(f.work, join(f.root, '.temp', 'artifacts'));
  const cache = join(f.work, '.temp', 'remote-check-git-cache', 'rezics-native-git-snapshot-v1');
  const snapshot = join(cache, readdirSync(cache)[0]!);
  expect(statSync(snapshot).mode & 0o777).toBe(0o555);

  const untracked = join(f.work, 'untracked.txt');
  writeFileSync(untracked, 'unfinished work');
  expect(f.finish().message).toContain('has changes');
  expect(statSync(snapshot).mode & 0o777).toBe(0o555);
  rmSync(untracked);

  const pending = join(cache, '.pending-fixture');
  mkdirSync(pending);
  expect(f.finish().message).toContain('snapshot cache preparation is unsettled');
  expect(statSync(snapshot).mode & 0o777).toBe(0o555);
  expect(f.refs()).toEqual({ dev: source, live: source, local: source, remote: '' });
  rmSync(pending, { recursive: true });

  const run = f.finish();
  expect(run.status, run.message).toBe(0);
  expect(existsSync(f.work)).toBe(false);
  expect(f.refs()).toEqual({ dev: source, live: source, local: '', remote: '' });
});

test('refuses divergent, unpublished, locked, dirty, foreign and protected sources before cleanup', () => {
  const f = fixture();
  const source = f.commit(f.work, 'shared.txt', 'task update');
  git(f.work, 'push', 'origin', branch);
  const unrelated = f.commit(f.root, 'shared.txt', 'upstream update');

  expect(f.finish('dev').message).toContain('unprotected local task branch');
  expect(f.finish(branch, f.work).message).toContain('unpublished or divergent');
  expect(f.finish().message).toContain('unpublished or divergent');
  expect(f.refs()).toEqual({ dev: unrelated, live: f.base, local: source, remote: source });
  git(f.root, 'push', 'origin', 'dev');
  expect(f.finish().message).toContain('Integrate Origin dev');
  expect(f.refs()).toEqual({ dev: unrelated, live: unrelated, local: source, remote: source });

  writeFileSync(join(f.work, 'untracked.txt'), 'unfinished work');
  expect(f.finish().message).toContain('has changes');
  rmSync(join(f.work, 'untracked.txt'));
  git(f.root, 'worktree', 'lock', f.work);
  expect(f.finish().message).toContain('locked');
  git(f.root, 'worktree', 'unlock', f.work);
  git(f.origin, 'update-ref', ref, unrelated, source);
  expect(f.finish().message).toContain('differs from the approved source history');
  expect(f.refs()).toEqual({ dev: unrelated, live: unrelated, local: source, remote: unrelated });
  expect(existsSync(f.work)).toBe(true);
});
