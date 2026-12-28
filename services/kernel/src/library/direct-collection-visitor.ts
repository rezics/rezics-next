import { memoizedValue } from '../memoized.ts';
import { preparePublicSubjectObservation, privateSubjectReader } from '../access/adapters/collection-reader.ts';
import { collectionBatchProfile } from '../access/collection-reader-cut.ts';
import type { AuthoritativeTime } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { routeOf } from '../route/route.ts';
import { observePrivateSubjectDisclosure } from '../semantic/private-subject-disclosure.ts';
import points from '../semantic/public-filter-identity-points.sql';
import { accessRoot } from './access-port.ts';
import { type CollectionSourceLedger, NativeCollectionWork } from './collection-native-work.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import type { OrderedCollectionReader, OrderedCollectionSource } from './contract/index.ts';
import { LIBRARY_SUBJECT_PAGE_LIMIT } from './contract/presentation.ts';
import { digest, readableSupport, unavailable, type Anchor, type Observation } from './direct-collection-proof.ts';
import type { CollectionInput } from './direct-collection-read.ts';

type Pair = Readonly<{ original: string; terminal: string }>;
type PublicReader = NonNullable<ReturnType<typeof preparePublicSubjectObservation>>;
type PublicPoint = {
  route: number;
  id: string;
  epoch: number;
  securityRevision: string;
  visibility: string;
  current_revision: number;
  currentRelease: string;
  redirect: string | null;
  at: string;
  checkedAt: string;
};

// Take both timestamps on the same statement as the privacy head and exact Subject observations.
// No book-specific release, term or eligibility query is needed for this visibility formula.
function publicPointsStatement() {
  return memoizedValue(
    publicPointsStatement,
    () => `WITH observed AS MATERIALIZED (${points.sql.trimEnd().replace(/;$/, '')})
  SELECT route, id, epoch, "securityRevision", visibility, current_revision, "currentRelease", redirect,
         transaction_timestamp()::text AS at, clock_timestamp()::text AS "checkedAt"
  FROM observed`,
  );
}

async function publicPacket(
  input: CollectionInput,
  ledger: CollectionSourceLedger,
  reader: PublicReader,
  supports: readonly Pair[],
) {
  const publicPoints = publicPointsStatement();
  const ids = [...new Set(supports.flatMap(({ original, terminal }) => [original, terminal]))];
  const values = nativeQueryValues(points, {
    ids,
    routes: ids.map((id) => routeOf(id) ?? unavailable()),
    book_terms: false,
    book_access_deadline: null,
    verified_book_release: null,
  });
  const size = ids.length;
  // Charge the complete input before deduplication. Six keyed probes include nullable redirect
  // and selection misses. The outer packet alone can be empty. Include the checkout.
  return ledger.bounded(
    {
      candidateKeys: supports.length,
      nativePoints: 1 + 6 * size,
      nativeRows: 16 + 20 * size,
      witnessKeys: size,
      emptySeeks: 1,
      statements: 1,
      bytes: statementBytes(publicPoints) + Buffer.byteLength(JSON.stringify(values)) + 512 + 1024 * size,
    },
    () =>
      withCollectionReadConnection(input.pool, reader.expires, async (client) => {
        const { rows } = await client.query<PublicPoint>(publicPoints, values);
        const last = rows.at(-1);
        if (!last || rows.length !== size) unavailable();
        const visible = new Set(rows.filter((row) => row.visibility === 'visible').map((row) => row.id));
        const decisions = reader.decide(client, ids, visible, last);
        if (!decisions) unavailable();
        const anchors = new Map<string, Anchor>();
        for (const row of rows) {
          const { id, epoch, securityRevision, visibility, current_revision, currentRelease, redirect } = row;
          if (
            typeof decisions.get(id) !== 'boolean' ||
            anchors.has(id) ||
            routeOf(id) !== row.route ||
            epoch == null ||
            !securityRevision ||
            current_revision == null ||
            !['visible', 'hidden', 'taken_down'].includes(visibility)
          )
            unavailable();
          anchors.set(id, {
            allowed: visible.has(id) && decisions.get(id) === true,
            redirect,
            evidence: [epoch, securityRevision, visibility, current_revision, currentRelease],
          });
        }
        return {
          basis: digest(ids.map((id) => [id, anchors.get(id)])),
          allowed: supports.map((pair) => readableSupport(pair, anchors)),
        };
      }),
    () => ({ emptySeeks: 0 }),
  );
}

