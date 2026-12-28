import { memoizedValue } from '../memoized.ts';
import type { PoolClient } from 'pg';
import { bookDetailLabelKeys, bookDetailLabelSql } from './book-detail-label.ts';
import { classifyUnavailability } from '../access/unavailable.ts';
import {
  anonymousSubjectObservationSql,
  type AnonymousSubjectDecision,
  type AnonymousSubjectReadObservation,
} from '../access/anonymous-subject-read.ts';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import type { CloudEvent } from '../events/log.ts';
import { ProblemError } from '../http/problem-error.ts';
import { deadlineFor } from '../request/deadline.ts';
import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  bookCardPublicationVariant,
  encodeBookCardPublicationBundle,
  prepareBookCardPublicationBundle,
  preparePublishedBookSummary,
  type BookCardPublication,
  type BookCardPublicationBundle,
  type BookCardVariant,
} from './book-card-publication.ts';
import type { CopyWorkListPresentationDependencies, CopyWorkSearchEvidencePort } from './copy-work-reader-port.ts';
import { SUBJECT_ADOPTED, SUBJECT_MERGED, SUBJECT_REVISED } from './events.ts';
import {
  bookListPublicationOwners,
  readBookListPublicationBasis,
  type BookListPublicationBasis,
} from './list-presentation.ts';
import {
  bookSummaryClosingInputsSql,
  bookSummaryClosingObservation,
  type BookSummaryClosingRow,
  summaryKeys,
} from './book-summary-publication-inputs.ts';
import { withBookDetailObservation, withReadTransaction } from './read.ts';
import type { SubjectSummaryBatchAuthorizer } from './subject-reading-application.ts';

const created = 'com.rezics.subject.created.v1';
const visibilityChanged = 'com.rezics.subject.visibility_changed.v1';
const statementVisibilityChanged = 'com.rezics.subject.statement_visibility_changed.v1';
const baseProfiles = [['en'], ['zh-Hant'], ['zh-Hant', 'zh', 'zh-Hans']] as const;
const extendedProfiles = [...baseProfiles, ['zh-Hans', 'zh', 'zh-Hant']] as const;
const profiles = [...extendedProfiles, ['zh-Hant', 'en']] as const;
const profileRevision = '3';
const maxPublicationBytes = 512_000;
const profileKeys = new Set<string>(profiles.map((languages) => languages.join(',')));
const restoreLineage = `(SELECT core.subject_retention_store_v1() || '/' || restore_generation::text
  FROM dbos.workflow_writer_fence_domain WHERE singleton)`;
