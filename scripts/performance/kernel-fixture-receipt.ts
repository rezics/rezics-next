import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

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

function native(program: string, args: string[], input?: string) {
  const container = process.env.KERNEL_DATABASE_CONTAINER;
  const command = container ? 'docker' : program;
  const invocation = container
    ? ['exec', ...(input === undefined ? [] : ['-i']), '-e', 'PGDATABASE', '-e', 'PGUSER', container, program, ...args]
    : args;
  const result = spawnSync(command, invocation, { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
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
const { values } = parseArgs({
  args: process.argv.slice(2),
  options: { expect: { type: 'string' }, 'subject-target': { type: 'string' } },
});
if (values.expect !== undefined) {
  const reference = await Bun.file(values.expect).json();
  if (
    reference?.protocol !== receipt.protocol ||
    reference.migrations !== receipt.migrations ||
    reference.schema !== receipt.schema
  )
    throw new Error(`Restored Kernel schema differs from the qualified reference. Actual ${JSON.stringify(receipt)}`);
}
const target = values['subject-target'];
if (target === undefined) {
  console.log(JSON.stringify(receipt));
} else {
  const verified = native(
    'psql',
    ['-XAtq', '-v', 'ON_ERROR_STOP=1', '-v', `target=${target}`, '-f', '-'],
    `WITH publication AS MATERIALIZED (
       SELECT job,physical_target,native_incarnation,binding,fence
       FROM search.generation_publication
       WHERE partition_no=0 AND family='subjects' AND phase='active' AND physical_target=:'target'
     )
     SELECT (SELECT count(*)=1 FROM publication) AND count(*)=1
     FROM publication j
     JOIN semantic.public_filter_read_definition d ON d.partition_no=0
       AND d.read_definition=(j.binding->>'readDefinition')::uuid
       AND d.release_digest=(SELECT digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1)
     CROSS JOIN LATERAL semantic.public_filter_published_coverage(
       j.physical_target,j.native_incarnation,d.read_definition,j.job,ARRAY[]::text[]
     ) p
     WHERE j.fence IS NULL AND p.definition=d.read_definition AND p.job=j.job
       AND NOT EXISTS (SELECT 1 FROM search.identity_writer_gate g
         WHERE g.partition_no=0 AND g.physical_target=j.physical_target AND g.publication_fence IS NOT NULL);`,
  ).trim();
  if (verified !== 't') throw new Error(`No unique current Subject publication covers restored target ${target}`);
  console.log(JSON.stringify({ ...receipt, subjectTarget: target }));
}
