import { memoizedValue } from '../memoized.ts';
import { bindSqlOperands, correlateSql } from '../database/pg-parameters.ts';
import { isDeepStrictEqual } from 'node:util';
import type { PoolClient } from 'pg';
import {
  ANONYMOUS_SUBJECT_OBSERVATION_LIMIT,
  anonymousSubjectRead,
  type AnonymousSubjectDecision,
  type AnonymousSubjectReadObservation,
} from '../access/subject-read-observation.ts';
import { anonymousSubjectObservationSql } from './anonymous-subject-observation.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import type { SourceFenceTuple } from '../content/index.ts';
import type { AccessClient, ReadDecisionEligibility, ReadDecisions } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { checkBookCardCoversInSnapshot, nativeContentLifecycle } from './adapters/content-lifecycle.ts';
import type { BookCardPublication, BookCardVariant } from './book-card-publication.ts';
import { bookDetailLabelKeys, bookDetailLabelSql } from './book-detail-label.ts';
import {
  currentBasis,
  representativeSlots,
  summaryKeys,
  type BasisRow,
  type RepresentativeRow,
  type SummaryKey,
} from './book-summary-publication-basis.ts';
import type { CopyWorkListPresentationDependencies } from './copy-work-reader-port.ts';
import { fenceKey, readCurrentSourceFences } from './fences.ts';
import { chooseLabel } from './language.ts';
import {
  bookListPublicationView,
  readBookListPublicationBasis,
  type BookListPublicationBasis,
} from './list-presentation.ts';
import { withBookDetailObservation, withReadTransaction } from './read.ts';
import {
  canBatchSummaryDecisions,
  prepareSummaryDecisions,
  sameBookSummarySelections,
  type SubjectSummaryBatchAuthorizer,
} from './subject-reading-application.ts';
import readPublicationBasis from './book-summary-publication-basis.sql';
import readRepresentativeEditions from './summaries-representative-editions.sql';

export {
  readBookSummaryPublicationBasis,
  readSummaryRepresentativeSlots,
  summaryKeys,
  type BookSummaryPublicationBasis,
  type BookSummaryPublicationInputs,
} from './book-summary-publication-basis.ts';

export function bookSummaryClosingInputsSql({
  partitions,
  routes,
  ids,
  lookahead,
  representatives,
}: Record<'partitions' | 'routes' | 'ids' | 'lookahead' | 'representatives', string>) {
  const basis = bindSqlOperands(readPublicationBasis.sql.trim().replace(/;$/, ''), [partitions]);
  const slots = correlateSql(readRepresentativeEditions, { subjects: representatives });
  return `WITH basis AS (${basis}),
  visible AS MATERIALIZED (
    SELECT subject.route,subject.subject_id,subject.type
    FROM unnest(${routes}, ${ids}) requested(route,id)
    JOIN LATERAL (SELECT route,subject_id,type FROM semantic.subject
      WHERE (route,subject_id)=(requested.route,requested.id) AND visibility='visible' LIMIT 1) subject ON true
  )
  SELECT basis.*,
    ARRAY(SELECT subject_id::text FROM visible) AS visible,
    (SELECT coalesce(jsonb_agg(slot), '[]'::jsonb) FROM (${slots}) slot) AS representatives,
    EXISTS (SELECT FROM visible v
      JOIN core.partition p ON p.partition_no=v.route/16 AND p.write_state='active'
      WHERE v.subject_id=${lookahead} AND v.type='schema:Book') AS lookahead_ready
  FROM basis`;
}

function closingInputsSql() {
  return memoizedValue(closingInputsSql, () =>
    bookSummaryClosingInputsSql({
      partitions: '$1',
      routes: '$2::integer[]',
      ids: '$3::uuid[]',
      lookahead: '$4::uuid',
      representatives: '$5',
    }),
  );
}

function closingInputsWithAccessSql() {
  return memoizedValue(
    closingInputsWithAccessSql,
    () => `WITH inputs AS MATERIALIZED (${closingInputsSql()})
  SELECT inputs.*, ${anonymousSubjectObservationSql('$3::uuid[]::text[]', '$6')} AS "accessObservation"
  FROM inputs`,
  );
}

