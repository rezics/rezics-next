import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { CollectionSourceLedger } from './collection-native-work.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import type { NativeCollectionMetadata } from './collection-source-native.ts';
import { digest, unavailable } from './direct-collection-proof.ts';
import type { CollectionInput } from './direct-collection-read.ts';
import head from './direct-collection-title-head.sql';
import { titlePage, titlePosition, type TitleStart, type TitleStep } from './direct-collection-title-page.ts';
import range from './direct-collection-title-range.sql';

type Pin = { digest: string; generation: string; basis: { digest: string } };
const hex = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const decimal = (v: unknown): v is string =>
  typeof v === 'string' && /^(0|[1-9][0-9]{0,18})$/.test(v) && BigInt(v) <= 9223372036854775807n;
function stale(): never {
  throw new ProblemError('stale_cursor');
}

/** The structural stamp can move forward across unrelated changes. A change
 * to any key, lineage, installation or source invalidates the entire order. */
export async function openTitleOrder(
  input: CollectionInput,
  metadata: NativeCollectionMetadata,
  pinned: Pin,
  format: string,
  opening: CollectionSourceLedger,
) {
  if (!hex(format)) unavailable();
  const { pool, deadline, collectionId } = input;
  const { route } = metadata;
  const ref = {
    route,
    collection_id: collectionId,
    owner_id: metadata.curatorAccountId ?? unavailable(),
    generation: pinned.generation,
    basis: pinned.basis.digest,
    format,
  };
  const read = (ledger: CollectionSourceLedger) =>
    ledger.bounded(
      { nativePoints: 1, nativeRows: 1, emptySeeks: 1, statements: 1, bytes: statementBytes(head) + 1024 },
      () => withCollectionReadConnection(pool, deadline, (client) => nativeSourceQuery(client, head, ref)),
      (row) => ({ emptySeeks: Number(!row) }),
    );
  const initial = await read(opening);
  if (!initial) return null;
  const { build, revision, lineage, stamp } = initial;
  if (
    typeof build !== 'string' ||
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(build) ||
    !decimal(revision) ||
    !hex(lineage) ||
    !decimal(stamp) ||
    stamp === '0'
  )
    unavailable();
  const order = digest(['collection-titles/v1', pinned.digest, format, build, revision, lineage]);
  return {
    digest: order,
    lineage,
    stamp,
    async range(ledger: CollectionSourceLedger, start: TitleStart, limit: number) {
      const anchor = titlePosition(start, order, route);
      const following = limit - Number(!!anchor?.inclusive);
      const count = following + Number(!!anchor);
      // The seed pays header, title, reference and live member. Each step
      // pays at most one same-group seek, next title, first support and member.
      const points = 4 + 4 * following;
      const steps = await ledger.bounded(
        {
          nativePoints: points,
          nativeRows: 24 + 16 * following,
          emptySeeks: points,
          witnessKeys: count,
          candidateKeys: count,
          statements: 1,
          bytes: statementBytes(range) + 8192 + 4096 * following,
        },
        () =>
          withCollectionReadConnection(pool, deadline, async (client) => {
            const values = nativeQueryValues(range, {
              ...ref,
              build,
              revision,
              lineage,
              stamp,
              following,
              terminal: anchor?.terminal ?? null,
              original: anchor?.original ?? null,
              occurrence: anchor?.occurrence ?? null,
            });
            return (await client.query<TitleStep>(range.sql, values)).rows;
          }),
        (rows) => {
          if (!rows.length || rows.length > following + 1) return {};
          const paid = rows.length - Number(!anchor);
          return { candidateKeys: paid, witnessKeys: paid };
        },
      );
      return titlePage(order, route, anchor, limit, steps);
    },
    async close(ledger: CollectionSourceLedger) {
      const current = await read(ledger);
      if (
        !current ||
        current.build !== build ||
        current.revision !== revision ||
        current.lineage !== lineage ||
        !decimal(current.stamp) ||
        BigInt(current.stamp) < BigInt(stamp)
      )
        stale();
    },
  };
}
