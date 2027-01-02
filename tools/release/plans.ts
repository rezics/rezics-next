import { createHash } from 'node:crypto';
import { closeSync, fsyncSync, openSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { migrationStores, type Candidate, type Target } from './catalogue.ts';
import { read, type Profile } from './runtime.ts';

// One locked writer. A completed rename must survive a restart before any external mutation begins.
export function save(file: string, value: unknown) {
  const temporary = file + '.tmp';
  writeFileSync(temporary, JSON.stringify(value, null, 2), { flush: true });
  renameSync(temporary, file);
  const directory = openSync(dirname(file), 'r');
  try {
    fsyncSync(directory);
  } finally {
    closeSync(directory);
  }
}

function fingerprint(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

// Staging and production have separate operating profiles. Only the build identity crosses environments.
export function buildId({ component, run, attempt, revision, digest }: Candidate) {
  return fingerprint({ component, run, attempt, revision, digest });
}

export function selection({ environment, domain, context, configRevision }: Profile, candidate: Candidate) {
  const stores = migrationStores(candidate.component);
  return { environment, domain, context, configRevision, stores, candidate };
}

export type Selection = ReturnType<typeof selection>;

export function recordPlan(p: Profile, candidate: Candidate) {
  const plan = selection(p, candidate);
  const id = fingerprint(plan);
  save(join(p.root, 'plan-' + id + '.json'), plan);
  console.log('Release plan', id);
  return id;
}

export function requirePlan(p: Profile, name: Target, id: string) {
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error('Expected a release plan ID');
  const plan: Selection = read(join(p.root, 'plan-' + id + '.json'));
  if (plan.candidate.component !== name || fingerprint(plan) !== id || fingerprint(selection(p, plan.candidate)) !== id)
    throw Error('Release plan or profile changed. Review the selected candidate and configuration.');
  return plan;
}

export function verifySelection(p: Profile, candidate: Candidate, id: string) {
  if (fingerprint(selection(p, candidate)) !== id)
    throw Error('Build changed since planning. Rehearse the selected attempt and create a new plan.');
}