export type BookSummaryClosingRow = BasisRow & {
  visible: string[];
  lookahead_ready: boolean;
  representatives: RepresentativeRow[];
};

export function bookSummaryClosingObservation(row: BookSummaryClosingRow | undefined, homeCount: number) {
  return {
    basis: currentBasis(row, homeCount),
    visible: new Set(row?.visible),
    lookaheadReady: row?.lookahead_ready === true,
    selected: representativeSlots(row?.representatives ?? []),
  };
}

export type BookSummaryClosingObservation = ReturnType<typeof bookSummaryClosingObservation>;

/** Read live Summary visibility, lookahead and representative inputs on one closing snapshot. */
export function prepareBookSummaryClosingInputs(
  partitions: readonly number[],
  subjects: readonly SummaryKey[],
  representatives: readonly SummaryKey[],
  lookahead?: string,
) {
  const distinct = [...new Set([0, ...partitions])];
  const values = [
    distinct,
    subjects.map(({ route }) => route),
    subjects.map(({ id }) => id),
    lookahead ?? null,
    JSON.stringify(representatives),
  ];
  return async (client: AccessClient, databaseDeadline?: string) => {
    const { rows } = await client.query<
      BookSummaryClosingRow & { accessObservation?: AnonymousSubjectReadObservation }
    >({
      name: databaseDeadline
        ? 'semantic_book_summary_closing_with_access_v1'
        : 'semantic_book_summary_closing_inputs_v2',
      text: databaseDeadline ? closingInputsWithAccessSql() : closingInputsSql(),
      values: databaseDeadline ? [...values, databaseDeadline] : values,
    });
    const row = bookSummaryClosingObservation(rows[0], distinct.length);
    return { row, ...(rows[0]?.accessObservation && { observation: rows[0].accessObservation }) };
  };
}

export type BookCardLookahead = Readonly<{ id: string; changed(): never }>;

type PublishedBookSummary = Pick<BookCardPublication, 'original' | 'languages' | 'summary' | 'summaryInputs'>;

