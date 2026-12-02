import { readFileSync } from 'node:fs';
import type { DiscoveryFilterDocument } from '@rezics/filter';

function readStatement(name: string) {
  return readFileSync(new URL(name, import.meta.url), 'utf8')
    .trimEnd()
    .replace(/;$/, '');
}

const evidence = readStatement('./public-filter-discovery-book-withdrawal-evidence.sql')
  .replace(
    /\/\* discovery-withdrawal-parent \*\/[\s\S]*?\/\* end-discovery-withdrawal-parent \*\//,
    'SELECT p.prefix,p.physical_generation AS generation,p.registration,p.bootstrap,p.coverage_keys',
  )
  .replace('/* withdrawal-home-limit */ 9', '2')
  .replace('/* withdrawal-position-limit */ 8', '1');
const scope = readStatement('./public-filter-discovery-book-withdrawal-scope.sql');
const current = readStatement('./public-filter-discovery-book-withdrawal-current.sql');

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
    .replace('/* discovery-book-withdrawal-evidence */', () => evidence);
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
  return current.replace(/\$([1-7])\b/g, (_, slot: string) => operands[Number(slot) - 1]!);
}

/** Persist the immutable Source cut and its exact Search claim together. */
export const captureDiscoveryBookWithdrawals = readStatement(
  './public-filter-discovery-book-withdrawal-capture.sql',
).replace('/* discovery-book-withdrawal-scope */', () =>
  discoveryBookWithdrawalScope('i.target', 'i.incarnation', 'i.read_definition', 'NULL::uuid', 'i.search_consumer'),
);