async function signedPacket(
  input: CollectionInput,
  ledger: CollectionSourceLedger,
  at: AuthoritativeTime,
  pairs: readonly Pair[],
  ordered?: { reader: OrderedCollectionReader; source: OrderedCollectionSource },
) {
  const { actor, pool, deadline } = input;
  if (actor.kind !== 'account') unavailable();
  const access = accessRoot(input.access);
  const work = new NativeCollectionWork(ledger.allowance(), deadline);
  try {
    const result = await observePrivateSubjectDisclosure(
      { pool, actor, ownerId: actor.accountId, access, deadline, work, ...(ordered && { ordered }) },
      pairs,
      at,
    );
    if (result.status !== 'complete' || result.decisions.length !== pairs.length) unavailable();
    return { basis: result.basis, allowed: result.decisions.map((decision) => decision.state === 'disclosed') };
  } finally {
    ledger.take(work.receipt());
  }
}

/** Preserve the raw order, including duplicates and denials. Coverage checks
 * the whole source independently, even when no grant survives this packet. */
export async function observeVisitorPairs(
  input: CollectionInput,
  ledger: CollectionSourceLedger,
  at: AuthoritativeTime | number,
  pairs: readonly Pair[],
  source: OrderedCollectionSource,
  reader: OrderedCollectionReader,
): Promise<readonly boolean[]> {
  if (!Array.isArray(pairs) || pairs.length > LIBRARY_SUBJECT_PAGE_LIMIT) unavailable();
  const { actor, pool, deadline } = input;
  if (!Number.isFinite(deadline) || Date.now() >= deadline) unavailable();
  if (actor.kind === 'account') {
    // Even an empty signed vector must return the current viewer row.
    if (typeof at === 'number') unavailable();
    return (await signedPacket(input, ledger, at, pairs, { source, reader })).allowed;
  }
  if (typeof at !== 'number') unavailable();
  const access = accessRoot(input.access);
  const check = () => {
    if (collectionBatchProfile(reader, source, access, actor, pool, at) !== null) unavailable();
  };
  check();
  if (!pairs.length) return [];
  const guest = preparePublicSubjectObservation(access, actor, deadline);
  if (!guest) unavailable();
  const snapshot: Pair[] = [];
  for (const pair of pairs) {
    if (!pair) unavailable();
    snapshot.push({ original: pair.original, terminal: pair.terminal });
  }
  const packet = await publicPacket(input, ledger, guest, snapshot);
  check();
  return packet.allowed;
}

/** Only select a profile before enumeration. Once selected, incomplete proof never falls back.
 * The private Subject reader verifies the visiting account itself, independently of Collection custody. */
export function visitorDisclosure(input: CollectionInput, emptyInverse: boolean) {
  const { actor, pool, deadline } = input;
  const access = accessRoot(input.access);
  const guest = actor.kind === 'anonymous' && preparePublicSubjectObservation(access, actor, deadline);
  if (!guest && !(actor.kind === 'account' && emptyInverse && privateSubjectReader(access, actor, pool))) return;
  return async (observation: Observation, ledger: CollectionSourceLedger, at: AuthoritativeTime) => {
    const { supports } = observation;
    const eligible = new Set<string>();
    const evidence = [];
    for (let offset = 0; offset < supports.length; offset += LIBRARY_SUBJECT_PAGE_LIMIT) {
      const batch = supports.slice(offset, offset + LIBRARY_SUBJECT_PAGE_LIMIT);
      let packet;
      if (actor.kind === 'account') {
        packet = await signedPacket(input, ledger, at, batch);
      } else {
        const reader = offset === 0 ? guest : preparePublicSubjectObservation(access, actor, deadline);
        if (!reader) unavailable();
        packet = await publicPacket(input, ledger, reader, batch);
      }
      evidence.push(packet);
      batch.forEach(({ terminal }, index) => {
        if (packet.allowed[index]) eligible.add(terminal);
      });
    }
    return {
      subjectIds: Object.freeze([...eligible].sort()),
      digest: digest([observation.source, supports, evidence]),
    };
  };
}
