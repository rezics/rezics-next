import { readFileSync, statSync } from 'node:fs';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { PARTITIONS, ROUTES } from '../src/route/contract.ts';

// Files come from placement/observe.sql. This process never opens a database connection.
const closed = { additionalProperties: false };
const uuid = t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
const counter = t.String({ pattern: '^(0|[1-9][0-9]{0,18})$' });
const epoch = t.Integer({ minimum: 1, maximum: 2147483647 });
const consumer = t.String({ pattern: '^[a-z][a-z0-9_]{0,62}$' });
const snapshot = t.Object(
  {
    home: t.Integer({ minimum: 0, maximum: PARTITIONS - 1 }),
    observedAtUs: counter,
    node: t.String({ pattern: '^[0-9a-f]{64}$' }),
    epoch,
    position: counter,
    state: t.Union([t.Literal('active'), t.Literal('fenced'), t.Literal('moved')]),
    coLocated: t.Boolean(),
    coverage: uuid,
    installation: uuid,
    restore: uuid,
    relay: t.String({ pattern: '^(0|[1-9][0-9]{0,19})$' }),
    historyPaired: t.Boolean(),
    copyDomain: t.Union([uuid, t.Null()]),
    copyMatches: t.Boolean(),
    copyInventory: t.Boolean(),
    erasureSource: t.Boolean(),
    pendingDelivery: t.Boolean(),
    pendingLifecycle: t.Boolean(),
    databasePrepared: t.Union([t.Integer({ minimum: 0, maximum: 256 }), t.Null()]),
    truncated: t.Boolean(),
    consumers: t.Array(
      t.Object(
        { name: consumer, epoch: t.Union([epoch, t.Null()]), position: counter, missingNext: t.Boolean() },
        closed,
      ),
      { maxItems: 64 },
    ),
  },
  closed,
);
type Snapshot = Static<typeof snapshot>;

function parse(input: unknown): Snapshot {
  if (!Value.Check(snapshot, input)) throw new TypeError('Missing or invalid Main home observation');
  const { consumers, position, state, coLocated } = input;
  if (
    new Set(consumers.map((c) => c.name)).size !== consumers.length ||
    [position, ...consumers.map((c) => c.position)].some((n) => BigInt(n) > 9223372036854775807n) ||
    consumers.some((c) => (c.epoch === null) !== (c.position === '0')) ||
    (state !== 'active' && coLocated)
  )
    throw new TypeError('Inconsistent Main home observation');
  return input;
}

/** Compare one observed source to itself. A new installation or epoch starts an independent history. */
export function partitionImpact(current: unknown, expected: readonly string[], earlier?: unknown) {
  const row = parse(current);
  const prior = earlier === undefined ? undefined : parse(earlier);
  if (prior && prior.home !== row.home) throw new RangeError('Choose the same logical home');
  if (expected.length > 64 || expected.some((name) => !Value.Check(consumer, name)))
    throw new TypeError('Expected at most 64 named relay consumers');
  const issues = new Set<string>();
  const head = BigInt(row.position);
  if (row.state === 'active') issues.add('writer-active');
  if (row.state === 'moved') issues.add('source-moved');
  if (!row.historyPaired) issues.add('history-unconfirmed');
  if (!row.copyDomain || !row.copyMatches) issues.add('copy-lineage-unconfirmed');
  if (!row.copyInventory) issues.add('copy-inventory-incomplete');
  if (!row.erasureSource) issues.add('erasure-source-unconfirmed');
  if (row.pendingDelivery) issues.add('pending-delivery');
  if (row.pendingLifecycle) issues.add('pending-lifecycle');
  if (row.databasePrepared === null) issues.add('prepared-unknown');
  else if (row.databasePrepared > 0) issues.add('database-prepared');
  if (!expected.length) issues.add('consumer-inventory-unspecified');
  if (row.truncated) issues.add('consumer-inventory-truncated');

  const previous = new Map(prior?.consumers.map((c) => [c.name, c]));
  const observed = new Map(row.consumers.map((c) => [c.name, c]));
  const names = new Set([...expected, ...observed.keys(), ...previous.keys()]);
  let appended: string | null = null;
  let elapsedUs: string | null = null;
  if (prior) {
    const changed = (['installation', 'restore', 'node', 'epoch', 'copyDomain', 'coverage', 'relay'] as const).filter(
      (key) => prior[key] !== row[key],
    );
    for (const key of changed) issues.add('changed-' + key);
    if (BigInt(row.observedAtUs) <= BigInt(prior.observedAtUs)) issues.add('observation-order-unknown');
    else if (!changed.length && row.copyDomain && prior.copyMatches && row.copyMatches) {
      if (head < BigInt(prior.position)) issues.add('source-rewound');
      else {
        appended = String(head - BigInt(prior.position));
        elapsedUs = String(BigInt(row.observedAtUs) - BigInt(prior.observedAtUs));
      }
    }
  }

  const consumers = [...names].sort().map((name) => {
    const c = observed.get(name);
    const old = previous.get(name);
    if (!c) {
      issues.add('consumer-unobserved');
      return { name, remaining: null, advanced: null };
    }
    const at = BigInt(c.position);
    const inconsistent = at > head || (c.epoch !== null && c.epoch > row.epoch);
    if (inconsistent) issues.add('consumer-ahead');
    if (c.missingNext) issues.add('envelope-missing');
    if (at < head) issues.add('consumer-behind');
    let advanced: string | null = null;
    if (old && prior && appended !== null && !inconsistent) {
      if (BigInt(old.position) > BigInt(prior.position) || (old.epoch ?? 0) > prior.epoch)
        issues.add('prior-consumer-ahead');
      else if (at < BigInt(old.position) || (c.epoch ?? 0) < (old.epoch ?? 0)) issues.add('consumer-rewound');
      else advanced = String(at - BigInt(old.position));
    }
    return { name, remaining: inconsistent ? null : String(head - at), advanced };
  });
  const width = ROUTES / PARTITIONS;
  return {
    scope: 'observations-only',
    home: row.home,
    firstRoute: row.home * width,
    lastRoute: (row.home + 1) * width - 1,
    state: row.state,
    position: row.position,
    elapsedUs,
    appended,
    fullCoverage: row.coLocated ? 'lost-on-fence' : 'unavailable',
    consumers,
    issues: [...issues],
    handoffAuthorized: false,
  };
}

function load(path: string) {
  const info = statSync(path);
  if (!info.isFile() || !info.size || info.size > 65536) throw new TypeError('Expected one observation up to 64 KiB');
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

if (import.meta.main) {
  const [current, roster, earlier, extra] = process.argv.slice(2);
  if (!current || !roster || extra !== undefined)
    throw new TypeError('Usage: partition-impact.ts <current.json> <consumer,...|-> [earlier.json]');
  const report = partitionImpact(
    load(current),
    roster === '-' ? [] : roster.split(','),
    earlier ? load(earlier) : undefined,
  );
  console.log(JSON.stringify(report, null, 2));
}
