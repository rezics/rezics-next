import { createHash } from 'node:crypto';
import { Value } from 'typebox/value';
import type { Effect } from '../events/effects.ts';
import { jsonParameter } from '../database/json.ts';
import { admitWorkEventEnvelope } from './core/index.ts';
import { MODERATION_EVENTS, type ModerationEventData } from './moderation-events.ts';
import sourceEvent from './read-outbox-event-index.sql';
import type { Pool } from 'pg';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { deadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { disposeHostedTitles } from './account-erasure-authored-hosted.ts';
import { markAccountErasureFound } from './account-erasure-progress.ts';
import { eraseManuscriptMediaPage } from './manuscript-media-erasure.ts';

type Page = { catalogueId: string; documentId: string; more: boolean };
const deadline = () => deadlineFor(120_000);

// Release only this opening's private conversion holds. A conversion can no
// longer attach after the opening has been tombstoned.
async function releaseInputs(tx: CommandTransaction, route: number, catalogueId: string) {
  const result = await tx.query(
    `WITH removed AS (
       DELETE FROM content.hosted_migration_input_reference h
       WHERE h.route=$1 AND h.catalogue_id=$2 AND h.input_id IN (
         SELECT input_id FROM content.hosted_migration_input_reference
         WHERE route=$1 AND catalogue_id=$2 ORDER BY input_id LIMIT 100
       ) RETURNING input_id
     ), released AS (
       UPDATE content.hosted_migration_input i
       SET state='source_erased',coverage_complete=false,updated_at=transaction_timestamp()
       FROM removed r WHERE i.route=$1 AND i.catalogue_id=$2 AND i.input_id=r.input_id
         AND i.state IN ('open','complete','incomplete')
     ) SELECT input_id FROM removed`,
    [route, catalogueId],
  );
  return result.rowCount ?? 0;
}

async function redactPage(tx: CommandTransaction, route: number, catalogueId: string, documentId: string) {
  const redacted = await tx.query(
    `UPDATE content.manuscript_revision r
         SET availability='erased',title=NULL,body=NULL,body_sha256=NULL,licence=NULL,subject_ids='{}',media_ids='{}'
         WHERE r.route=$1 AND r.catalogue_id=$2 AND r.document_id=$3 AND r.revision_id IN (
           SELECT revision_id FROM content.manuscript_revision
           WHERE route=$1 AND catalogue_id=$2 AND document_id=$3 AND availability='available'
           ORDER BY revision_id LIMIT 25
         )`,
    [route, catalogueId, documentId],
  );
  const released = catalogueId === documentId ? await releaseInputs(tx, route, catalogueId) : 0;
  return { more: redacted.rowCount === 25 || released === 100, changed: !!redacted.rowCount || released > 0 };
}

/** One durable participant step. A continuation identifies the same terminal
 * document until all its private rows are gone. The page receipt also pins
 * title work across a crash between the native commit and the progress write. */
export async function eraseManuscriptPage(pool: Pool, accountId: string, step: number, cursor: unknown) {
  const route = routeOf(accountId);
  if (route === null || (cursor !== null && (typeof cursor !== 'string' || routeOf(cursor) !== route)))
    throw new TypeError('Invalid manuscript erasure cursor');
  const { value } = await runCommand<Page | null>(
    pool,
    {
      maintenance: true,
      principal: { kind: 'account', id: accountId },
      partition: partitionOf(route),
      deadline: deadline(),
      receipt: {
        kind: 'content.account-erasure.manuscripts',
        key: `${accountId}:${step}`,
        digest: createHash('sha256').update(JSON.stringify(cursor)).digest(),
      },
    },
    async (tx) => {
      const proof = await tx.query(
        `SELECT 1 FROM content.account_erasure_progress p
         JOIN content.erasure_fence f USING (route,account_id)
         JOIN access.erasure e ON e.route=p.route AND e.account_id=p.account_id
           AND date_trunc('milliseconds',e.at)=p.erased_at
         WHERE p.route=$1 AND p.account_id=$2 AND p.step=$3 AND p.phase='manuscripts'
           AND p.cursor IS NOT DISTINCT FROM $4::jsonb AND f.closed_at IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM access.erasure_acknowledgement a
             WHERE a.route=p.route AND a.account_id=p.account_id AND a.participant='content')
         FOR SHARE OF e,f FOR UPDATE OF p`,
        [route, accountId, step, cursor === null ? null : JSON.stringify(cursor)],
      );
      if (!proof.rowCount) throw new Error('Manuscript erasure requires a current fenced participant step');
      const selected = await tx.query<{ catalogue_id: string; document_id: string }>(
        cursor === null
          ? `UPDATE content.manuscript m
             SET availability='erased',author_erased=true,security_revision=security_revision+1,
               updated_at=transaction_timestamp()
             WHERE m.route=$1 AND m.author_account_id=$2 AND (NOT m.author_erased OR m.availability<>'erased')
               AND m.document_id=(
                 SELECT document_id FROM content.manuscript
                 WHERE route=$1 AND author_account_id=$2 AND (NOT author_erased OR availability<>'erased')
                 ORDER BY catalogue_id,document_id LIMIT 1 FOR UPDATE
               ) RETURNING catalogue_id,document_id`
          : `SELECT catalogue_id,document_id FROM content.manuscript
             WHERE route=$1 AND author_account_id=$2 AND document_id=$3 AND author_erased AND availability='erased'
             FOR UPDATE`,
        cursor === null ? [route, accountId] : [route, accountId, cursor],
      );
      const doc = selected.rows[0];
      if (!doc) {
        if (cursor !== null) throw new Error('Missing terminal manuscript continuation');
        return noEffect(null);
      }
      const { catalogue_id: catalogueId, document_id: documentId } = doc;
      const { more } = await redactPage(tx, route, catalogueId, documentId);
      await markAccountErasureFound(tx, accountId, 'content');
      return {
        value: { catalogueId, documentId, more },
        events: [
          { type: 'com.rezics.content.manuscript.erased.v1', subject: documentId, data: { catalogueId, documentId } },
        ],
      };
    },
  );
  if (!value) return { found: 0, next: null };
  if (!value.more && value.catalogueId === value.documentId)
    await disposeHostedTitles(pool, { catalogueId: value.catalogueId, authorAccountId: accountId }, deadline);
  return { found: 1, next: value.more ? value.documentId : null };
}

const requested = 'com.rezics.content.manuscript.erasure-requested.v1';

/** Reverify the committed command once, then the exact terminal parent and
 * author under lock in every bounded transaction. Repeated delivery only
 * sees the remaining payload. A single chapter never starts a Book sweep. */
export function createManuscriptErasureEffect(pool: Pool): Effect {
  return {
    name: 'content_manuscript_erasure',
    types: [requested],
    async run(event) {
      if (event.type !== requested || !Value.Check(MODERATION_EVENTS[requested], event.data))
        throw new TypeError('Invalid manuscript erasure event');
      const { catalogueId, documentId } = event.data as ModerationEventData<typeof requested>;
      const source = admitWorkEventEnvelope(event);
      const route = routeOf(documentId);
      if (
        !source ||
        route === null ||
        routeOf(catalogueId) !== route ||
        event.subject !== documentId ||
        source.partition !== partitionOf(route)
      )
        throw new TypeError('Invalid manuscript erasure source');
      const partition = source.partition;
      const verified = await runCommand(pool, { maintenance: true, partition, deadline: deadline() }, async (tx) => {
        const rows = await sourceEvent.run(tx, {
          partition_no: partition,
          epoch: source.epoch,
          position: source.position,
          id: event.id,
          type: requested,
          subject: documentId,
          data: jsonParameter(event.data),
        });
        if (rows.length !== 1) throw new Error('Missing committed manuscript erasure event');
        const target = await tx.query<{ author_account_id: string }>(
          `SELECT author_account_id FROM content.manuscript
           WHERE route=$1 AND catalogue_id=$2 AND document_id=$3 AND availability='erased'`,
          [route, catalogueId, documentId],
        );
        if (!target.rows[0]) throw new Error('Missing terminal manuscript');
        return noEffect(target.rows[0].author_account_id);
      });
      const author = verified.value;
      let selected: string | null = documentId;
      while (selected !== null) {
        const current: string = selected;
        const page = await runCommand<string | null>(
          pool,
          { maintenance: true, partition, deadline: deadline() },
          async (tx) => {
            const target = await tx.query<{ availability: string }>(
              `SELECT d.availability FROM content.manuscript d
             JOIN content.manuscript root USING (route,catalogue_id,author_account_id)
             WHERE d.route=$1 AND d.catalogue_id=$2 AND d.author_account_id=$3 AND d.document_id=$4
               AND root.document_id=$5 AND root.availability='erased' AND ($4=$5 OR $5=$2)
             FOR UPDATE OF root,d`,
              [route, catalogueId, author, current, documentId],
            );
            if (!target.rows[0]) throw new Error('Manuscript erasure lost its terminal source');
            const terminal = target.rows[0].availability === 'erased';
            if (!terminal)
              await tx.query(
                `UPDATE content.manuscript SET availability='erased',security_revision=security_revision+1,
               updated_at=transaction_timestamp() WHERE route=$1 AND catalogue_id=$2 AND document_id=$3`,
                [route, catalogueId, current],
              );
            const result = await redactPage(tx, route, catalogueId, current);
            const media = await eraseManuscriptMediaPage(tx, route, catalogueId, current);
            let next: string | null = result.more || media.more ? current : null;
            if (!next && documentId === catalogueId) {
              const { rows } = await tx.query<{ document_id: string }>(
                `SELECT document_id FROM content.manuscript
               WHERE route=$1 AND catalogue_id=$2 AND author_account_id=$3 AND document_id<>$2
                 AND document_id > $4 ORDER BY document_id LIMIT 1`,
                [
                  route,
                  catalogueId,
                  author,
                  current === catalogueId ? '00000000-0000-0000-0000-000000000000' : current,
                ],
              );
              next = rows[0]?.document_id ?? null;
            }
            if (terminal && !result.changed && !media.events.length) return noEffect(next);
            return {
              value: next,
              events: [
                {
                  type: 'com.rezics.content.manuscript.erased.v1',
                  subject: current,
                  data: { catalogueId, documentId: current },
                },
                ...media.events,
              ],
            };
          },
        );
        selected = page.value;
      }
      if (catalogueId === documentId)
        await disposeHostedTitles(pool, { catalogueId, authorAccountId: author }, deadline);
    },
  };
}
