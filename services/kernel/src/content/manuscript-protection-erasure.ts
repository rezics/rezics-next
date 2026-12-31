import { erasureEvent } from './account-erasure-event.ts';
import { retireDiscovery } from './manuscript-discovery-events.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import redact from './manuscript-redact-page.sql';
import type { Pool } from 'pg';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { deadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { purgeManuscriptEditor } from './access-port.ts';
import { disposeManuscriptTitleLocators } from './manuscript-title-erasure.ts';
import { disposeHostedTitles } from './account-erasure-authored-hosted.ts';
import { markAccountErasureFound } from './account-erasure-progress.ts';

type Page = { catalogueId: string; documentId: string; more: boolean };
const deadline = () => deadlineFor(120_000);

async function redactPage(tx: CommandTransaction, route: number, catalogueId: string, documentId: string) {
  const redacted = await tx.query<{ pins: number; revisions: number }>(
    redact.sql,
    nativeQueryValues(redact, { route, catalogue_id: catalogueId, document_id: documentId }),
  );
  const { pins, revisions } = redacted.rows[0]!;
  return { more: pins === 25 || revisions === 25, changed: pins > 0 || revisions > 0 };
}

/** One durable participant step. A continuation identifies the same terminal
 * document until all its private rows are gone. The native checkpoint pins
 * title work across a crash between the native commit and the progress write. */
export async function eraseManuscriptPage(pool: Pool, accountId: string, step: number, cursor: unknown) {
  const route = routeOf(accountId);
  if (route === null || (cursor !== null && (typeof cursor !== 'string' || routeOf(cursor) !== route)))
    throw new TypeError('Invalid manuscript erasure cursor');
  const { value } = await runCommand<Page | null>(
    pool,
    { maintenance: true, partition: partitionOf(route), deadline: deadline() },
    async (tx) => {
      const proof = await tx.query<{ page: (Page & { step: number }) | null }>(
        `SELECT p.manuscript_page AS page FROM content.account_erasure_progress p
         JOIN content.erasure_fence f USING (route,account_id)
         JOIN access.erasure e ON e.route=p.route AND e.account_id=p.account_id
           AND e.at=p.erased_at
         WHERE p.route=$1 AND p.account_id=$2 AND p.step=$3 AND p.phase='manuscripts'
           AND p.cursor IS NOT DISTINCT FROM $4::jsonb AND f.closed_at IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM access.erasure_acknowledgement a
             WHERE a.route=p.route AND a.account_id=p.account_id AND a.participant='content')
         FOR SHARE OF e,f FOR UPDATE OF p`,
        [route, accountId, step, cursor === null ? null : JSON.stringify(cursor)],
      );
      if (!proof.rowCount) throw new Error('Manuscript erasure requires a current fenced participant step');
      const replay = proof.rows[0]?.page;
      if (replay?.step === step) {
        const { catalogueId, documentId, more } = replay;
        return noEffect({ catalogueId, documentId, more });
      }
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
      if (catalogueId === documentId) await purgeManuscriptEditor(tx, { route, id: catalogueId });
      const { more } = await redactPage(tx, route, catalogueId, documentId);
      await markAccountErasureFound(tx, accountId, 'content');
      await tx.query(
        `UPDATE content.account_erasure_progress SET manuscript_page=$3::jsonb
         WHERE route=$1 AND account_id=$2 AND step=$4`,
        [route, accountId, JSON.stringify({ step, catalogueId, documentId, more }), step],
      );
      return {
        value: { catalogueId, documentId, more },
        events: [
          ...(catalogueId === documentId ? await retireDiscovery(tx, catalogueId) : []),
          erasureEvent(),
        ],
      };
    },
  );
  if (!value) return { found: 0, next: null };
  if (!value.more && value.catalogueId === value.documentId) {
    await disposeHostedTitles(pool, { catalogueId: value.catalogueId, authorAccountId: accountId }, deadline);
    await disposeManuscriptTitleLocators(pool, value.catalogueId, deadline);
  }
  return { found: 1, next: value.more ? value.documentId : null };
}