export async function prepareSummaryClose(
  deps: CopyWorkListPresentationDependencies,
  cards: readonly PublishedBookSummary[],
  {
    lookahead,
    retainedSummary,
    onStaleCover,
    detailLabels,
    prepared,
  }: {
    lookahead?: BookCardLookahead | undefined;
    retainedSummary?: SubjectSummaryBatchAuthorizer;
    detailLabels?: Record<string, string> | null | undefined;
    onStaleCover?: ((original: string) => void) | undefined;
    prepared?: Promise<ReadDecisions>;
  } = {},
) {
  const cover = nativeContentLifecycle();
  const ids = [
    ...new Set(
      cards.flatMap(({ original, summaryInputs }) =>
        summaryInputs.edition ? [original, summaryInputs.edition] : [original],
      ),
    ),
  ];
  const subjectHomes = new Map(summaryKeys(ids).map(({ id, partition_no }) => [id, partition_no]));
  const representatives = summaryKeys(
    cards.filter(({ summaryInputs }) => summaryInputs.representatives !== null).map(({ original }) => original),
  );
  const media = [...new Set(cards.flatMap(({ summaryInputs }) => (summaryInputs.media ? [summaryInputs.media] : [])))];
  const tuples = new Map<string, SourceFenceTuple>();
  const sources = new Map<string, boolean | null>();
  function observeSource(source: Omit<SourceFenceTuple, 'route'>, allowed: boolean) {
    const tuple = { ...source, route: cover.importedTupleRoute(deps.routeKey, source.source, source.external_id) };
    const key = fenceKey(tuple);
    tuples.set(key, tuple);
    // Two packets can have observed the same tuple on opposite sides of a takedown.
    sources.set(key, sources.has(key) && sources.get(key) !== allowed ? null : allowed);
  }
  for (const {
    summaryInputs: { reference, sourceAllowed, descriptionSources },
  } of cards) {
    if (reference) observeSource(reference.source, sourceAllowed);
    if (descriptionSources) {
      const withheld = new Set(descriptionSources.withheld);
      for (const [language, source] of Object.entries(descriptionSources.sources))
        observeSource(source, !withheld.has(language));
    }
  }
  const partitions = [
    ...new Set(cards.flatMap(({ summaryInputs }) => summaryInputs.basis.homes.map(({ partition }) => partition))),
  ];
  const decide = retainedSummary ?? (await prepareSummaryDecisions(deps, prepared));
  const readIds = [...new Set(lookahead ? [...ids, lookahead.id] : ids)];
  const readKeys = summaryKeys(readIds);
  const load = prepareBookSummaryClosingInputs(partitions, readKeys, representatives, lookahead?.id);
  const native =
    prepared &&
    !retainedSummary &&
    media.length === 0 &&
    tuples.size === 0 &&
    readIds.length <= ANONYMOUS_SUBJECT_OBSERVATION_LIMIT
      ? anonymousSubjectRead(await prepared)
      : undefined;
  const close = async (
    client: AccessClient,
    observedInputs: BookSummaryClosingObservation,
    observedDecide?: AnonymousSubjectDecision,
  ) => {
    const { basis: current, visible, lookaheadReady, selected } = observedInputs;
    const eligibility: ReadDecisionEligibility = async (_client, requested) =>
      Object.fromEntries(requested.map((id) => [id, visible.has(id)]));
    const decideVisible = () => observedDecide?.(readIds, visible) ?? decide(client, readIds, eligibility);
    // Summary and lookahead use the same related-read formula on this snapshot.
    // Keep membership loss distinct from a stale display that can be rebuilt.
    let allowed: ReadonlyMap<string, boolean> | undefined;
    if (lookahead) {
      if (!lookaheadReady) lookahead.changed();
      allowed = await decideVisible();
      requireAccessDeadline(deps.deadline);
      if (allowed.get(lookahead.id) !== true) lookahead.changed();
    }
    if (!current) return false;
    const homes = new Map(current.homes.map((home) => [home.partition, home]));
    const changedBooks: Parameters<typeof sameBookSummarySelections>[2][number][] = [];
    const changedEditions: { id: string; media: string | null }[] = [];
    for (const { original, languages, summary, summaryInputs } of cards) {
      const { basis, edition } = summaryInputs;
      if (!summaryInputs.reference && summaryInputs.sourceAllowed) return false;
      if (current.lineage !== basis.lineage || !isDeepStrictEqual(current.release, basis.release)) return false;
      if (basis.homes.some((old) => homes.get(old.partition)?.epoch !== old.epoch)) return false;
      const advanced = (id: string) => {
        const home = subjectHomes.get(id);
        const old = basis.homes.find(({ partition }) => partition === home);
        return old?.revision == null || homes.get(old.partition)?.revision !== old.revision;
      };
      // The home clock also advances for unrelated subjects. Both Detail and list
      // readers can prove the exact selections again inside this closing snapshot.
      if (advanced(original)) {
        if (
          detailLabels &&
          !summary.description &&
          !summaryInputs.descriptionSources &&
          cards.length === 1 &&
          !edition &&
          summaryInputs.representatives?.length === 0 &&
          summaryInputs.media === null &&
          summaryInputs.reference === null
        ) {
          if (!isDeepStrictEqual(chooseLabel(detailLabels, languages), summary.label)) return false;
        } else
          changedBooks.push({
            original,
            languages,
            label: summary.label,
            description: summary.description,
            inputs: summaryInputs,
          });
      }
      if (edition && advanced(edition)) changedEditions.push({ id: edition, media: summaryInputs.media });
    }
    allowed ??= await decideVisible();
    if (ids.some((id) => allowed.get(id) !== true)) return false;
    if (
      cards.some(
        ({ original, summaryInputs: inputs }) =>
          inputs.representatives !== null && !isDeepStrictEqual(inputs.representatives, selected.get(original) ?? []),
      )
    )
      return false;
    if (!(await sameBookSummarySelections(client, selected, changedBooks, changedEditions))) return false;
    const references = await checkBookCardCoversInSnapshot(client, media);
    let coversMatch = true;
    for (const {
      original,
      summaryInputs: { media: id, reference },
    } of cards) {
      if (!id || isDeepStrictEqual(references.get(id) ?? null, reference)) continue;
      if (!onStaleCover) return false;
      onStaleCover(original);
      coversMatch = false;
    }
    if (!coversMatch) return false;
    const selectedTuples = [...tuples.values()];
    for (let offset = 0; offset < selectedTuples.length; offset += 100) {
      requireAccessDeadline(deps.deadline);
      const batch = selectedTuples.slice(offset, offset + 100);
      const fences = await readCurrentSourceFences(client, batch);
      if (fences.length !== batch.length || fences.some((fence) => sources.get(fenceKey(fence)) !== !fence.takenDown))
        return false;
    }
    requireAccessDeadline(deps.deadline);
    return current.release;
  };
  return async (
    client: AccessClient,
    observedInputs?: BookSummaryClosingObservation,
    observedDecide?: AnonymousSubjectDecision,
  ) => {
    requireAccessDeadline(deps.deadline);
    if (lookahead && !readKeys.some(({ id }) => id === lookahead.id)) return lookahead.changed();
    if (observedInputs) return close(client, observedInputs, observedDecide);
    if (native) return native.read(client, load, (inputs, decide) => close(client, inputs, decide));
    return close(client, (await load(client)).row);
  };
}

