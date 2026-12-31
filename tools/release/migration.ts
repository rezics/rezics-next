import { appendFileSync, closeSync, fstatSync, fsyncSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { migrationStores, type Installed, type Store, type Target } from './catalogue.ts';
import { requirePlan, type Selection } from './plans.ts';
import { containers, type Profile } from './runtime.ts';

type Ledger = ReturnType<ReturnType<typeof containers>['ledger']>;
type Intent = {
  id: string;
  plan: Selection;
  started: string;
  before: Partial<Record<Store, Ledger>>;
  confirmed: Partial<Record<Store, Ledger>>;
  receipt?: { at: string; offset: number };
};
export type Migrations = Partial<Record<Target, Intent>>;

export function checkConflicts(
  migrations: Migrations,
  pending: Installed,
  name: Target,
  migrationId?: string,
) {
  const stores = migrationStores(name);
  for (const intent of Object.values(migrations)) {
    if (intent.id !== migrationId && intent.plan.stores.some((store) => stores.includes(store)))
      throw Error('Resolve pending migration ' + intent.id + ' first');
  }
  if (migrationId) {
    for (const peer of Object.values(pending))
      if (migrationStores(peer.component).some((store) => stores.includes(store)))
        throw Error('Resolve the interrupted deployment of ' + peer.component + ' before migrating');
  }
}

export function migrationStatus(p: Profile, intent: Intent, dir: string) {
  const { id, plan, confirmed } = intent;
  const name = plan.candidate.component;
  console.error('Pending migration', id, name, plan.candidate.digest, 'config', plan.configRevision);
  for (const store of plan.stores) {
    let observed: Ledger | undefined;
    try {
      const verified = requirePlan(p, name, id);
      observed = containers(p, verified.candidate, dir).ledger(store);
    } catch {
      // A changed profile or unavailable image cannot speak for the original database.
    }
    const checkpoint = confirmed[store] ?? (intent.before[store] ? 'started' : 'not started');
    console.log(store, 'checkpoint', checkpoint, 'live ledger', observed ?? 'unknown');
  }
}

// Reconcile an acknowledged job without relaunching either installer, even after a lost CLI reply.
export function checkCompleted(runtime: ReturnType<typeof containers>, stores: readonly Store[]) {
  let complete = true;
  for (const store of stores) {
    let observed: Ledger | undefined;
    try {
      observed = runtime.ledger(store);
    } catch {
      // Continue to report the other stores even when one is offline.
    }
    console.log(store, 'live ledger', observed ?? 'unknown');
    if (!observed || observed.applied !== observed.expected) complete = false;
  }
  if (!complete) throw Error('Cannot confirm completed migration. Inspect the affected stores.');
}

export function migrate(
  p: Profile,
  id: string,
  plan: Selection,
  migrations: Migrations,
  dir: string,
  persist: () => void,
) {
  const name = plan.candidate.component;
  const runtime = containers(p, plan.candidate, dir);
  runtime.pull();
  const intent: Intent = (migrations[name] ??= {
    id,
    plan,
    started: new Date().toISOString(),
    before: {},
    confirmed: {},
  });
  persist();
  for (const store of plan.stores) {
    let ledger = runtime.ledger(store);
    if (intent.confirmed[store] && ledger.applied !== ledger.expected)
      throw Error('Confirmed migration ledger regressed for ' + store + '. Inspect the store before continuing.');
    // If this job filled a missing version, its SDK installer already ran before dbmate.
    // An already-current dbmate ledger alone cannot acknowledge a new SDK installation.
    const before = intent.before[store];
    if (before && (ledger.expected !== before.expected || ledger.applied < before.applied))
      throw Error('Migration ledger changed unexpectedly for ' + store + '. Inspect the store before continuing.');
    const advanced = before && before.applied < before.expected && ledger.applied === ledger.expected;
    if (!intent.confirmed[store] && !advanced) {
      intent.before[store] = ledger;
      persist();
      runtime.migrate(store);
      ledger = runtime.ledger(store);
    }
    if (ledger.applied !== ledger.expected) throw Error('Incomplete migration ledger for ' + store);
    intent.confirmed[store] = ledger;
    persist();
  }
  recordCompletion(p, intent, persist);
}

// A crash can leave the receipt durable while installed.json still says pending. Remember its
// byte position before appending so unrelated releases can proceed without a history scan.
function recordCompletion(p: Profile, intent: Intent, persist: () => void) {
  const file = openSync(join(p.root, 'history.jsonl'), 'a+');
  const line = (at: string) =>
    Buffer.from(JSON.stringify({ at, action: 'migrate', result: 'migrated', ...intent }) + '\n');
  try {
    const { size } = fstatSync(file);
    if (intent.receipt) {
      const { offset, at } = intent.receipt;
      if (size < offset) throw Error('Migration history was truncated');
      const expected = line(at);
      const found = Buffer.alloc(expected.length);
      if (readSync(file, found, 0, found.length, offset) === found.length && found.equals(expected)) {
        fsyncSync(file);
        return;
      }
    }
    const last = Buffer.alloc(1);
    if (size && (readSync(file, last, 0, 1, size - 1) !== 1 || last[0] !== 10))
      throw Error('Inspect the incomplete history entry before resuming');
    intent.receipt = { offset: size, at: new Date().toISOString() };
    persist();
    appendFileSync(file, line(intent.receipt.at));
    fsyncSync(file);
  } finally {
    closeSync(file);
  }
}
