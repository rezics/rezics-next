import { afterEach, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  beginTypingInputReceipt,
  readTypingInputReceipt,
  typingInputCommand,
  captureTypingInputs,
  type TypingInputReceipt,
} from './typing-inputs.ts';

function typingInputsMatch(root: string, receipt: TypingInputReceipt) {
  return (
    receipt.sourceStable &&
    JSON.stringify(captureTypingInputs(root, receipt.compilerCommand)) === JSON.stringify(receipt.completed)
  );
}

const roots: string[] = [];
const physical = 'a1a1a1a1-1111-4111-8111-111111111111';
const command = ['bun', 'scripts/typecheck.ts'];
const environment = {
  REZICS_TYPING_INPUTS_PHYSICAL: physical,
  REZICS_TYPING_INPUTS_COMMAND: Buffer.from(JSON.stringify(command)).toString('base64'),
};
function write(root: string, file: string, value: string) {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), value);
}
function fixture() {
  const parent = join(import.meta.dir, '../.temp');
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(join(parent, 'typing-inputs-'));
  roots.push(root);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  git('init', '-q');
  git('config', 'user.email', 'typing@example.invalid');
  git('config', 'user.name', 'Typing');
  write(root, '.gitignore', '.temp/\n**/generated/\napps/web/src/paraglide/\n');
  write(root, 'apps/web/tsconfig.json', '{"include":["src/**/*.ts"]}');
  write(root, 'apps/web/src/placeholder.ts', 'export const ready = true;');
  write(root, 'package.json', '{"name":"fixture"}');
  write(root, 'bun.lock', 'dependency identity');
  write(root, 'tsconfig.base.json', '{"compilerOptions":{"strict":true}}');
  write(
    root,
    'packages/fixture/package.json',
    JSON.stringify({ scripts: { typecheck: 'bun check --no-script -p tsconfig.json' } }),
  );
  write(
    root,
    'packages/fixture/tsconfig.json',
    JSON.stringify({
      extends: '../../tsconfig.base.json',
      include: ['src/**/*.ts', 'generated/**/*.d.ts'],
    }),
  );
  write(root, 'packages/fixture/src/source.ts', 'export const source = 1;');
  write(root, 'packages/fixture/src/query.sql', 'SELECT 1;');
  write(root, 'packages/fixture/generated/binding.d.ts', 'export type Entry = string;');
  write(root, 'packages/fixture/custom.input', 'custom generator input');
  write(root, 'docs/ledger.md', '# Evidence\n');
  git('add', '-A');
  git('commit', '-qm', 'fixture');
  return root;
}
function passed(root: string) {
  const complete = beginTypingInputReceipt(root, environment, command)!;
  complete(0);
  return readTypingInputReceipt(root, physical, command)!;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

test('ledger-only edits keep configured typing evidence; imported Markdown stays a compiler input', () => {
  const root = fixture();
  const complete = beginTypingInputReceipt(root, environment, command)!;
  write(root, 'apps/web/src/paraglide/runtime.d.ts', 'export type Locale = string;');
  complete(0);
  const receipt = readTypingInputReceipt(root, physical, command)!;
  expect(receipt.sourceStable).toBe(true);
  expect(receipt.completed.profile).toBe('configured-typescript');
  expect(receipt.completed.excludedDocuments).toContain('docs/ledger.md');
  write(root, 'docs/ledger.md', '# Evidence\nAn observed pass.\n');
  expect(typingInputsMatch(root, receipt)).toBe(true);
  write(root, 'packages/fixture/src/source.ts', "import note from '../../../docs/ledger.md'; export default note;");
  const imported = passed(root);
  expect(imported.completed.excludedDocuments).not.toContain('docs/ledger.md');
  write(root, 'docs/ledger.md', '# Changed imported asset\n');
  expect(typingInputsMatch(root, imported)).toBe(false);
});

test('source, compiler configuration, generated declarations, SQL, dependencies and custom inputs invalidate evidence', () => {
  const root = fixture();
  const receipt = passed(root);
  expect(typingInputsMatch(root, receipt)).toBe(true);
  for (const file of [
    'packages/fixture/src/source.ts',
    'tsconfig.base.json',
    'packages/fixture/tsconfig.json',
    'packages/fixture/generated/binding.d.ts',
    'packages/fixture/src/query.sql',
    'bun.lock',
    'packages/fixture/package.json',
    'packages/fixture/custom.input',
  ]) {
    const original = readFileSync(join(root, file), 'utf8');
    const changed = file.endsWith('.json') ? original.replace(/}$/, ', "changed":true}') : `${original}\n/* change */`;
    write(root, file, changed);
    expect(typingInputsMatch(root, receipt), file).toBe(false);
    write(root, file, original);
  }
  write(root, 'packages/fixture/src/new-source.ts', 'export const added = 1;');
  expect(typingInputsMatch(root, receipt)).toBe(false);
});