/** Admit the same published summary on the Detail snapshot using its exact selected edition and cover. */
export async function preparePublishedBookSummary(
  deps: CopyWorkListPresentationDependencies,
  original: string,
  languages: readonly string[],
  digest: string,
  prepareDecisions: () => Promise<SubjectSummaryBatchAuthorizer>,
) {
  if (deps.actor.kind !== 'anonymous' || !deps.coLocatedHomes || !canBatchSummaryDecisions(deps)) return;
  // The request-scoped handle shares preparation only. It decides on this summary's closing snapshot.
  const decide = await prepareDecisions();
  const confirm = async (
    client: AccessClient,
    card: PublishedBookSummary,
    observedInputs: BookSummaryClosingObservation,
    observedDecide?: AnonymousSubjectDecision,
    detailLabels?: Record<string, string> | null,
  ) => {
    if (
      card.original !== original ||
      card.summary.id !== original ||
      card.summary.type !== 'schema:Book' ||
      card.summaryInputs.basis.release.digest !== digest ||
      !isDeepStrictEqual(card.languages, languages)
    )
      return;
    const close = await prepareSummaryClose(deps, [card], { retainedSummary: decide, detailLabels });
    const native =
      card.summaryInputs.media === null &&
      card.summaryInputs.reference === null &&
      !card.summaryInputs.descriptionSources
        ? observedDecide
        : undefined;
    return (await close(client, observedInputs, native)) ? card.summary : undefined;
  };
  return { confirm, anonymousSubjectRead: decide.anonymousSubjectRead };
}

export function bookCardPublicationVariant(
  original: string,
  basis: BookListPublicationBasis,
  variant: BookCardVariant,
): BookCardPublication {
  const { result, ...display } = variant;
  return { ...display, format: 1, original, list: bookListPublicationView(basis, display.languages, result) };
}

export const baseProfiles = [['en'], ['zh-Hant'], ['zh-Hant', 'zh', 'zh-Hans']] as const;
export const extendedProfiles = [...baseProfiles, ['zh-Hans', 'zh', 'zh-Hant']] as const;
export const profiles = [...extendedProfiles, ['zh-Hant', 'en']] as const;
export const profileRevision = '3';
const profileKeys = new Set<string>(profiles.map((languages) => languages.join(',')));
export const restoreLineage = `(SELECT core.subject_retention_store_v1() || '/' || restore_generation::text
  FROM dbos.workflow_writer_fence_domain WHERE singleton)`;
export const activeRelease = `(SELECT head::text||'/'||digest FROM semantic.definition_activation
  WHERE route=0 ORDER BY head DESC LIMIT 1)`;

type StoredBookCardVersion = {
  route: number;
  id: string;
  lineage: string;
  epoch: number;
  position: string;
  incarnation: string;
};
const readVersions = new WeakMap<BookCardPublication, StoredBookCardVersion>();
const supportsLanguages = (languages: readonly string[]) => profileKeys.has(languages.join(','));

