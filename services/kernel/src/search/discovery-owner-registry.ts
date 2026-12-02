import type { Pool } from 'pg';
import { readRelease, verifiedBaseRelease } from '../semantic/definition-release-read.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { DiscoveryGeneration } from './generations.ts';
import { classifyDiscoveryMetadataProducers } from './discovery-readiness.ts';
import type { DiscoveryCapabilityWitnesses } from './discovery-readiness.ts';
import type {
  DiscoveryMetadataKind,
  DiscoveryMetadataProducer,
  DiscoveryMetadataProducers,
  DiscoveryOmittedKind,
  DiscoveryOwnerAdapterSlots,
  DiscoveryProducerEntry,
} from './index.ts';

const DISCOVERY_OWNER_METADATA = {
  collection: {
    labels: {
      de: 'Sammlungen',
      en: 'Collections',
      es: 'Colecciones',
      fr: 'Collections',
      ja: 'コレクション',
      ko: '컬렉션',
      'zh-Hans': '收藏集',
      'zh-Hant': '收藏集',
    },
  },
  review: {
    labels: {
      de: 'Rezensionen',
      en: 'Reviews',
      es: 'Reseñas',
      fr: 'Avis',
      ja: 'レビュー',
      ko: '리뷰',
      'zh-Hans': '评论',
      'zh-Hant': '評論',
    },
  },
  space: {
    labels: {
      de: 'Spaces',
      en: 'Spaces',
      es: 'Espacios',
      fr: 'Espaces',
      ja: 'スペース',
      ko: '스페이스',
      'zh-Hans': '空间',
      'zh-Hant': '空間',
    },
  },
} as const;

export type ResolvedDiscoveryOwnerAdapters = Readonly<{
  ownerAdapters: DiscoveryOwnerAdapterSlots;
  metadataProducers: DiscoveryMetadataProducers;
  omittedKinds: readonly DiscoveryOmittedKind[];
  capabilityWitnesses: DiscoveryCapabilityWitnesses;
}>;

type DiscoveryScope = Omit<DiscoveryGeneration, 'kinds'> & { metadataKinds: DiscoveryMetadataKind[] };
type ScopeSelection = number | 'preparation' | 'book-view' | undefined;

const boundedScopeRead = {
  deadlineError: () => new ProblemError('deadline_exceeded'),
  isUncertainSettledQueryError: () => true,
};

/** Allocation creates the same owner slots in every home. Home zero owns the bounded scope lookup. */
function readScopeRows(pool: Pool, prefix: string, deadline: number, generation: ScopeSelection, withRelease: boolean) {
  const selection =
    generation === 'preparation'
      ? "g.state IN ('active','ready','reconciling','populating','replaying')"
      : generation === 'book-view'
        ? `g.state IN ('ready','active','retiring') AND EXISTS (
           SELECT FROM search.discovery_book_view b
           WHERE (b.prefix,b.generation,b.index_uuid,b.incarnation)=(g.prefix,g.generation,g.index_uuid,g.incarnation)
             AND (b.release_head,b.release_digest)=(meaning.head,meaning.digest))`
        : generation === undefined
          ? "g.state='active'"
          : "g.generation=$2 AND g.state IN ('populating','replaying','reconciling','ready','active','retiring','retired')";
  return withBoundedReadConnection(
    pool,
    deadline,
    async (client) => {
      const result = await client.query<DiscoveryScope & { digest?: string | null; head?: number | null }>(
        `SELECT g.prefix,g.generation::float8 AS generation,g.index_uuid AS uuid,g.incarnation::text,
                g.state,g.capability,${withRelease ? 'meaning.digest,meaning.head,' : ''}
                CASE WHEN g.state='retiring' THEN search.discovery_book_view_bound(g.prefix,g.generation,g.index_uuid,g.incarnation)
                  ELSE false END AS "bookRetained",
                ARRAY(SELECT p.owner FROM search.discovery_population p
                      WHERE (p.partition_no,p.prefix,p.generation)=(g.partition_no,g.prefix,g.generation)
                        AND p.owner IN ('collection','review','space') ORDER BY p.owner) AS "metadataKinds"
         FROM search.discovery_generation g
         ${withRelease ? 'LEFT JOIN (SELECT digest,head FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) meaning ON true' : ''}
         WHERE g.partition_no=0 AND g.prefix=$1 AND ${selection}
         ORDER BY (g.state='active') DESC,g.generation DESC LIMIT 2`,
        typeof generation === 'number' ? [prefix, generation] : [prefix],
      );
      const [first, second] = result.rows;
      if (generation === 'preparation' && second?.state !== 'active') return first;
      return second ? undefined : first;
    },
    boundedScopeRead,
  );
}

