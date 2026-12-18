import { nativeQueryValues } from '../database/native-source-query.ts';
import attach from './public-filter-discovery-book-attach.sql';
import attachRanked from './public-filter-discovery-book-attach-ranked.sql';
import { bindSqlOperands } from '../database/pg-parameters.ts';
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
const scope = readStatement('./public-filter-discovery-book-withdrawal-scope.sql-fragment');

// Capture checks the placement clock and eight tag lanes alongside the literal
// proofs. Later roles also reserve up to eight changed identities from those lanes.
export const DISCOVERY_BOOK_WITHDRAWAL_CURRENT_FIXED_KEYS = 32 + 1 + 8;
export const DISCOVERY_BOOK_TAG_CHANGE_LIMIT = 8;
export const DISCOVERY_BOOK_WITHDRAWAL_CURRENT_KEYS =
  DISCOVERY_BOOK_WITHDRAWAL_CURRENT_FIXED_KEYS + DISCOVERY_BOOK_TAG_CHANGE_LIMIT;

export function discoveryBookWithdrawalCurrentKeys(tagChangeKeys: unknown): number {
  return typeof tagChangeKeys === 'number' &&
    Number.isInteger(tagChangeKeys) &&
    tagChangeKeys >= 0 &&
    tagChangeKeys <= DISCOVERY_BOOK_TAG_CHANGE_LIMIT
    ? DISCOVERY_BOOK_WITHDRAWAL_CURRENT_FIXED_KEYS + tagChangeKeys
    : DISCOVERY_BOOK_WITHDRAWAL_CURRENT_KEYS;
}
const CAPTURE_KEYS = 64 + 1 + 8;
const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function discoveryBookWithdrawalCaptureCost(
  filter: DiscoveryFilterDocument | undefined,
  ready: boolean,
): number {
  const tags = new Set<string>();
  function visit(node: DiscoveryFilterDocument) {
    if ('and' in node) node.and.forEach(visit);
    if ('statement' in node && node.statement.property === 'schema:keywords' && 'in' in node.statement)
      for (const value of node.statement.in) tags.add(value);
  }
  if (filter) visit(filter);
  if (!ready) return CAPTURE_KEYS + 4 * Math.min(64, tags.size);
  // At ready placement each canonical literal uses one current Semantic point.
  return CAPTURE_KEYS + Math.min(64, [...tags].filter((tag) => CANONICAL_UUID.test(tag)).length);
}

/** Each operand is authored SQL from the owning statement, never a request value. */
export function discoveryBookWithdrawalScope(
  target: string,
  incarnation: string,
  definition: string,
  bootstrap: string,
  consumer: string,
  ready = false,
): string {
  const columns = ['target', 'incarnation', 'definition', 'bootstrap', 'consumer'];
  const proof = bindSqlOperands(
    scope,
    columns.map((column) => 'book_withdrawal_arguments.' + column),
  )
    .replace('/* book-withdrawal-ready-placement */', ready ? 'AND ready' : '')
    .replace(/\/\* book-withdrawal-tag-proof \*\/[\s\S]*?\/\* end-book-withdrawal-tag-proof \*\//, (direct) =>
      ready
        ? `JOIN LATERAL (
               SELECT subject_id FROM semantic.discovery_book_direct_tag WHERE subject_id=tags.id OFFSET 0
             ) s ON true`
        : direct,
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

/** Operands refer to a retained child's exact immutable row. An active owner
 * epoch may come from the outer role's same-snapshot partition-zero check. */
export function currentDiscoveryBookWithdrawalCoverage(
  target: string,
  incarnation: string,
  definition: string,
  bootstrap: string,
  consumer: string,
  receipt: string,
  generation: string,
  activeOwnerEpoch?: string,
): string {
  const epoch = activeOwnerEpoch ?? "(SELECT epoch FROM core.partition WHERE partition_no=0 AND write_state='active')";
  return `SELECT * FROM semantic.discovery_book_current_withdrawal_coverage(
    ${target},${incarnation},${definition},${bootstrap},${consumer},${receipt},${generation},${epoch}
  )`;
}

/** Verify the exact active child and the scalar custody owner's uniqueness at attachment. */
function discoveryBookCaptureRegistration(
  registration: string,
  target: string,
  incarnation: string,
  consumer: string,
  definition: string,
): string {
  return `SELECT 1 WHERE semantic.discovery_book_capture_registration_bound(
    ${registration},${target},${incarnation},${consumer},${definition})`;
}

// Omit both optional arguments together so the unranked call keeps its PostgreSQL defaults.
export function discoveryBookAttachment(
  input: (typeof attach)['~reylo']['input'],
  workParts?: readonly [string, string],
) {
  const query = workParts ? attachRanked : attach;
  const values = workParts
    ? nativeQueryValues(attachRanked, { ...input, work_parts: [...workParts], at: Date.now() })
    : nativeQueryValues(attach, input);
  return { text: query.sql.trimEnd().replace(/;$/, ''), values };
}

/** Persist the immutable Source cut and its exact Search claim together. */
const capture = readStatement('./public-filter-discovery-book-withdrawal-capture.sql-fragment');
function withdrawalCapture(ready: boolean) {
  const guest = discoveryBookCaptureRegistration(
    'i.registration',
    'i.target',
    'i.incarnation',
    'i.search_consumer',
    '$10::text',
  );
  return capture
    .replace('/* discovery-book-guest-registration */', () => `JOIN LATERAL (${guest}) guest ON true`)
    .replace('/* discovery-book-withdrawal-scope */', () =>
      discoveryBookWithdrawalScope(
        'i.target',
        'i.incarnation',
        'i.read_definition',
        'NULL::uuid',
        'i.search_consumer',
        ready,
      ),
    );
}
export const captureDiscoveryBookWithdrawals = withdrawalCapture(false);
export const captureDiscoveryBookWithdrawalsOnReadyPlacement = withdrawalCapture(true);