const currentBookCards = `FROM unnest($1::integer[], $2::uuid[]) requested(route,id)
  JOIN semantic.book_card_publication c ON (c.route,c.subject_id)=(requested.route,requested.id)
  JOIN core.partition p ON (p.partition_no,p.epoch)=(c.route/16,c.source_epoch)
  WHERE c.published IS NOT NULL AND p.write_state='active' AND c.lineage=${restoreLineage}
    AND c.publication_release=${activeRelease} AND c.published->>'profileRevision'='${profileRevision}'
    AND c.published->'variants' ? $3::text`;

function currentSummarySql() {
  return memoizedValue(
    currentSummarySql,
    () => `WITH packet AS MATERIALIZED (
  SELECT requested.route,requested.id,(c.published->'variants'->$3::text) - 'result' AS variant
  ${currentBookCards}
), inputs AS MATERIALIZED (
  SELECT packet.*,
    CASE WHEN packet.variant#>>'{summaryInputs,edition}'
      ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      THEN (packet.variant#>>'{summaryInputs,edition}')::uuid
    END AS edition,
    ARRAY(SELECT (home->>'partition')::integer
      FROM jsonb_array_elements(packet.variant#>'{summaryInputs,basis,homes}') home
      UNION SELECT 0) AS partitions
  FROM packet
)
SELECT inputs.variant,cardinality(inputs.partitions) AS home_count,closing.*
FROM inputs
CROSS JOIN LATERAL (${bookSummaryClosingInputsSql({
      partitions: 'inputs.partitions',
      routes:
        'array_remove(ARRAY[inputs.route,get_byte(uuid_send(inputs.edition),10)*256+get_byte(uuid_send(inputs.edition),11)],NULL)',
      ids: 'array_remove(ARRAY[inputs.id,inputs.edition],NULL)',
      lookahead: 'NULL::uuid',
      representatives: `CASE WHEN inputs.variant#>'{summaryInputs,representatives}' <> 'null'::jsonb
    THEN jsonb_build_array(jsonb_build_object('route',inputs.route,'id',inputs.id,'partition_no',inputs.route/16))
    ELSE '[]'::jsonb END`,
    })}) closing`,
  );
}

// Observe Access's wall deadline after all live closing inputs are materialized.
// Media and Source Fence dependencies use the regular Access formula.
function currentSummaryWithAccessSql() {
  return memoizedValue(
    currentSummaryWithAccessSql,
    () => `WITH closed AS MATERIALIZED (${currentSummarySql()}), selected AS MATERIALIZED (
SELECT closed.*,
  CASE WHEN variant#>'{summaryInputs,representatives}'='[]'::jsonb
    AND EXISTS (
      SELECT FROM jsonb_array_elements(variant#>'{summaryInputs,basis,homes}') old
      JOIN jsonb_array_elements(closed.homes) live ON old->'partition'=live->'partition'
      WHERE (old->>'partition')::integer=($1::integer[])[1]/16
        AND (old->>'revision') IS DISTINCT FROM (live->>'revision')
    ) THEN (${bookDetailLabelSql('($1::integer[])[1]', '($2::uuid[])[1]', '$5::uuid', '$6::uuid', '$7')})
  END AS "currentLabels"
FROM closed)
SELECT selected.*,
  CASE WHEN variant#>'{summaryInputs,media}'='null'::jsonb AND variant#>'{summaryInputs,reference}'='null'::jsonb
    AND variant#>'{summaryInputs,descriptionSources}' IS NULL
    THEN ${anonymousSubjectObservationSql(
      "array_remove(ARRAY[(($2::uuid[])[1])::text,variant#>>'{summaryInputs,edition}'],NULL)",
      '$4',
    )}
  END AS "accessObservation"
FROM selected`,
  );
}

type SummaryRow = BookSummaryClosingRow & {
  currentLabels?: Record<string, string> | null;
  variant: Omit<BookCardVariant, 'result'>;
  home_count: number;
  accessObservation?: AnonymousSubjectReadObservation | null;
};

