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
  const proof = scope
    .replace(/\$([1-5])\b/g, (_, slot: string) => `book_withdrawal_arguments.${columns[Number(slot) - 1]}`)
    .replace('/* book-withdrawal-ready-placement */', ready ? 'AND ready' : '')
    .replace(/\/\* book-withdrawal-tag-proof \*\/[\s\S]*?\/\* end-book-withdrawal-tag-proof \*\//, (direct) =>
      ready
        ? `JOIN LATERAL (
               SELECT subject_id FROM semantic.discovery_book_direct_tag WHERE subject_id=tags.id OFFSET 0
             ) s ON true`
        : direct,
    )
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
  const operands = [
    target,
    incarnation,
    definition,
    bootstrap,
    consumer,
    receipt,
    generation,
    activeOwnerEpoch ?? 'NULL',
  ];
  const parent =
    activeOwnerEpoch === undefined
      ? current
      : current.replace(
          /\/\* discovery-book-withdrawal-parent-owner \*\/[\s\S]*?\/\* end-discovery-book-withdrawal-parent-owner \*\//,
          'AND b.owner_epoch=i.active_owner_epoch',
        );
  return parent
    .replace(/\$([1-8])\b/g, (_, slot: string) => operands[Number(slot) - 1]!)
    .replace('/* discovery-book-withdrawal-live */', () =>
      liveWithdrawal('i.receipt->0', 'r.id', 'b.bootstrap', 'v.prefix', 'v.generation', 'd.coverage_keys'),
    );
}

/** Verify the exact active child and the scalar custody owner's uniqueness at attachment. */
function discoveryBookCaptureRegistration(
  registration: string,
  target: string,
  incarnation: string,
  consumer: string,
  definition: string,
): string {
  return `SELECT 1 FROM search.public_filter_registration r
    JOIN search.public_filter_target t ON (t.partition_no,t.physical_target,t.incarnation)=(0,${target},${incarnation})
    WHERE (r.partition_no,r.id,r.physical_target)=(0,${registration},${target})
      AND r.consumer=${consumer} AND r.definition=${definition} AND r.state='active'
      AND NOT EXISTS (SELECT FROM search.public_filter_registration other
        WHERE other.partition_no=0 AND other.physical_target=r.physical_target AND other.state='active'
          AND md5(other.consumer)=md5(r.consumer) AND other.consumer=r.consumer AND other.id<>r.id)`;
}

export const attachDiscoveryBookPit = readStatement('./public-filter-discovery-book-attach.sql').replace(
  '/* discovery-book-guest-registration */',
  () => discoveryBookCaptureRegistration('$10', '$1', '$2', '$12', '$13'),
);

/** Persist the immutable Source cut and its exact Search claim together. */
const capture = readStatement('./public-filter-discovery-book-withdrawal-capture.sql');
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
