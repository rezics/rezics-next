import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import type { CloudEvent } from '../events/log.ts';
import { deadlineFor } from '../request/deadline.ts';
import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  openPublishedBookCards,
  prepareBookCardPublication,
  type BookCardPublication,
} from './book-card-publication.ts';
import type { CopyWorkListPresentationDependencies, CopyWorkSearchEvidencePort } from './copy-work-reader-port.ts';
import { SUBJECT_MERGED, SUBJECT_REVISED } from './events.ts';
import { bookListPublicationOwners } from './list-presentation.ts';
import { summaryKeys } from './book-summary-publication-inputs.ts';

const created = 'com.rezics.subject.created.v1';
const visibilityChanged = 'com.rezics.subject.visibility_changed.v1';
const options = { languages: ['en'], workContext: true } as const;
const restoreLineage = `(SELECT core.subject_retention_store_v1() || '/' || restore_generation::text
  FROM dbos.workflow_writer_fence_domain WHERE singleton)`;

type StoredBookCard = {
  route: number;
  id: string;
  lineage: string;
  epoch: number;
  position: string;
  published: BookCardPublication;
};
const readVersions = new WeakMap<BookCardPublication, Omit<StoredBookCard, 'published'>>();
const supportsLanguages = (languages: readonly string[]) => languages.length === 1 && languages[0] === 'en';

