import type { Pool } from 'pg';
import { observedActiveRelease, readRelease, verifiedBaseRelease } from '../semantic/definition-release-read.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { DiscoveryGeneration } from './discovery-capability.ts';
import type { BookRankGrant } from './book-rank-receiver.ts';
import {
  classifyDiscoveryMetadataProducers,
  type DiscoveryReadinessSchedule,
  SECOND_SCOPE_PUBLIC_METADATA_KINDS,
  type DiscoveryCapabilityWitnesses,
  type DiscoveryProducerOmission,
} from './discovery-readiness.ts';
import type {
  DiscoveryMetadataKind,
  DiscoveryMetadataProducer,
  DiscoveryMetadataProducers,
  DiscoveryOmittedKind,
  DiscoveryOwnerAdapterSlots,
  DiscoveryProducerEntry,
} from './index.ts';

import { templateDiscoveryMetadata } from './template-metadata.ts';

const DISCOVERY_OWNER_METADATA = {
  template: templateDiscoveryMetadata,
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
  realm: {
    labels: {
      de: 'Realms',
      en: 'Realms',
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
type ScopeSelection = number | 'preparation' | undefined;
export type BookRankGrantHint = Pick<BookRankGrant, 'id' | 'boot' | 'reader' | 'epoch' | 'expires'>;

const boundedScopeRead = {
  deadlineError: () => new ProblemError('deadline_exceeded'),
  isUncertainSettledQueryError: () => true,
};

const bookRankHintColumn = `(SELECT jsonb_build_object(
         'id',r.id,'boot',r.boot,'reader',r.reader,'epoch',r.epoch,'expires',r.expires)
       FROM search.book_rank_grant r
       WHERE r.physical_target=g.prefix||'discovery-g'||g.generation::text AND r.state<>'retired'
         AND r.state='active' AND (r.index_uuid,r.allocation)=(g.index_uuid,g.incarnation)) AS "rankGrantHint",`;

const preparingScope = "g.state IN ('active','ready','reconciling','populating','replaying')";

const scopeRows = (
  selection: string,
  includeRankHint = false,
) => `SELECT g.prefix,g.generation::float8 AS generation,g.index_uuid AS uuid,
       g.incarnation::text,g.state,g.capability,
       CASE WHEN g.state='retiring' THEN search.discovery_book_view_bound(g.prefix,g.generation,g.index_uuid,g.incarnation)
         ELSE false END AS "bookRetained",
       ${includeRankHint ? bookRankHintColumn : ''}
       ARRAY(SELECT p.owner FROM search.discovery_population p
             WHERE (p.partition_no,p.prefix,p.generation)=(g.partition_no,g.prefix,g.generation)
               AND p.owner IN ('collection','review','realm','template') ORDER BY p.owner) AS "metadataKinds"
FROM search.discovery_generation g
WHERE g.partition_no=0 AND g.prefix=$1 AND ${selection}
ORDER BY (g.state='active') DESC,g.generation DESC LIMIT 2`;

/** Allocation creates the same owner slots in every home. Home zero owns the bounded scope lookup. */
export function readDiscoveryScope(pool: Pool, prefix: string, deadline: number, generation?: ScopeSelection) {
  const selection =
    generation === 'preparation'
      ? preparingScope
      : generation === undefined
        ? "g.state='active'"
        : "g.generation=$2 AND g.state IN ('populating','replaying','reconciling','ready','active','retiring','retired')";
  return withBoundedReadConnection(
    pool,
    deadline,
    async (client) => {
      const result = await client.query<DiscoveryScope>(
        scopeRows(selection),
        typeof generation === 'number' ? [prefix, generation] : [prefix],
      );
      const [first, second] = result.rows;
      if (generation === 'preparation' && second?.state !== 'active') return first;
      return second ? undefined : first;
    },
    boundedScopeRead,
  );
}

const publishedBookScope = `g.state IN ('ready','active','retiring') AND EXISTS (
  SELECT FROM search.discovery_book_view b
  WHERE (b.partition_no,b.prefix,b.generation,b.index_uuid,b.incarnation)=
    (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)
    AND (b.release_head,b.release_digest)=(meaning.head,meaning.digest))`;

/** The exact same two-candidate read as the ordinary Book opening. */
export const publicBookScopeSql = `SELECT candidate.* FROM (
  SELECT digest,head FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1
) meaning CROSS JOIN LATERAL (${scopeRows(publishedBookScope)}) candidate`;

/** Keep the active meaning even when no unique scope matches it. */
function readDiscoveryScopeWithRelease(
  pool: Pool,
  prefix: string,
  deadline: number,
  family: 'book' | 'active' | 'preparation',
  includeRankHint = false,
) {
  const selection =
    family === 'book' ? publishedBookScope : family === 'preparation' ? preparingScope : "g.state='active'";
  return withBoundedReadConnection(
    pool,
    deadline,
    async (client) => {
      const {
        rows: [first, second],
      } = await client.query<
        (DiscoveryScope | { generation: null }) & {
          digest: string;
          head: number;
          rankGrantHint?: BookRankGrantHint | null;
        }
      >(
        `SELECT meaning.digest,meaning.head,candidate.*
         FROM (SELECT digest,head FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) meaning
         LEFT JOIN LATERAL (${scopeRows(selection, includeRankHint)}) candidate ON true`,
        [prefix],
      );
      if (!first) return;
      const { digest, head, rankGrantHint, ...candidate } = first;
      const unique = !second || (family === 'preparation' && second.generation !== null && second.state !== 'active');
      const scope = unique && candidate.generation !== null ? candidate : undefined;
      if (family === 'active' && !scope) return;
      if (family === 'preparation') return { ...(await observedActiveRelease(client, { digest, head })), scope };
      const release = verifiedBaseRelease(digest) ?? (await readRelease(client, digest, { composed: false }));
      if (release) return { scope, release, digest, head, ...(rankGrantHint !== undefined && { rankGrantHint }) };
    },
    boundedScopeRead,
  );
}

export function readBookDiscoveryScope(pool: Pool, prefix: string, deadline: number, includeRankHint = false) {
  return readDiscoveryScopeWithRelease(pool, prefix, deadline, 'book', includeRankHint);
}

export function readDiscoveryPreparationScope(pool: Pool, prefix: string, deadline: number) {
  return readDiscoveryScopeWithRelease(pool, prefix, deadline, 'preparation');
}

export async function readActiveDiscoveryDirectoryScope(pool: Pool, prefix: string, deadline: number) {
  const selected = await readDiscoveryScopeWithRelease(pool, prefix, deadline, 'active');
  if (selected?.scope) return { ...selected, scope: selected.scope };
}

type DiscoveryOwners = Pick<DiscoveryProducerEntry, 'ownerAdapters' | 'metadataProducers'>;

function discoveryOmissions(
  omitted: readonly DiscoveryProducerOmission[],
  readyOutsideView: readonly DiscoveryMetadataKind[],
): readonly DiscoveryOmittedKind[] {
  const states = new Map(omitted.map(({ kind, state }) => [kind, state]));
  return Object.freeze([
    ...SECOND_SCOPE_PUBLIC_METADATA_KINDS.flatMap((kind) => {
      const state = states.get(kind);
      return state ? [{ id: kind, labels: DISCOVERY_OWNER_METADATA[kind].labels, state }] : [];
    }),
    ...readyOutsideView.map((kind) => ({
      id: kind,
      labels: DISCOVERY_OWNER_METADATA[kind].labels,
      state: 'preparing' as const,
    })),
  ]);
}

function bindDiscoveryOwnerAdapters(
  producers: DiscoveryOwners,
  available: ReadonlySet<DiscoveryMetadataKind>,
  witnesses: DiscoveryCapabilityWitnesses,
) {
  const metadataProducers = Object.freeze(
    Object.fromEntries([...available].map((kind) => [kind, producers.metadataProducers[kind]!])) as Partial<
      Record<DiscoveryMetadataKind, DiscoveryMetadataProducer>
    >,
  );
  const capabilityWitnesses = Object.freeze(
    Object.fromEntries(Object.entries(witnesses).filter(([kind]) => available.has(kind as DiscoveryMetadataKind))),
  ) as DiscoveryCapabilityWitnesses;
  const unavailable = Object.freeze({ readiness: 'unavailable' as const });
  const ownerAdapters: DiscoveryOwnerAdapterSlots = Object.freeze({
    collection: available.has('collection') ? producers.ownerAdapters.collection : unavailable,
    review: available.has('review') ? producers.ownerAdapters.review : unavailable,
    realm: available.has('realm') ? producers.ownerAdapters.realm : unavailable,
    template: available.has('template') ? producers.ownerAdapters.template : unavailable,
  });
  return { ownerAdapters, metadataProducers, capabilityWitnesses };
}

/** Resolve readiness for the current registry and bind candidates to the published kind set. */
export async function resolveDiscoveryOwnerAdapters(
  producers: DiscoveryOwners,
  publishedKinds?: readonly string[],
  purpose?: 'population',
  schedule?: DiscoveryReadinessSchedule,
): Promise<ResolvedDiscoveryOwnerAdapters> {
  const classification = await classifyDiscoveryMetadataProducers(
    producers.metadataProducers,
    purpose,
    undefined,
    schedule,
  );
  const published = publishedKinds === undefined ? undefined : new Set(publishedKinds);
  const available = new Set(
    classification.availableKinds.filter((kind) => published === undefined || published.has(kind)),
  );
  return Object.freeze({
    ...bindDiscoveryOwnerAdapters(producers, available, classification.witnesses),
    omittedKinds: discoveryOmissions(
      classification.omittedKinds,
      classification.availableKinds.filter((kind) => !available.has(kind)),
    ),
  });
}

/** Only owners admitted to the published corpus can delay first-page ranking. */
export async function resolveFirstBookDiscoveryOwners(producers: DiscoveryOwners, publishedKinds: readonly string[]) {
  const published = new Set(publishedKinds);
  const inView = SECOND_SCOPE_PUBLIC_METADATA_KINDS.filter((kind) => published.has(kind));
  const outsideView = SECOND_SCOPE_PUBLIC_METADATA_KINDS.filter((kind) => !published.has(kind));
  const required = await classifyDiscoveryMetadataProducers(
    producers.metadataProducers,
    'population',
    inView,
    'overlap',
  );
  return {
    ...bindDiscoveryOwnerAdapters(producers, new Set(required.availableKinds), required.witnesses),
    async observeOmittedKinds() {
      const outside = await classifyDiscoveryMetadataProducers(
        producers.metadataProducers,
        'population',
        outsideView,
        'overlap',
      );
      return discoveryOmissions([...required.omittedKinds, ...outside.omittedKinds], outside.availableKinds);
    },
  };
}