export function readDiscoveryScope(
  pool: Pool,
  prefix: string,
  deadline: number,
  generation?: Exclude<ScopeSelection, 'book-view'>,
): Promise<DiscoveryScope | undefined> {
  return readScopeRows(pool, prefix, deadline, generation, false);
}

export async function readBookDiscoveryScope(
  pool: Pool,
  prefix: string,
  deadline: number,
  release: { head: number; digest: string },
): Promise<DiscoveryScope | undefined> {
  const row = await readScopeRows(pool, prefix, deadline, 'book-view', true);
  if (row?.head !== release.head || row?.digest !== release.digest) return;
  return row;
}

/** The directory observes the active generation and release pointer in one statement. */
export async function readActiveDiscoveryDirectoryScope(pool: Pool, prefix: string, deadline: number) {
  const row = await readScopeRows(pool, prefix, deadline, undefined, true);
  if (!row?.digest || row.head == null) return;
  const { digest, head, ...scope } = row;
  const release =
    verifiedBaseRelease(digest) ??
    (await withBoundedReadConnection(
      pool,
      deadline,
      (client) => readRelease(client, digest, { composed: false }),
      boundedScopeRead,
    ));
  if (release) return { scope, release, digest, head };
}

/** Resolve readiness for the current registry and bind candidates to the published kind set. */
export async function resolveDiscoveryOwnerAdapters(
  producers: Pick<DiscoveryProducerEntry, 'ownerAdapters' | 'metadataProducers'>,
  publishedKinds?: readonly string[],
  purpose?: 'population',
): Promise<ResolvedDiscoveryOwnerAdapters> {
  const classification = await classifyDiscoveryMetadataProducers(producers.metadataProducers, purpose);
  const published = publishedKinds === undefined ? undefined : new Set(publishedKinds);
  const available = new Set(
    classification.availableKinds.filter((kind) => published === undefined || published.has(kind)),
  );
  const omittedKinds: DiscoveryOmittedKind[] = [
    ...classification.omittedKinds.map(({ kind, state }) => ({
      id: kind,
      labels: DISCOVERY_OWNER_METADATA[kind].labels,
      state,
    })),
    ...classification.availableKinds
      .filter((kind) => published !== undefined && !published.has(kind))
      .map((kind) => ({ id: kind, labels: DISCOVERY_OWNER_METADATA[kind].labels, state: 'preparing' as const })),
  ];
  const metadataProducers = Object.freeze(
    Object.fromEntries([...available].map((kind) => [kind, producers.metadataProducers[kind]!])) as Partial<
      Record<DiscoveryMetadataKind, DiscoveryMetadataProducer>
    >,
  );
  const capabilityWitnesses = Object.freeze(
    Object.fromEntries(
      Object.entries(classification.witnesses).filter(([kind]) => available.has(kind as DiscoveryMetadataKind)),
    ),
  ) as DiscoveryCapabilityWitnesses;
  const unavailable = Object.freeze({ readiness: 'unavailable' as const });
  const ownerAdapters: DiscoveryOwnerAdapterSlots = Object.freeze({
    collection: available.has('collection') ? producers.ownerAdapters.collection : unavailable,
    review: available.has('review') ? producers.ownerAdapters.review : unavailable,
    space: available.has('space') ? producers.ownerAdapters.space : unavailable,
  });
  return Object.freeze({
    ownerAdapters,
    metadataProducers,
    omittedKinds: Object.freeze(omittedKinds),
    capabilityWitnesses,
  });
}