test('unknown compiler commands retain documents and source edits during execution cannot stamp a false pass', () => {
  const root = fixture();
  write(root, 'packages/fixture/package.json', '{"scripts":{"typecheck":"bun custom-compiler.ts"}}');
  const custom = passed(root);
  expect(custom.completed.profile).toBe('conservative');
  write(root, 'docs/ledger.md', '# A custom compiler might read this\n');
  expect(typingInputsMatch(root, custom)).toBe(false);
  const complete = beginTypingInputReceipt(root, environment, command)!;
  write(root, 'packages/fixture/src/source.ts', 'export const changedWhileRunning = 1;');
  complete(0);
  const changed = readTypingInputReceipt(root, physical, command)!;
  expect(changed.sourceStable).toBe(false);
  expect(typingInputsMatch(root, changed)).toBe(false);
  expect(() => readTypingInputReceipt(root, physical, [...command, '--different'])).toThrow('binding');
});

test('shared capture preserves the owning compiler verdict when a later check fails', () => {
  const root = fixture();
  write(root, 'scripts/typing-inputs.ts', readFileSync(join(import.meta.dir, 'typing-inputs.ts'), 'utf8'));
  write(
    root,
    'scripts/typecheck.ts',
    `import { beginTypingInputReceipt } from './typing-inputs.ts';
    beginTypingInputReceipt(process.cwd(), process.env, ['bun', 'scripts/typecheck.ts'])?.(0);`,
  );
  const composite = ['sh', '-c', `${process.execPath} scripts/typecheck.ts; exit 1`];
  const run = Bun.spawnSync([process.execPath, ...typingInputCommand(composite).slice(1)], {
    cwd: root,
    env: {
      ...process.env,
      ...environment,
      REZICS_TYPING_INPUTS_COMMAND: Buffer.from(JSON.stringify(composite)).toString('base64'),
    },
  });
  expect(run.exitCode).toBe(1);
  const receipt = readTypingInputReceipt(root, physical, composite)!;
  expect(receipt.exitCode).toBe(0);
  expect(receipt.compilerCommand).toEqual(['bun', 'scripts/typecheck.ts']);
});

function standardFixture() {
  const root = fixture();
  for (const workspace of ['services/kernel', 'services/auth', 'apps/web']) {
    write(
      root,
      `${workspace}/package.json`,
      JSON.stringify({
        name:
          workspace === 'services/kernel'
            ? '@rezics/kernel'
            : workspace === 'apps/web'
              ? '@rezics/web'
              : '@rezics/auth',
        scripts: { typecheck: 'bun scripts/typecheck.ts' },
        dependencies: { fixture: '1' },
      }),
    );
    write(root, `${workspace}/node_modules/fixture/package.json`, '{"version":"1"}');
    write(
      root,
      `${workspace}/tsconfig.json`,
      `{
      // The installed compiler expands this real mapper-bearing owner config without executing the mapper.
      "extends":"../../tsconfig.base.json", "contentMappers":[{"package":"reylo","extensions":[".sql"]}],
      "compilerOptions":{"resolveJsonModule":true}, "include":["src","scripts"]
    }`,
    );
    write(root, `${workspace}/src/index.ts`, 'export const ready = true;');
    write(root, `${workspace}/src/query.sql`, 'SELECT 1;');
    write(root, `${workspace}/scripts/typecheck.ts`, 'export const compiler = true;');
  }
  write(root, 'tools/unrelated.ts', 'const glob = "**/*.md";');
  for (const file of [
    '.temp/continuation/owner.md',
    '.temp/search-walk/persona.log',
    '.temp/search-walk/census.json',
  ]) {
    write(root, file, file.endsWith('.json') ? '{"phase":"remote"}' : 'remote operational artifact');
    execFileSync('git', ['add', '-f', file], { cwd: root });
  }
  return root;
}

