import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const kernel = resolve(import.meta.dir, '../../services/kernel');
const files = [...new Bun.Glob('db/**/migrations/*.sql').scanSync({ cwd: kernel })].sort();
const versions = files.map((path) => {
  const version = path
    .split('/')
    .at(-1)
    ?.match(/^(\d+)_/)?.[1];
  if (!version) throw new Error(`Invalid migration filename ${path}`);
  return version;
});
const expected = new Set(versions);
if (!expected.size || expected.size !== files.length) throw new Error('Empty or ambiguous Kernel migration inventory');

function native(program: string, args: string[]) {
  const container = process.env.KERNEL_DATABASE_CONTAINER;
  const command = container ? 'docker' : program;
  const invocation = container ? ['exec', '-e', 'PGDATABASE', '-e', 'PGUSER', container, program, ...args] : args;
  const result = spawnSync(command, invocation, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${program} failed. ${result.stderr.trim()}`);
  return result.stdout;
}

const applied = new Set(
  native('psql', ['-XAt', '-v', 'ON_ERROR_STOP=1', '-c', 'SELECT version FROM public.schema_migrations'])
    .trim()
    .split('\n'),
);
const missing = [...expected].filter((v) => !applied.has(v));
const extra = [...applied].filter((v) => !expected.has(v));
if (missing.length || extra.length)
  throw new Error(`Kernel migration mismatch. Missing [${missing.sort()}]. Extra [${extra.sort()}].`);

const schema = native('pg_dump', ['--schema-only'])
  .split('\n')
  .filter((line) => !/^\\(?:un)?restrict [A-Za-z0-9]+$/.test(line))
  .join('\n');
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const receipt = {
  protocol: 1,
  migrations: digest([...expected].sort().join('\n')),
  schema: digest(schema),
};
const args = process.argv.slice(2);
if (args.length) {
  if (args.length !== 2 || args[0] !== '--expect')
    throw new Error('Usage: kernel-fixture-receipt.ts [--expect RECEIPT]');
  const reference = await Bun.file(args[1]!).json();
  if (
    reference?.protocol !== receipt.protocol ||
    reference.migrations !== receipt.migrations ||
    reference.schema !== receipt.schema
  )
    throw new Error(`Restored Kernel schema differs from the qualified reference. Actual ${JSON.stringify(receipt)}`);
}
console.log(JSON.stringify(receipt));