/** Read the common published Summary without fetching the Search-specific List payload. */
export async function readPublishedBookSummary(
  deps: CopyWorkListPresentationDependencies,
  original: string,
  languages: readonly string[],
  digest: string,
  prepareDecisions: () => Promise<SubjectSummaryBatchAuthorizer>,
) {
  const route = routeOf(original);
  if (route === null || !supportsLanguages(languages)) return;
  const prepared = await preparePublishedBookSummary(deps, original, languages, digest, prepareDecisions);
  if (!prepared) return;
  const read = async (client: PoolClient) => {
    const values = [[route], [original], languages.join(',')];
    const close = (row: SummaryRow | undefined, decide?: AnonymousSubjectDecision) =>
      row?.variant
        ? prepared.confirm(
            client,
            { original, ...row.variant },
            bookSummaryClosingObservation(row, row.home_count),
            decide,
            row.currentLabels,
          )
        : Promise.resolve(undefined);
    if (prepared.anonymousSubjectRead)
      return prepared.anonymousSubjectRead.read(
        client,
        async (bounded, databaseDeadline) => {
          const {
            rows: [row],
          } = await bounded.query<SummaryRow>({
            name: 'semantic_book_card_summary_with_access_v2',
            text: currentSummaryWithAccessSql(),
            values: [...values, databaseDeadline, ...bookDetailLabelKeys(original, languages)],
          });
          return { row, ...(row?.accessObservation && { observation: row.accessObservation }) };
        },
        close,
      );
    const {
      rows: [row],
    } = await client.query<SummaryRow>({
      name: 'semantic_book_card_summary_with_inputs_v1',
      text: currentSummarySql(),
      values,
    });
    return close(row);
  };
  const summary = prepared.anonymousSubjectRead
    ? await withBookDetailObservation(deps.pool, read, deps.deadline)
    : await withReadTransaction(deps.pool, read, deps.deadline, { batchTransactionSetup: true });
  // The closure has validated the captured packet, and its backend has returned to the pool.
  return summary === undefined ? undefined : structuredClone(summary);
}

/** Load one exact language profile from each private Book packet. */
async function loadPublishedBookCards(
  client: AccessClient,
  originals: readonly string[],
  languages: readonly string[],
): Promise<ReadonlyMap<string, BookCardPublication>> {
  if (!supportsLanguages(languages) || !originals.length || originals.length > 100) return new Map();
  const keys = summaryKeys(originals);
  if (keys.length !== originals.length) return new Map();
  const { rows } = await client.query<StoredBookCardVersion & { list: string; variant: BookCardVariant }>({
    name: 'semantic_book_card_publications_v3',
    text: `SELECT c.route,c.subject_id::text AS id,c.lineage,c.source_epoch AS epoch,
                  c.source_position::text AS position,c.incarnation::text,
                  c.published->>'list' AS list,c.published->'variants'->$3::text AS variant
      ${currentBookCards}`,
    values: [keys.map(({ route }) => route), originals, languages.join(',')],
  });
  const publications = new Map<string, BookCardPublication>();
  for (const { list, variant, ...version } of rows) {
    const basis = readBookListPublicationBasis(list);
    if (!basis) continue;
    const card = bookCardPublicationVariant(version.id, basis, variant);
    readVersions.set(card, version);
    publications.set(version.id, card);
  }
  return publications;
}

/** A late refusal can evict only the exact versions loaded for that attempt. */
async function discardLoadedBookCards(client: AccessClient, publications: ReadonlyMap<string, BookCardPublication>) {
  if (publications.size > 100) return;
  const versions = [...publications.values()].flatMap((card) => {
    const version = readVersions.get(card);
    return version ? [version] : [];
  });
  if (!versions.length) return;
  await client.query({
    name: 'semantic_discard_book_card_publications_v2',
    text: `WITH versions AS (
      SELECT * FROM jsonb_to_recordset($1::jsonb) v(route int,id uuid,lineage text,epoch int,position bigint,incarnation uuid)
    ), removed AS (
      UPDATE semantic.book_card_publication c SET published=NULL FROM versions v
      WHERE (c.route,c.subject_id,c.lineage,c.source_epoch,c.source_position)=(v.route,v.id,v.lineage,v.epoch,v.position)
        AND c.incarnation=v.incarnation AND c.published IS NOT NULL
      RETURNING c.route,c.subject_id
    )
    DELETE FROM semantic.book_card_publication_account a USING removed r
    WHERE (a.route,a.subject_id)=(r.route,r.subject_id)`,
    values: [JSON.stringify(versions)],
  });
}

export const readPublishedBookCards = Object.assign(loadPublishedBookCards, {
  discard: discardLoadedBookCards,
  supportsLanguages,
});
