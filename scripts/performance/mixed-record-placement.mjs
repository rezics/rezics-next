import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import mix from './mixed-record-placement.json' with { type: 'json' };

// The native receipt compares these per-kind triples with the installed catalogue.
const populations = [1_000_000_000, 3_000_000_000, 10_000_000_000];
const weighted = (field) => Object.values(mix).reduce((sum, row) => sum + row[0] * row[field], 0);
const documents = mix.book[0] + mix.cited_subject[0];
const scaled = ['tablesBytes', 'indexesBytes', 'retentionBytes', 'subjectBytes', 'discoveryBytes'];
const extra = ['walBytes', 'scratchBytes', 'rebuildBytes', 'replicaBytes', 'reserveBytes'];

function integer(row, key, positive = false) {
  const value = row[key];
  if (value == null) return null;
  if (!Number.isSafeInteger(value) && !(typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value)))
    throw Error(`Expected integer or null for ${key}`);
  const number = BigInt(value);
  if (number < (positive ? 1n : 0n)) throw Error(`Out of range: ${key}`);
  return number;
}

const ceil = (value, denominator) => (value + denominator - 1n) / denominator;
const decimal = (value) => value?.toString() ?? null;

function storage(records, sample, budget) {
  const baskets = records / 100;
  const floor = BigInt(baskets * weighted(2));
  const count = integer(sample, 'records', true);
  if (count != null && count % 100n !== 0n) throw Error('Sample must contain complete 100-record baskets');
  const parts = {};
  for (const key of scaled) {
    const bytes = integer(sample, key);
    parts[key] = bytes == null || count == null ? null : ceil(bytes * BigInt(records), count);
  }
  if (parts.tablesBytes != null && parts.tablesBytes < floor)
    throw Error('Measured tables omit part of the committed basket');
  for (const key of extra) parts[key] = integer(budget, key);
  const device = integer(budget, 'deviceBytes');
  const missing = Object.keys(parts).filter((key) => parts[key] == null);
  // Physical tables already contain the fixed fields. Never add both.
  const known = Object.values({ ...parts, tablesBytes: parts.tablesBytes ?? floor }).reduce(
    (sum, bytes) => sum + (bytes ?? 0n),
    0n,
  );
  const complete = missing.length === 0;
  const overBudget = device != null && (complete || known > device) ? known > device : null;
  return {
    records,
    documentsPerProjection: baskets * documents,
    committedRows: baskets * weighted(1),
    fixedFloorBytes: decimal(floor),
    rejectsNominalTiB: floor > 2n ** 40n,
    modeledBytes: Object.fromEntries(Object.entries(parts).map(([key, value]) => [key, decimal(value)])),
    missing: device == null ? [...missing, 'deviceBytes'] : missing,
    deviceBytes: decimal(device),
    knownBytes: decimal(known),
    peakWithReserveBytes: complete ? decimal(known) : null,
    headroomBytes: device != null && complete ? decimal(device - known) : null,
    overBudget,
  };
}

// Count arrivals and useful completions in one continuously backlogged window.
export function queueDrain(row) {
  if (row.windowMs != null && row.windowUs != null) throw Error('Supply either windowMs or windowUs');
  const ms = integer(row, 'windowMs', true);
  const windowUs = ms == null ? integer(row, 'windowUs', true) : ms * 1000n;
  const arrivals = integer(row, 'arrivals');
  const completions = integer(row, 'completions');
  const backlog = integer(row, 'backlog');
  const oldest = integer(row, 'oldestMs');
  const deadline = integer(row, 'deadlineMs');
  const net = arrivals == null || completions == null ? null : completions - arrivals;
  let drain = backlog === 0n ? 0n : null;
  if (backlog != null && net != null && net > 0n && windowUs != null)
    drain = ceil(backlog * windowUs, net * 1000n);
  return {
    ...row,
    netPerWindow: decimal(net),
    positiveMargin: net == null ? null : net > 0n,
    drainMs: decimal(drain),
    oldestPastDeadline: oldest == null || deadline == null ? null : oldest > deadline,
  };
}

// Price one contended resource. Its slots may be narrower than the host pool.
export function hotspotCost(row) {
  const window = integer(row, 'windowMs', true);
  const slots = integer(row, 'slots');
  const writes = integer(row, 'writes');
  const fanout = integer(row, 'copiesPerWrite');
  const cost = integer(row, 'slotUsPerCopy');
  const copies = writes == null || fanout == null ? null : writes * fanout;
  const demand = copies == null || cost == null ? null : copies * cost;
  const supply = slots == null || window == null ? null : slots * window * 1000n;
  return {
    ...row,
    copies: decimal(copies),
    demandSlotUs: decimal(demand),
    availableSlotUs: decimal(supply),
    spareSlotUs: demand == null || supply == null ? null : decimal(supply - demand),
  };
}

export function modelPlacement({ source = null, sample = {}, budgets = {}, queues = [], hotspots = [] } = {}) {
  if (Object.keys(budgets).some((key) => !populations.some((records) => String(records) === key)))
    throw Error('Budget must name a 1B, 3B or 10B population');
  return {
    source,
    sample,
    placements: populations.map((records) => storage(records, sample, budgets[records] ?? {})),
    queues: queues.map(queueDrain),
    hotspots: hotspots.map(hotspotCost),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length > 3) throw Error('Usage: node mixed-record-placement.mjs [scenario.json]');
  const file = process.argv[2];
  console.log(JSON.stringify(modelPlacement(file ? JSON.parse(readFileSync(file, 'utf8')) : {}), null, 2));
}