test('standard owner graph retains imported operational fixtures and static generator assets', () => {
  const root = standardFixture();
  const command = ['bun', 'run', '--cwd', 'services/kernel', 'typecheck'];
  write(
    root,
    'services/kernel/tsconfig.json',
    JSON.stringify({
      extends: '../../tsconfig.base.json',
      compilerOptions: { resolveJsonModule: true, paths: { '@fixture/*': ['../../.temp/search-walk/*'] } },
      include: ['src', 'scripts'],
    }),
  );
  write(root, '.temp/search-walk/alias.json', '{"compiled":true}');
  execFileSync('git', ['add', '-f', '.temp/search-walk/alias.json'], { cwd: root });
  write(root, 'services/kernel/src/alias.ts', 'import state from "@fixture/alias.json"; export default state;');
  write(
    root,
    'services/kernel/src/index.ts',
    'import state from "../.temp/search-walk/census.json"; export default state;',
  );
  write(
    root,
    'services/kernel/scripts/typecheck.ts',
    'import {readFileSync} from "node:fs"; readFileSync(".temp/search-walk/persona.log");',
  );
  const complete = beginTypingInputReceipt(
    root,
    { ...environment, REZICS_TYPING_INPUTS_COMMAND: Buffer.from(JSON.stringify(command)).toString('base64') },
    command,
  )!;
  complete(0);
  const receipt = readTypingInputReceipt(root, physical, command)!;
  expect(receipt.completed.source.map((entry) => entry.path)).toEqual(
    expect.arrayContaining(['.temp/search-walk/census.json', '.temp/search-walk/persona.log']),
  );
  for (const file of [
    '.temp/search-walk/census.json',
    '.temp/search-walk/persona.log',
    '.temp/search-walk/alias.json',
  ]) {
    const before = readFileSync(join(root, file), 'utf8');
    write(root, file, before + ' ');
    expect(typingInputsMatch(root, receipt)).toBe(false);
    write(root, file, before);
  }
});

test('custom shells, undeclared generators and custom mappers retain conservative operational inputs', () => {
  const root = standardFixture();
  const standard = ['bun', 'run', '--cwd', 'services/kernel', 'typecheck'];
  for (const command of [
    ['sh', '-c', 'bun run --cwd services/kernel typecheck; bun run --cwd apps/web typecheck'],
    ['sh', '-c', 'bun custom-generator.ts && bun run --cwd services/kernel typecheck'],
    ['sh', '-c', 'bun scripts/typecheck.ts ; bun custom-generator.ts'],
    [...standard, '--emit-client'],
  ]) {
    const inputs = captureTypingInputs(root, command);
    expect(inputs.profile).toBe('conservative');
    expect(inputs.source.some((entry) => entry.path === '.temp/search-walk/persona.log')).toBe(true);
  }
  write(root, 'services/kernel/package.json', '{"scripts":{"typecheck":"bun custom-generator.ts"}}');
  expect(captureTypingInputs(root, standard).profile).toBe('conservative');
  write(
    root,
    'services/kernel/package.json',
    '{"scripts":{"typecheck":"bun scripts/typecheck.ts","generate":"bun undeclared-generator.ts"}}',
  );
  expect(captureTypingInputs(root, standard).profile).toBe('conservative');
  write(root, 'services/kernel/package.json', '{"scripts":{"typecheck":"bun scripts/typecheck.ts"}}');
  write(root, 'tsconfig.base.json', '{"contentMappers":[{"package":"custom","extensions":[".md"]}]}');
  const unknownMapper = captureTypingInputs(root, standard);
  expect(unknownMapper.profile).toBe('conservative');
  expect(unknownMapper.source.some((entry) => entry.path === '.temp/search-walk/persona.log')).toBe(true);
});
