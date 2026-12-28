import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { resolveBunCommand } from './gate.ts';
import { repositoryBun, runScript } from './remote-check.ts';
import { resolveTypecheckCommand } from './typecheck.ts';
import { resolveRepositoryBun } from './worker-check.ts';

const root = resolve(import.meta.dir, '..');
const bun = join(root, 'node_modules/.bin/bun');
const oxfmt = join(root, 'node_modules/.bin/oxfmt');
const oxlint = join(root, 'node_modules/.bin/oxlint');
const tsc = join(root, 'node_modules/.bin/tsc');
mkdirSync(join(root, '.temp'), { recursive: true });
const directory = mkdtempSync(join(root, '.temp/toolchain-'));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

function run(command: string[], stdin?: string, cwd = root) {
  const result = Bun.spawnSync(command, {
    cwd,
    stdin: stdin === undefined ? 'ignore' : new TextEncoder().encode(stdin),
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, NO_COLOR: '1' },
  });
  return {
    code: result.exitCode,
    output: result.stdout.toString(),
    error: result.stderr.toString(),
  };
}

function format(program: string, filename: string, source: string): string {
  const result = run(
    [program, ...(program === bun ? ['fmt', '--no-script'] : []), '--stdin-filepath', filename],
    source,
  );
  expect(result.code, result.error).toBe(0);
  return result.output;
}

test('the repository and check-host provisioner pin the tested Bun build', async () => {
  const manifest = await Bun.file(join(root, 'package.json')).json();
  expect(manifest.packageManager).toBe(`bun@${manifest.devDependencies.bun}`);
  const revision = run([bun, '--eval', 'console.log(Bun.revision)']);
  expect(revision.code).toBe(0);
  expect(revision.output.trim()).toBe('9749a871ac9f4fec0bc51eea60116890314e5e37');
  const provision = await Bun.file(join(root, 'scripts/provision-check-host.sh')).text();
  expect(provision).toContain(`bun_version=${manifest.devDependencies.bun}`);
  expect(provision).toContain('bun_revision=9749a871ac9f4fec0bc51eea60116890314e5e37');
});

test('the gate invokes the installed Bun explicitly instead of Bun.spawn selecting its caller', () => {
  const result = run(resolveBunCommand(['bun', '--revision'], root));
  expect(result.code, result.error).toBe(0);
  expect(result.output.trim()).toBe('1.5.0+9749a871a');
  expect(resolveBunCommand(['bun', '--revision'], directory)).toEqual(['bun', '--revision']);
  expect(resolveBunCommand(['other-tool', '--version'], root)).toEqual(['other-tool', '--version']);
});

test('worker and remote checks select and verify the pinned repository Bun', async () => {
  const manifest = await Bun.file(join(root, 'package.json')).json();
  const command = ['bun', '--eval', 'console.log(Bun.revision)'];
  const workerCommand = resolveRepositoryBun(command, root);
  expect(resolveTypecheckCommand(command, root)).toEqual(workerCommand);
  const worker = run(workerCommand);
  expect(worker.code, worker.error).toBe(0);
  expect(worker.output.trim()).toBe(Bun.revision);

  const remote = runScript(
    'run-id',
    '/srv/rezics-check/runs/run-id',
    '.',
    ['bun', 'test'],
    'host-a',
    repositoryBun(root),
  );
  expect(remote).toContain(`expected_bun=${manifest.packageManager.slice(4)}`);
  expect(remote).toContain('Bun.revision === process.argv[1]');
  expect(remote).toContain('https://registry.npmjs.org/@oven/bun-linux-$build/-/bun-linux-$build-$expected_bun.tgz');
  expect(remote).toContain('"$bun" install --frozen-lockfile');
  expect(remote).not.toContain('/usr/local/bin/bun');
});

for (const [extension, source] of [
  ['ts', 'export const value={a:"hello", b:[1,2,3]};\n'],
  ['tsx', 'export const value = <button disabled={false}>Hello</button>;\n'],
  ['json', '{"b":2,"a":[1,2,3]}\n'],
  ['css', '.value{color:red;padding:0 1px}\n'],
  ['md', '# Heading\n\nA **short** paragraph.\n'],
]) {
  test(`Bun preserves current formatting on representative ${extension} input`, () => {
    const filename = `toolchain-fixture.${extension}`;
    const current = format(oxfmt, filename, source!);
    expect(format(bun, filename, current)).toBe(current);
  });
}

test('the active formatter preserves the leading equals sign before a Markdown code span', () => {
  const filename = 'docs/formatter-sample.md';
  const input = 'The final age\n=`cutoff-createdAt`.\n';
  const current = run([bun, 'run', 'format', '--stdin-filepath', filename], input);
  expect(current.code, current.error).toBe(0);
  expect(current.output).toBe(input);
  expect(format(bun, filename, current.output)).toBe('The final age\n\\=`cutoff-createdAt`.\n');
});