const activeRelease = `(SELECT head::text||'/'||digest FROM semantic.definition_activation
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

type Wake = { original: string; route: number; epoch: number; position: string };
type PublicationRuntime = Pick<CopyWorkListPresentationDependencies, 'pool' | 'access' | 'routeKey'>;
type PublicationMode = 'event' | 'sweep';
class BookCardInputsChanged extends Error {}

function publicationWake(event: CloudEvent): Wake | undefined {
  const original = event.type === SUBJECT_ADOPTED ? event.subject : (event.data as { id?: unknown } | null)?.id;
  const origin = /^urn:rezics:log:(\d+)\.(\d+)$/.exec(event.source);
  if (typeof original !== 'string' || !origin || !/^\d{1,19}$/.test(event.sequence)) return;
  const route = routeOf(original);
  const epoch = Number(origin[2]);
  if (route === null || partitionOf(route) !== Number(origin[1]) || !Number.isSafeInteger(epoch) || epoch < 1) return;
  return { original, route, epoch, position: event.sequence };
}

async function currentWake(client: AccessClient, wake: Wake, mode: PublicationMode, lock = false) {
  const { rows } = await client.query<{ lineage: string; visible: boolean; settled: boolean }>({
    name: lock ? 'semantic_lock_book_card_wake_v3' : 'semantic_book_card_wake_v3',
    text: `SELECT ${restoreLineage} AS lineage, s.visibility='visible' AND (
      SELECT target FROM semantic.redirect r WHERE (r.route,r.subject_id)=(s.route,s.subject_id)
      ORDER BY sequence DESC LIMIT 1
    ) IS NULL AS visible, EXISTS (
      SELECT FROM semantic.book_card_publication c WHERE (c.route,c.subject_id)=(s.route,s.subject_id)
        AND (c.lineage,c.source_epoch)=(${restoreLineage},p.epoch) AND (
          c.source_position > $4::bigint OR (
            c.source_position = $4::bigint AND (NOT $5::boolean OR (
              c.publication_release=${activeRelease} AND c.published->>'profileRevision'=$6::text
            ))
          )
        )
    ) AS settled
    FROM semantic.subject s JOIN core.partition p ON p.partition_no=s.route/16
    WHERE (s.route,s.subject_id)=($1,$2) AND s.type='schema:Book'
      AND p.write_state='active' AND p.epoch=$3 AND p.position >= $4::bigint
    ${lock ? 'FOR SHARE OF s,p' : ''}`,
    values: [wake.route, wake.original, wake.epoch, wake.position, mode === 'sweep', profileRevision],
  });
  return rows[0];
}

/** Include the current owners of the copied labels and media as well as the selected List provenance. */
async function publicationAccounts(
  client: AccessClient,
  publication: BookCardPublicationBundle,
  basis: BookListPublicationBasis,
) {
  const { subjects, accounts, revisions } = bookListPublicationOwners(basis);
  const displays = Object.values(publication.variants).map(({ summaryInputs }) => summaryInputs);
  const keys = summaryKeys([...subjects, ...displays.flatMap(({ edition }) => (edition ? [edition] : []))]);
  const media = summaryKeys(displays.flatMap(({ reference }) => (reference ? [reference.id] : [])));
  if (keys.length > 100 + profiles.length || revisions.length > 256) return;
  const { rows } = await client.query<{ account: string | null; actor: string | null; overflow: boolean }>({
    name: 'semantic_book_card_owners_v3',
    text: `WITH requested AS MATERIALIZED (
      SELECT * FROM unnest($1::int[],$2::uuid[]) key(route,id)
    ), label_origins AS MATERIALIZED (
      SELECT k.route/16 AS home, h.support_transaction_id AS tx
      FROM requested k CROSS JOIN LATERAL (
        SELECT support_transaction_id FROM semantic.term_head h
        WHERE (h.route,h.subject_id)=(k.route,k.id) AND h.kind='label' AND h.active
        LIMIT 257
      ) h
      LIMIT 257
    ), label_budget AS (
      SELECT count(*)>256 AS overflow FROM label_origins
    ), origins AS (
      SELECT home,tx FROM label_origins
      UNION
      SELECT k.route/16,r.recorded_transaction_id FROM requested k
      JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(k.route,k.id,1)
      UNION
      SELECT k.route/16,r.recorded_transaction_id
      FROM jsonb_to_recordset($5::jsonb) AS k(route int,id uuid,revision int)
      JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(k.route,k.id,k.revision)
    )
    SELECT CASE WHEN b.principal_kind='account' THEN b.principal_id::text END AS account,
      b.requested_by AS actor,false AS overflow
    FROM origins o JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id)=(o.home,o.tx)
    WHERE NOT (SELECT overflow FROM label_budget)
    UNION
    SELECT a.account_id::text,NULL,false FROM requested k
    JOIN semantic.account_agent_subject a ON (a.route,a.subject_id)=(k.route,k.id)
    UNION
    SELECT m.uploader_id::text,NULL,false FROM unnest($3::int[],$4::uuid[]) key(route,id)
    JOIN content.media m ON (m.route,m.media_id)=(key.route,key.id)
    UNION ALL
    SELECT NULL,NULL,true FROM label_budget WHERE overflow`,
    values: [
      keys.map(({ route }) => route),
      keys.map(({ id }) => id),
      media.map(({ route }) => route),
      media.map(({ id }) => id),
      JSON.stringify(revisions.map(({ id, revision }) => ({ route: routeOf(id), id, revision }))),
    ],
  });
  if (rows.some(({ overflow }) => overflow)) return;
  const owners = [
    ...new Set([
      ...accounts,
      ...rows.flatMap(({ account, actor }) =>
        [account, actor?.split(':').at(-1)].filter((id): id is string => !!id && routeOf(id) !== null),
      ),
    ]),
  ];
  if (owners.length <= 256) return owners;
}

async function lockActivePublicationAccounts(client: AccessClient, accounts: string[]) {
  if (!accounts.length) return true;
  const { rows } = await client.query({
    name: 'semantic_book_card_owner_fences_v1',
    text: `SELECT a.account_id FROM unnest($1::int[],$2::uuid[]) key(route,id)
      JOIN access.account a ON (a.route,a.account_id)=(key.route,key.id)
      WHERE a.state='active' AND NOT a.authn_fenced
        AND NOT EXISTS (SELECT FROM access.erasure e WHERE (e.route,e.account_id)=(a.route,a.account_id))
      ORDER BY a.route,a.account_id FOR SHARE OF a`,
    values: [accounts.map(routeOf), accounts],
  });
  return rows.length === accounts.length;
}

async function persist(
  client: AccessClient,
  wake: Wake,
  lineage: string,
  payload: string | null,
  accounts: string[],
  mode: PublicationMode,
) {
  const saved = await client.query({
    name: 'semantic_put_book_card_publication_v3',
    text: `INSERT INTO semantic.book_card_publication AS card
      (route,subject_id,lineage,source_epoch,source_position,published)
      VALUES($1,$2,$3,$4,$5,$6::jsonb)
      ON CONFLICT(route,subject_id) DO UPDATE
      SET lineage=EXCLUDED.lineage,source_epoch=EXCLUDED.source_epoch,source_position=EXCLUDED.source_position,
          published=EXCLUDED.published,incarnation=EXCLUDED.incarnation
      WHERE (card.lineage,card.source_epoch) IS DISTINCT FROM (EXCLUDED.lineage,EXCLUDED.source_epoch)
         OR card.source_position<EXCLUDED.source_position
         OR ($7::boolean AND card.source_position=EXCLUDED.source_position AND EXCLUDED.published IS NOT NULL
             AND (card.publication_release IS DISTINCT FROM ${activeRelease}
               OR card.published->>'profileRevision' IS DISTINCT FROM $8::text))
      RETURNING subject_id`,
    values: [wake.route, wake.original, lineage, wake.epoch, wake.position, payload, mode === 'sweep', profileRevision],
  });
  if (!saved.rowCount) return;
  await client.query('DELETE FROM semantic.book_card_publication_account WHERE (route,subject_id)=($1,$2)', [
    wake.route,
    wake.original,
  ]);
  if (accounts.length)
    await client.query(
      `INSERT INTO semantic.book_card_publication_account(route,subject_id,account_id)
      SELECT $1,$2,id FROM unnest($3::uuid[]) id`,
      [wake.route, wake.original, accounts],
    );
}

/** Erasure follows the exact account index. The writer holds live account rows before any payload commit. */
export async function eraseBookCardPublicationPage(client: AccessClient, accountId: string): Promise<number> {
  const { rowCount } = await client.query(
    `WITH batch AS MATERIALIZED (
      SELECT route,subject_id FROM semantic.book_card_publication_account
      WHERE account_id=$1 ORDER BY route,subject_id LIMIT 16
    )
    DELETE FROM semantic.book_card_publication card USING batch
    WHERE (card.route,card.subject_id)=(batch.route,batch.subject_id)`,
    [accountId],
  );
  return rowCount ?? 0;
}

/** Try a smaller profile set when the extra variants cannot be retained. */
async function publishProfilesAtWake(
  runtime: PublicationRuntime,
  evidence: CopyWorkSearchEvidencePort,
  wake: Wake,
  deadline: number,
  mode: PublicationMode,
  languages: readonly (readonly string[])[],
  canRetry: boolean,
): Promise<boolean> {
  const { pool } = runtime;
  const deps = { ...runtime, deadline, actor: { kind: 'anonymous' as const }, coLocatedHomes: true as const };
  const observed = await withBoundedReadConnection(pool, deadline, (client) => currentWake(client, wake, mode));
  if (!observed || observed.settled || (mode === 'sweep' && !observed.visible)) return false;
  const candidate = observed.visible
    ? await prepareBookCardPublicationBundle(deps, wake.original, languages, evidence)
    : undefined;
  const bundle = candidate && { ...candidate.bundle, profileRevision };
  const payload = bundle
    ? (encodeBookCardPublicationBundle(bundle, candidate.listBasis, maxPublicationBytes) ?? null)
    : null;
  if (observed.visible && !payload) return canRetry;
  const check = await candidate?.prepare();
  return withBoundedCommandConnection(pool, deadline, async (client) => {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await client.query('SELECT restore_generation FROM dbos.workflow_writer_fence_domain WHERE singleton FOR SHARE');
    const current = await currentWake(client, wake, mode, true);
    if (current && !current.settled && current.lineage === observed.lineage) {
      if (
        current.visible !== observed.visible ||
        (candidate && current.lineage !== candidate.listBasis.observation.openingLineage)
      )
        throw new BookCardInputsChanged('Book card source changed during publication');
      if (check && !(await check(client))) {
        if (!canRetry) throw new BookCardInputsChanged('Book card inputs changed during publication');
        await client.query('ROLLBACK');
        return true;
      }
      const accounts = candidate ? await publicationAccounts(client, candidate.bundle, candidate.listBasis) : [];
      const confirmedAccounts = accounts && (await lockActivePublicationAccounts(client, accounts)) ? accounts : null;
      if (candidate && !confirmedAccounts && canRetry) {
        await client.query('ROLLBACK');
        return true;
      }
      if (mode === 'event' || (confirmedAccounts && check))
        await persist(
          client,
          wake,
          current.lineage,
          confirmedAccounts && check ? payload : null,
          confirmedAccounts ?? [],
          mode,
        );
    }
    await client.query('COMMIT');
    return false;
  });
}

async function publishAtWake(
  runtime: PublicationRuntime,
  evidence: CopyWorkSearchEvidencePort,
  wake: Wake,
  deadline: number,
  mode: PublicationMode,
) {
  for (const languages of [profiles, extendedProfiles, baseProfiles]) {
    const retry = await publishProfilesAtWake(
      runtime,
      evidence,
      wake,
      deadline,
      mode,
      languages,
      languages !== baseProfiles,
    );
    if (!retry) break;
  }
}

/** The managed delivery passes only the original event. Native bodies stay in Semantic. */
export function createBookCardPublicationEffect(runtime: PublicationRuntime, evidence: CopyWorkSearchEvidencePort) {
  return {
    name: 'semantic_book_card_publication',
    types: [created, SUBJECT_REVISED, SUBJECT_ADOPTED, SUBJECT_MERGED, visibilityChanged, statementVisibilityChanged],
    // There is no prior rendition to invalidate at birth. The native warmer
    // covers absent cards and a cold read resolves the authoritative sources.
    isNoop: (event: Readonly<CloudEvent>) => event.type === created,
    async run(event: CloudEvent) {
      if (event.type === SUBJECT_REVISED) {
        const kind = (event.data as { kind?: string } | null)?.kind;
        if (kind === 'propose' || kind === 'reject') return;
      }
      const wake = publicationWake(event);
      if (wake) await publishAtWake(runtime, evidence, wake, deadlineFor(15_000), 'event');
    },
  };
}

const sweepStart = { route: -1, original: '00000000-0000-0000-0000-000000000000' };
const sweepKeys = 256;
const sweepCards = 4;
type SweepCursor = { revision: string; route: number; original: string };
type SweepKey = Pick<Wake, 'route' | 'original'> & { epoch: number | null; position: string | null };

/** Revisit missing or evicted cards by native key. A crash leaves a repeatable, bounded page. */
export async function warmBookCardPublicationPage(runtime: PublicationRuntime, evidence: CopyWorkSearchEvidencePort) {
  const workDeadline = deadlineFor(4_000);
  const { pool } = runtime;
  const { cursor, keys } = await withBoundedReadConnection(pool, workDeadline, async (client) => {
    const {
      rows: [cursor],
    } = await client.query<SweepCursor>(
      `SELECT revision::text,after_route AS route,after_subject::text AS original
       FROM semantic.book_card_publication_sweep WHERE singleton`,
    );
    if (!cursor) throw new Error('Book card sweep cursor is unavailable');
    const { rows: keys } = await client.query<SweepKey>({
      name: 'semantic_book_card_sweep_page_v2',
      text: `WITH raw AS MATERIALIZED (
        SELECT route,subject_id,type,visibility FROM semantic.subject
        WHERE (route,subject_id)>($1,$2) ORDER BY route,subject_id LIMIT $3
      )
      SELECT s.route,s.subject_id::text AS original,p.epoch,p.position::text
      FROM raw s
      LEFT JOIN core.partition p ON p.partition_no=s.route/16 AND p.write_state='active'
        AND p.position>0 AND s.type='schema:Book' AND s.visibility='visible'
        AND NOT EXISTS (
          SELECT FROM semantic.book_card_publication c WHERE (c.route,c.subject_id)=(s.route,s.subject_id)
            AND (c.lineage,c.source_epoch)=(${restoreLineage},p.epoch)
            AND c.publication_release=${activeRelease} AND c.published->>'profileRevision'=$4::text
        )
      ORDER BY s.route,s.subject_id`,
      values: [cursor.route, cursor.original, sweepKeys, profileRevision],
    });
    return { cursor, keys };
  });
  let after = keys.length ? cursor : sweepStart;
  let attempted = 0;
  for (const key of keys) {
    if (key.epoch !== null && key.position !== null) {
      if (attempted === sweepCards || Date.now() >= workDeadline) break;
      attempted++;
      try {
        await publishAtWake(
          runtime,
          evidence,
          { ...key, epoch: key.epoch, position: key.position },
          Math.min(workDeadline, deadlineFor(950)),
          'sweep',
        );
      } catch (error) {
        const unavailable = classifyUnavailability(error);
        if (
          !(error instanceof BookCardInputsChanged) &&
          !(error instanceof ProblemError && error.code === 'semantic_not_ready') &&
          unavailable !== 'deadline' &&
          unavailable !== 'contention'
        )
          throw error;
      }
    }
    after = key;
  }
  if (after === cursor) return;
  await withBoundedCommandConnection(pool, workDeadline + 1_000, (client) =>
    client.query(
      `UPDATE semantic.book_card_publication_sweep
       SET revision=revision+1,after_route=$2,after_subject=$3 WHERE singleton AND revision=$1`,
      [cursor.revision, after.route, after.original],
    ),
  );
}