/** The ordinary default language uses a sparse, owner-held cache. */
async function loadPublishedBookCards(
  client: AccessClient,
  originals: readonly string[],
  languages: readonly string[],
): Promise<ReadonlyMap<string, BookCardPublication>> {
  if (!supportsLanguages(languages) || !originals.length || originals.length > 100) return new Map();
  const keys = summaryKeys(originals);
  if (keys.length !== originals.length) return new Map();
  const { rows } = await client.query<StoredBookCard>({
    name: 'semantic_book_card_publications_v1',
    text: `SELECT c.route,c.subject_id::text AS id,c.lineage,c.source_epoch AS epoch,
                  c.source_position::text AS position,c.published
      FROM unnest($1::integer[], $2::uuid[]) requested(route,id)
      JOIN semantic.book_card_publication c ON (c.route,c.subject_id)=(requested.route,requested.id)
      JOIN core.partition p ON (p.partition_no,p.epoch)=(c.route/16,c.source_epoch)
      CROSS JOIN (SELECT digest,head FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) a
      WHERE c.published IS NOT NULL AND p.write_state='active' AND c.lineage=${restoreLineage}
        AND (c.published#>>'{summaryInputs,basis,release,digest}',c.published#>>'{summaryInputs,basis,release,head}')
          =(a.digest,a.head::text)`,
    values: [keys.map(({ route }) => route), originals],
  });
  return new Map(
    rows.map(({ published, ...version }) => {
      readVersions.set(published, version);
      return [version.id, published];
    }),
  );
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
    name: 'semantic_discard_book_card_publications_v1',
    text: `WITH versions AS (
      SELECT * FROM jsonb_to_recordset($1::jsonb) v(route int,id uuid,lineage text,epoch int,position bigint)
    ), removed AS (
      UPDATE semantic.book_card_publication c SET published=NULL FROM versions v
      WHERE (c.route,c.subject_id,c.lineage,c.source_epoch,c.source_position)=(v.route,v.id,v.lineage,v.epoch,v.position)
        AND c.published IS NOT NULL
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

function publicationWake(event: CloudEvent): Wake | undefined {
  const original = (event.data as { id?: unknown } | null)?.id;
  const origin = /^urn:rezics:log:(\d+)\.(\d+)$/.exec(event.source);
  if (typeof original !== 'string' || !origin || !/^\d{1,19}$/.test(event.sequence)) return;
  const route = routeOf(original);
  const epoch = Number(origin[2]);
  if (route === null || partitionOf(route) !== Number(origin[1]) || !Number.isSafeInteger(epoch) || epoch < 1) return;
  return { original, route, epoch, position: event.sequence };
}

async function currentWake(client: AccessClient, wake: Wake, lock = false) {
  const { rows } = await client.query<{ lineage: string; visible: boolean; settled: boolean }>({
    name: lock ? 'semantic_lock_book_card_wake_v1' : 'semantic_book_card_wake_v1',
    text: `SELECT ${restoreLineage} AS lineage, s.visibility='visible' AND (
      SELECT target FROM semantic.redirect r WHERE (r.route,r.subject_id)=(s.route,s.subject_id)
      ORDER BY sequence DESC LIMIT 1
    ) IS NULL AS visible, EXISTS (
      SELECT FROM semantic.book_card_publication c WHERE (c.route,c.subject_id)=(s.route,s.subject_id)
        AND (c.lineage,c.source_epoch)=(${restoreLineage},p.epoch) AND c.source_position >= $4::bigint
    ) AS settled
    FROM semantic.subject s JOIN core.partition p ON p.partition_no=s.route/16
    WHERE (s.route,s.subject_id)=($1,$2) AND s.type='schema:Book'
      AND p.write_state='active' AND p.epoch=$3 AND p.position >= $4::bigint
    ${lock ? 'FOR SHARE OF s,p' : ''}`,
    values: [wake.route, wake.original, wake.epoch, wake.position],
  });
  return rows[0];
}

/** Include the current owners of the copied labels and media as well as the selected List provenance. */
async function publicationAccounts(client: AccessClient, publication: BookCardPublication) {
  const { subjects, accounts, revisions } = bookListPublicationOwners(publication.list);
  const { edition, reference } = publication.summaryInputs;
  const keys = summaryKeys([...subjects, ...(edition ? [edition] : [])]);
  const { rows } = await client.query<{ account: string | null; actor: string | null }>({
    name: 'semantic_book_card_owners_v1',
    text: `WITH requested AS MATERIALIZED (
      SELECT * FROM unnest($1::int[],$2::uuid[]) key(route,id)
    ), origins AS (
      SELECT k.route/16 AS home, f.recorded_transaction_id AS tx
      FROM requested k JOIN semantic.current_label_fact f ON (f.route,f.subject_id)=(k.route,k.id)
      UNION
      SELECT k.route/16,r.recorded_transaction_id FROM requested k
      JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(k.route,k.id,1)
      UNION
      SELECT k.route/16,r.recorded_transaction_id
      FROM jsonb_to_recordset($5::jsonb) AS k(route int,id uuid,revision int)
      JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(k.route,k.id,k.revision)
    )
    SELECT CASE WHEN b.principal_kind='account' THEN b.principal_id::text END AS account,b.requested_by AS actor
    FROM origins o JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id)=(o.home,o.tx)
    UNION
    SELECT a.account_id::text,NULL FROM requested k
    JOIN semantic.account_agent_subject a ON (a.route,a.subject_id)=(k.route,k.id)
    UNION
    SELECT uploader_id::text,NULL FROM content.media WHERE (route,media_id)=($3,$4)`,
    values: [
      keys.map(({ route }) => route),
      keys.map(({ id }) => id),
      reference ? routeOf(reference.id) : null,
      reference?.id ?? null,
      JSON.stringify(revisions.map(({ id, revision }) => ({ route: routeOf(id), id, revision }))),
    ],
  });
  return [
    ...new Set([
      ...accounts,
      ...rows.flatMap(({ account, actor }) =>
        [account, actor?.split(':').at(-1)].filter((id): id is string => !!id && routeOf(id) !== null),
      ),
    ]),
  ];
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

async function persist(client: AccessClient, wake: Wake, lineage: string, payload: string | null, accounts: string[]) {
  const saved = await client.query({
    name: 'semantic_put_book_card_publication_v1',
    text: `INSERT INTO semantic.book_card_publication AS card
      (route,subject_id,lineage,source_epoch,source_position,published)
      VALUES($1,$2,$3,$4,$5,$6::jsonb)
      ON CONFLICT(route,subject_id) DO UPDATE
      SET lineage=EXCLUDED.lineage,source_epoch=EXCLUDED.source_epoch,source_position=EXCLUDED.source_position,
          published=EXCLUDED.published
      WHERE (card.lineage,card.source_epoch) IS DISTINCT FROM (EXCLUDED.lineage,EXCLUDED.source_epoch)
         OR card.source_position<EXCLUDED.source_position
      RETURNING subject_id`,
    values: [wake.route, wake.original, lineage, wake.epoch, wake.position, payload],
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

/** The managed delivery passes only the original event. Native bodies stay in Semantic. */
export function createBookCardPublicationEffect(
  runtime: Pick<CopyWorkListPresentationDependencies, 'pool' | 'access' | 'routeKey'>,
  evidence: CopyWorkSearchEvidencePort,
) {
  return {
    name: 'semantic_book_card_publication',
    types: [created, SUBJECT_REVISED, SUBJECT_MERGED, visibilityChanged],
    async run(event: CloudEvent) {
      if (event.type === SUBJECT_REVISED) {
        const kind = (event.data as { kind?: string } | null)?.kind;
        if (kind === 'propose' || kind === 'reject') return;
      }
      const wake = publicationWake(event);
      if (!wake) return;
      const deadline = deadlineFor(15_000);
      const { pool } = runtime;
      const deps = { ...runtime, deadline, actor: { kind: 'anonymous' as const }, coLocatedHomes: true as const };
      const observed = await withBoundedReadConnection(pool, deadline, (client) => currentWake(client, wake));
      if (!observed || observed.settled) return;
      const card = observed.visible
        ? await prepareBookCardPublication(deps, wake.original, options, evidence)
        : undefined;
      const payload = card ? JSON.stringify(card) : null;
      const candidate =
        card && payload && Buffer.byteLength(payload) <= 512_000
          ? openPublishedBookCards(deps, [wake.original], options, evidence, new Map([[wake.original, card]]))
          : undefined;
      if (observed.visible && !candidate) return;
      const check = await candidate?.prepare();
      await withBoundedCommandConnection(pool, deadline, async (client) => {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
        await client.query(
          'SELECT restore_generation FROM dbos.workflow_writer_fence_domain WHERE singleton FOR SHARE',
        );
        const current = await currentWake(client, wake, true);
        if (current && !current.settled && current.lineage === observed.lineage) {
          if (current.visible !== observed.visible || (card && current.lineage !== card.summaryInputs.basis.lineage))
            throw new Error('Book card source changed during publication');
          if (card && check && !(await check(client))) throw new Error('Book card inputs changed during publication');
          const accounts = card && check ? await publicationAccounts(client, card) : [];
          const active = await lockActivePublicationAccounts(client, accounts);
          await persist(client, wake, current.lineage, active && check ? payload : null, active ? accounts : []);
        }
        await client.query('COMMIT');
      });
    },
  };
}