test('checking message order is read-only and a focused repair preserves other locales', () => {
  const fixture = mkdtempSync(join(directory, 'messages-'));
  mkdirSync(join(fixture, 'scripts'));
  copyFileSync(join(root, 'package.json'), join(fixture, 'package.json'));
  copyFileSync(join(root, 'scripts/format.ts'), join(fixture, 'scripts/format.ts'));
  const source = JSON.stringify({ title_a: 'The label "title_a": {name}', titleZ: '「章」', $schema: 'schema' });
  for (const app of ['web', 'auth']) {
    const path = join(fixture, 'apps', app);
    mkdirSync(join(path, 'messages'), { recursive: true });
    mkdirSync(join(path, 'project.inlang'));
    writeFileSync(join(path, 'project.inlang/settings.json'), '{"locales":["en"]}');
    writeFileSync(join(path, 'messages/en.json'), source);
  }
  const web = join(fixture, 'apps/web/messages/en.json');
  const auth = join(fixture, 'apps/auth/messages/en.json');
  const command = (...args: string[]) => run([bun, 'run', ...args], undefined, fixture);
  const check = command('format:check');
  expect(check.code).toBe(1);
  expect(check.error).toContain('format:messages');
  expect(readFileSync(web, 'utf8')).toBe(source);

  const duplicate = '{"title":"One","titl\\u0065":"Two"}';
  writeFileSync(auth, duplicate);
  expect(command('format').error).toContain('duplicate message key title');
  expect(readFileSync(web, 'utf8')).toBe(source);
  expect(command('format:messages', web).code).toBe(0);
  const sorted = JSON.parse(readFileSync(web, 'utf8'));
  expect(Object.keys(sorted)).toEqual(['$schema', 'titleZ', 'title_a']);
  expect(sorted).toEqual(JSON.parse(source));
  expect(readFileSync(auth, 'utf8')).toBe(duplicate);
});

type LintDiagnostic = {
  filename: string;
  code: string;
  severity: string;
  labels: { span: { line: number; column: number } }[];
};
function diagnostics(output: string) {
  const parsed = JSON.parse(output) as { diagnostics: LintDiagnostic[] };
  return parsed.diagnostics
    .map(({ filename, code, severity, labels }) => ({
      file: basename(filename),
      code,
      severity,
      span: labels[0]?.span,
    }))
    .sort((a, b) => a.file.localeCompare(b.file));
}

function compareLint(fixtures: Record<string, string>, expectedExit: number) {
  const files = Object.entries(fixtures).map(([name, source]) => {
    const file = join(directory, `${name}.ts`);
    writeFileSync(file, `${source}\n`);
    return file;
  });
  const args = ['--config', join(root, '.oxlintrc.json'), '--no-ignore', '--format', 'json', ...files];
  const current = run([oxlint, ...args]);
  const candidate = run([bun, 'lint', '--no-script', ...args]);
  expect(current.code, current.error).toBe(expectedExit);
  expect(candidate.code, candidate.error).toBe(expectedExit);
  const reference = diagnostics(current.output);
  expect(diagnostics(candidate.output)).toEqual(reference);
  return reference;
}

test('Bun lint rejects each configured rule at the same location and severity as oxlint', () => {
  const witnesses = {
    'no-debugger': 'export function witness() { debugger; }',
    'no-dupe-keys': 'export const witness = { a: 1, a: 2 };',
    'no-fallthrough': 'export function witness(x: number) { switch (x) { case 1: console.log(x); case 2: return x; } }',
    'no-unreachable': 'export function witness() { return; console.log("unreachable"); }',
    eqeqeq: 'export function witness(x: unknown) { return x == 1; }',
    'no-unused-vars': 'export const witness = 1; const unused = 2;',
  };
  const errors = compareLint(witnesses, 1);
  for (const rule of Object.keys(witnesses)) {
    expect(
      errors.find(({ file }) => file === `${rule}.ts`),
      rule,
    ).toMatchObject({
      code: `eslint(${rule})`,
      severity: 'error',
    });
  }
});

test('Bun lint accepts the configured null, argument, rest sibling and underscore exceptions', () => {
  expect(
    compareLint(
      {
        options:
          'export function witness(unused: unknown, value: { taken: number; kept: number }) { ' +
          'const { taken, ...rest } = value; const _ignored = 1; return [rest, value == null]; }',
      },
      0,
    ),
  ).toEqual([]);
});

test('bun check preserves TypeScript diagnostics, strict options and imported types', () => {
  const project = join(directory, 'tsconfig.json');
  const source = join(directory, 'witness.ts');
  writeFileSync(
    project,
    JSON.stringify({ extends: join(root, 'tsconfig.base.json'), files: ['witness.ts', 'types.ts'] }),
  );
  writeFileSync(join(directory, 'types.ts'), 'export type Value = { label: string; optional?: string };\n');
  writeFileSync(
    source,
    "import type { Value } from './types.ts';\n" +
      'const invalid: Value = { label: 1 };\n' +
      'const exact: Value = { label: "ok", optional: undefined };\n' +
      'const indexed: string = ["ok"][1];\n' +
      'export { invalid, exact, indexed };\n',
  );
  const check = (program: string) =>
    run([
      program,
      ...(program === bun ? ['check', '--no-script', '--all', '--no-pretty'] : ['--noEmit', '--pretty', 'false']),
      '-p',
      project,
    ]);
  const current = check(tsc);
  const candidate = check(bun);
  const errors = (text: string) =>
    text
      .split('\n')
      .filter((line) => /: error TS\d+:/.test(line))
      .sort();
  expect(current.code, current.error).toBe(2);
  expect(candidate.code, candidate.error).not.toBe(0);
  expect(errors(candidate.output + candidate.error)).toEqual(errors(current.output + current.error));
  expect(errors(current.output)).toHaveLength(3);
  writeFileSync(source, "import type { Value } from './types.ts';\nexport const value: Value = { label: 'ok' };\n");
  expect(check(tsc).code).toBe(0);
  expect(check(bun).code).toBe(0);
});
