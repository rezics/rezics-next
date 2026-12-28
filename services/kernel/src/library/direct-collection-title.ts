import { memoizedValue } from '../memoized.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { CollectionSourceLedger } from './collection-native-work.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import type { NativeCollectionMetadata } from './collection-source-native.ts';
import type { CollectionWitness } from './contract/index.ts';
import { digest, unavailable } from './direct-collection-proof.ts';
import type { CollectionInput } from './direct-collection-read.ts';
import head from './direct-collection-title-head.sql';
import hydrate from './direct-collection-title-hydrate.sql';
import {
  titleHydration,
  titlePage,
  titlePosition,
  type TitleStart,
  type TitleStep,
} from './direct-collection-title-page.ts';
import range from './direct-collection-title-range.sql';

export type TitleHead = Awaited<ReturnType<typeof head.run>>;
export const titleHeadCost = {
  nativePoints: 3,
  nativeRows: 8,
  emptySeeks: 3,
  statements: 1,
  get bytes(): number {
    return memoizedValue(titleHeadCost, () => statementBytes(head) + 1024);
  },
};
type Pin = { digest: string; generation: string; basis: { digest: string } };
const hex = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const uuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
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
  requiredInstallation?: string,
  prepaid?: { format: string; row: TitleHead },
) {
  if (!hex(format) || (requiredInstallation !== undefined && !hex(requiredInstallation))) unavailable();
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
    ledger.bounded(titleHeadCost, () =>
      withCollectionReadConnection(pool, deadline, (client) => nativeSourceQuery(client, head, ref)),
    );
  if (prepaid && prepaid.format !== format) unavailable();
  const initial = prepaid ? prepaid.row : await read(opening);
  if (!initial) return null;
  const { build, revision, installation, publication, lineage, stamp } = initial;
  if (
    !uuid(build) ||
    !uuid(publication) ||
    !hex(installation) ||
    !decimal(revision) ||
    !hex(lineage) ||
    !decimal(stamp) ||
    stamp === '0'
  )
    unavailable();
  if (requiredInstallation !== undefined && installation !== requiredInstallation) return null;
  const order = digest([
    'collection-titles/v2',
    pinned.digest,
    format,
    installation,
    publication,
    build,
    revision,
    lineage,
  ]);
  function verify(current: TitleHead) {
    if (
      !current ||
      current.installation !== installation ||
      current.publication !== publication ||
      current.build !== build ||
      current.revision !== revision ||
      current.lineage !== lineage ||
      !decimal(current.stamp) ||
      BigInt(current.stamp) < BigInt(stamp)
    )
      stale();
  }
  const snapshot = { ...ref, build, revision, installation, publication, lineage, stamp };
  return {
    build,
    installation,
    digest: order,
    lineage,
    stamp,
    async range(ledger: CollectionSourceLedger, start: TitleStart, limit: number) {
      const anchor = titlePosition(start, order, route);
      const following = limit - Number(!!anchor?.inclusive);
      const count = following + Number(!!anchor);
      // The seed pays header, publication, dirty check, title, reference and live member. Each step
      // pays at most one same-group seek, next title, first support and member.
      const points = 6 + 4 * following;
      const steps = await ledger.bounded(
        {
          nativePoints: points,
          nativeRows: 32 + 16 * following,
          emptySeeks: points,
          witnessKeys: count,
          candidateKeys: count,
          statements: 1,
          bytes: statementBytes(range) + 8192 + 4096 * following,
        },
        () =>
          withCollectionReadConnection(pool, deadline, async (client) => {
            const values = nativeQueryValues(range, {
              ...snapshot,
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
    async hydrate(ledger: CollectionSourceLedger, keys: readonly CollectionWitness[]) {
      const n = keys.length;
      if (!n) return titleHydration(route, keys, []);
      // The final proof for a saved page also reads the exact title point.
      // Successful points pass to the same pair disclosure as source.prove.
      const points = 3 + 3 * n;
      return ledger.bounded(
        {
          nativePoints: points,
          nativeRows: 16 + 12 * n,
          emptySeeks: points,
          candidateKeys: n,
          witnessKeys: n,
          statements: 1,
          bytes: statementBytes(hydrate) + 2048 + 4096 * n,
        },
        () =>
          withCollectionReadConnection(pool, deadline, async (client) => {
            const values = nativeQueryValues(hydrate, {
              ...snapshot,
              terminals: keys.map((k) => k.terminal),
              originals: keys.map((k) => k.original),
              occurrences: keys.map((k) => k.occurrence),
            });
            const { rows } = await client.query<TitleStep>(hydrate.sql, values);
            return titleHydration(route, keys, rows);
          }),
        // Disclosure counts these same n candidates. A miss or malformed
        // packet stops here with the entire reservation still charged.
        () => ({ candidateKeys: 0 }),
      );
    },
    verify,
    async close(ledger: CollectionSourceLedger) {
      verify(await read(ledger));
    },
  };
}
