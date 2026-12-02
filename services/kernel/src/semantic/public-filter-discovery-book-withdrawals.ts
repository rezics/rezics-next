import { readFileSync } from 'node:fs';
import type { DiscoveryFilterDocument } from '@rezics/filter';

function readStatement(name: string) {
  return readFileSync(new URL(name, import.meta.url), 'utf8')
    .trimEnd()
    .replace(/;$/, '');
}

export const settledDiscoveryBookWithdrawalEvidence = readStatement(
  './public-filter-discovery-book-withdrawal-evidence.sql',
)
  .replace('/* withdrawal-home-limit */ 9', '2')
  .replace('/* withdrawal-position-limit */ 8', '1')
  .replace(
    /\/\* discovery-withdrawal-parent \*\/[\s\S]*?\/\* end-discovery-withdrawal-parent \*\//,
    'SELECT p.prefix,p.physical_generation AS generation,p.registration,p.bootstrap,p.coverage_keys /* book-withdrawal-classifier-guard */',
  );
const scope = readStatement('./public-filter-discovery-book-withdrawal-scope.sql');
const current = readStatement('./public-filter-discovery-book-withdrawal-current.sql');
const live = readStatement('./public-filter-discovery-book-withdrawal-live.sql');

function liveWithdrawal(
  receipt: string,
  registration: string,
  bootstrap: string,
  prefix: string,
  generation: string,
  coverageKeys: string,
): string {
  const operands = [receipt, registration, bootstrap, prefix, generation, coverageKeys];
  return live.replace(/\$([1-6])\b/g, (_, slot: string) => operands[Number(slot) - 1]!);
}

// Capture checks the placement clock and eight tag lanes alongside the literal
// proofs. Later roles also reserve up to eight changed identities from those lanes.
export const DISCOVERY_BOOK_WITHDRAWAL_CURRENT_KEYS = 32 + 1 + 8 + 8;
export const DISCOVERY_BOOK_WITHDRAWAL_TAG_KEYS = 4;
export const DISCOVERY_BOOK_WITHDRAWAL_CAPTURE_KEYS = 64 + 1 + 8;

export function discoveryBookWithdrawalTagCount(filter: DiscoveryFilterDocument | undefined): number {
  const tags = new Set<string>();
  function visit(node: DiscoveryFilterDocument) {
    if ('and' in node) node.and.forEach(visit);
    if ('statement' in node && node.statement.property === 'schema:keywords' && 'in' in node.statement)
      for (const value of node.statement.in) tags.add(value);
  }
  if (filter) visit(filter);
  return Math.min(64, tags.size);
}

/** Each operand is authored SQL from the owning statement, never a request value. */
export function discoveryBookWithdrawalScope(
  target: string,
  incarnation: string,
  definition: string,
  bootstrap: string,
  consumer: string,
): string {
  const columns = ['target', 'incarnation', 'definition', 'bootstrap', 'consumer'];
  const proof = scope
    .replace(/\$([1-5])\b/g, (_, slot: string) => `book_withdrawal_arguments.${columns[Number(slot) - 1]}`)
    .replace('/* discovery-book-withdrawal-live */', () =>
      liveWithdrawal(
        'p.settled_withdrawal',
        'p.registration',
        'p.bootstrap',
        'p.prefix',
        'p.physical_generation',
        'p.coverage_keys',
      ),
    )
    .replace('/* discovery-book-withdrawal-evidence */', () =>
      settledDiscoveryBookWithdrawalEvidence.replace(
        '/* book-withdrawal-classifier-guard */',
        'WHERE NOT EXISTS (SELECT FROM published)',
      ),
    );
  return `SELECT verified_scope.* FROM (
    SELECT ${target} AS target,${incarnation} AS incarnation,${definition} AS definition,
      ${bootstrap} AS bootstrap,${consumer} AS consumer
  ) book_withdrawal_arguments CROSS JOIN LATERAL (${proof}) verified_scope`;
}

/** Operands refer to a retained child's exact immutable row. */
export function currentDiscoveryBookWithdrawalCoverage(
  target: string,
  incarnation: string,
  definition: string,
  bootstrap: string,
  consumer: string,
  receipt: string,
  generation: string,
): string {
  const operands = [target, incarnation, definition, bootstrap, consumer, receipt, generation];
  return current
    .replace(/\$([1-7])\b/g, (_, slot: string) => operands[Number(slot) - 1]!)
    .replace('/* discovery-book-withdrawal-live */', () =>
      liveWithdrawal('i.receipt->0', 'r.id', 'b.bootstrap', 'v.prefix', 'v.generation', 'd.coverage_keys'),
    );
}

/** Persist the immutable Source cut and its exact Search claim together. */
export const captureDiscoveryBookWithdrawals = readStatement(
  './public-filter-discovery-book-withdrawal-capture.sql',
).replace('/* discovery-book-withdrawal-scope */', () =>
  discoveryBookWithdrawalScope('i.target', 'i.incarnation', 'i.read_definition', 'NULL::uuid', 'i.search_consumer'),
);
