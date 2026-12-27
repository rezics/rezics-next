import { nativeSourceQuery } from '../database/native-source-query.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  readSelectedPublicIdentityOutput,
  type PublicOutputOriginalKey,
} from '../semantic/identity-public-output-capture.ts';
import { type CollectionSourceLedger, NativeCollectionWork } from './collection-native-work.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import type { NativeCollectionMetadata } from './collection-source-native.ts';
import type { CollectionWitness } from './contract/index.ts';
import { resumeOutput, settleOutput } from './direct-collection-groups.ts';
import affected from './direct-collection-output-affected.sql';
import points from './direct-collection-output-points.sql';
import range from './direct-collection-output-range.sql';
import { digest, publishedSupports, unavailable } from './direct-collection-proof.ts';
import type { CollectionInput as Input } from './direct-collection-read.ts';
import { requireLibraryDomain } from './domain-binding.ts';
import { readPublicDisclosureRows } from './public-collection-members.ts';

async function restore(
  input: Input,
  ledger: CollectionSourceLedger,
  generation: string,
  rows: readonly PublicOutputOriginalKey[],
) {
  if (!rows.length) return [];
  const work = new NativeCollectionWork(ledger.allowance(), input.deadline);
  try {
    const restored = await readPublicDisclosureRows(
      input.pool,
      input.deadline,
      routeOf(input.collectionId) ?? unavailable(),
      input.collectionId,
      { generation, rows },
      work,
    );
    return publishedSupports(rows, restored);
  } finally {
    ledger.take(work.receipt());
  }
}

export async function published(
  input: Input,
  ledger: CollectionSourceLedger,
  metadata: NativeCollectionMetadata,
  count: number,
  expanded: boolean,
) {
  const { pool, deadline, collectionId } = input;
  const native = requireLibraryDomain().nativePublicOutput;
  if (!native) unavailable();
  const page = await ledger.run((allowance) =>
    readSelectedPublicIdentityOutput(
      pool,
      {
        collectionId,
        sourceGeneration: metadata.sourceGeneration,
        accountFree: metadata.curatorAccountId === null,
        after: null,
        limit: count,
        ...(expanded && { visitorLimit: count + 1 }),
      },
      { deadline, allowance },
      native,
    ),
  );
  if (page.status === 'changed') throw new ProblemError('stale_cursor');
  if (page.status !== 'ready' || page.more || page.rows.length !== count) unavailable();
  if (page.generation !== metadata.outputGeneration || page.epoch !== metadata.stamp.epoch)
    throw new ProblemError('stale_cursor');
  if (!page.digest) unavailable();
  return {
    source: digest([page.generation, page.digest, page.epoch, metadata.outputPublication]),
    supports: await restore(input, ledger, page.generation, page.rows),
  };
}

const zero = '00000000-0000-0000-0000-000000000000';

/** A zero-width selected read still proves the entire publication, including hold or
 * frozen successor, accepted definition and native seal. Its capture ID equals the
 * generation. Range and point reads in between never admit a different capture. */
export async function openPublishedReferences(
  input: Input,
  metadata: NativeCollectionMetadata,
  opening: CollectionSourceLedger,
  count: number,
) {
  const { pool, deadline, collectionId } = input;
  const { route, outputGeneration: generation } = metadata;
  if (
    !generation ||
    !metadata.outputPublication ||
    metadata.authority !== 'activated_output' ||
    metadata.collectionId !== collectionId ||
    routeOf(collectionId) !== route
  )
    unavailable();
  const ref = { partition_no: partitionOf(route), generation };
  const head = async (ledger: CollectionSourceLedger) => {
    const seal = await published(input, ledger, metadata, 0, false);
    return {
      digest: digest([
        collectionId,
        metadata.incarnation,
        metadata.sourceGeneration,
        metadata.curatorAccountId,
        metadata.visibility,
        metadata.revision,
        seal.source,
      ]),
    };
  };
  const pinned = await head(opening);
  return {
    pinned,
    head,
    async range(ledger: CollectionSourceLedger, after: string | null, limit: number) {
      const start = resumeOutput(after, pinned.digest, count);
      const n = limit + 1;
      const keys = await ledger.bounded(
        {
          candidateKeys: n,
          identityMetadataRows: n,
          nativePoints: 2,
          nativeRows: 8 + 8 * n,
          witnessKeys: n,
          emptySeeks: 1,
          statements: 1,
          bytes: statementBytes(range) + 512 + 120 * n,
        },
        () =>
          withCollectionReadConnection(pool, deadline, (client) =>
            nativeSourceQuery(client, range, {
              ...ref,
              limit: n,
              terminal: start?.terminal ?? zero,
              original: start?.occurrence ?? zero,
            }),
          ),
        (page) => ({ candidateKeys: page.length, witnessKeys: page.length, emptySeeks: Number(!page.length) }),
      );
      if (keys.length > n) unavailable();
      const rows = await restore(input, ledger, generation, keys.slice(0, limit));
      return {
        rows,
        settle: (readable: readonly boolean[]) =>
          settleOutput(pinned.digest, count, start, limit, rows, keys.length > limit, readable),
      };
    },
    async prove(ledger: CollectionSourceLedger, keys: readonly CollectionWitness[]) {
      const n = keys.length;
      const present = await ledger.bounded(
        {
          nativePoints: n + 1,
          nativeRows: 8 + 8 * n,
          identityMetadataRows: n,
          witnessKeys: n,
          emptySeeks: 1,
          statements: 1,
          bytes: statementBytes(points) + 512 + 192 * n,
        },
        () =>
          withCollectionReadConnection(pool, deadline, (client) =>
            nativeSourceQuery(client, points, {
              ...ref,
              originals: keys.map((k) => k.occurrence),
              terminals: keys.map((k) => k.terminal),
            }),
          ),
      );
      const found = new Set(present.map((row) => row.original));
      if (present.length !== n || found.size !== n || keys.some((k) => !found.has(k.occurrence)))
        throw new ProblemError('stale_cursor');
      const rows = await restore(
        input,
        ledger,
        generation,
        keys.map((k) => ({ original: k.occurrence, terminal: k.terminal })),
      );
      if (rows.some((row, i) => row.original !== keys[i]!.original)) throw new ProblemError('stale_cursor');
    },
    async affected(ledger: CollectionSourceLedger, ids: string[]) {
      const n = ids.length;
      const match = await ledger.bounded(
        {
          nativePoints: 3 * n + 1,
          nativeRows: 8 + 12 * n,
          identityMetadataRows: 2 * n,
          witnessKeys: n,
          emptySeeks: 1,
          statements: 1,
          bytes: statementBytes(affected) + 512 + 64 * n,
        },
        () =>
          withCollectionReadConnection(pool, deadline, (client) =>
            nativeSourceQuery(client, affected, { ...ref, route, collection_id: collectionId, ids }),
          ),
      );
      if (typeof match?.affected !== 'boolean') unavailable();
      return match.affected;
    },
  };
}
