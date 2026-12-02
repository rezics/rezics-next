import { readFileSync } from 'node:fs';

function readStatement(name: string) {
  return readFileSync(new URL(name, import.meta.url), 'utf8')
    .trimEnd()
    .replace(/;$/, '');
}

const evidence = readStatement('./public-filter-discovery-book-withdrawal-evidence.sql').replace(
  /\/\* discovery-withdrawal-parent \*\/[\s\S]*?\/\* end-discovery-withdrawal-parent \*\//,
  'SELECT p.prefix,p.physical_generation AS generation,p.registration,p.bootstrap,p.coverage_keys',
);
const scope = readStatement('./public-filter-discovery-book-withdrawal-scope.sql');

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

/** Persist the immutable Source cut and its exact Search claim together. */
export const captureDiscoveryBookWithdrawals = readStatement(
  './public-filter-discovery-book-withdrawal-capture.sql',
).replace('/* discovery-book-withdrawal-scope */', () =>
  discoveryBookWithdrawalScope('i.target', 'i.incarnation', 'i.read_definition', 'NULL::uuid', 'i.search_consumer'),
);
