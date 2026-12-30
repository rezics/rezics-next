import { Client } from 'pg';
import { expect } from 'playwright/test';
import { partitionOf, routeOf } from '../../../../services/kernel/src/route/route.ts';
import type { KnowledgeDiscoveryDocument } from '../../src/knowledge/discovery';
import type { KnowledgeJourneyFixture, KnowledgeJourneyPublicDocument } from './knowledge-journey-fixture.ts';
import { currentNativeLifecycle } from './lifecycle.ts';

export async function publicContributions(fixture: KnowledgeJourneyFixture, limit = 20, cursor?: string) {
  const query = new URLSearchParams({ limit: String(limit) });
  if (cursor) query.set('cursor', cursor);
  const response = await fixture.stack.kernel(`/v1/subjects/${fixture.subject.id}/knowledgeDocuments?${query}`);
  expect(response.status, 'Anonymous Subject contributions').toBe(200);
  const page = (await response.json()) as {
    state: string;
    documents: KnowledgeDiscoveryDocument[];
    next: string | null;
  };
  expect(page.state).toBe('ready');
  return page;
}

/** The durable worker indexes selected publications asynchronously. A withdrawal must take effect without this wait. */
export async function waitForContributions(fixture: KnowledgeJourneyFixture, publications: string[]) {
  await expect
    .poll(async () => (await publicContributions(fixture)).documents.map((row) => row.publicationId), {
      timeout: 60_000,
      intervals: [250, 500, 1_000],
    })
    .toEqual(publications);
}

/** Hold only the effects checkpoint that the relay claims with SKIP LOCKED. Content and public reads stay live. */
export async function withKnowledgeIndexingPaused(
  fixture: KnowledgeJourneyFixture,
  selected: KnowledgeJourneyPublicDocument,
  withdrawAndRead: () => Promise<void>,
) {
  const route = routeOf(selected.documentId);
  if (route === null) throw new Error('Cannot locate the Knowledge publication home');
  const partition = partitionOf(route);
  const client = new Client({
    connectionString: fixture.stack.databaseUrl,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
    query_timeout: 6_000,
  });
  let closing: Promise<void> | undefined;
  const close = () => (closing ??= client.end());
  const release = currentNativeLifecycle()?.register({
    label: 'Knowledge publication relay pause',
    close,
    force: close,
  });
  try {
    await client.connect();
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const {
      rows: [before],
    } = await client.query<{ position: string }>(
      `SELECT h.position::text FROM core.partition h
       JOIN core.consumer_checkpoint c USING (partition_no)
       WHERE c.partition_no=$1 AND c.consumer='effects' FOR NO KEY UPDATE OF c`,
      [partition],
    );
    if (!before) throw new Error('The selected publication has no effects checkpoint');
    await withdrawAndRead();

    // Prove the stale nomination survived the read and the withdrawal has not reached Search.
    const {
      rows: [withdrawal],
    } = await client.query<{ position: string; event_seq: number }>(
      `SELECT o.position::text, o.event_seq FROM core.outbox o
       JOIN search.knowledge_discovery_association a
         ON a.subject_id=$3 AND a.document_id=$4 AND a.publication_id=$5
       WHERE o.partition_no=$1 AND o.position>$2 AND o.subject=a.document_id::text
         AND o.type='com.rezics.content.knowledge.publication.changed.v1'
         AND o.data->>'action'='withdrawn' AND o.data->>'publicationId'=a.publication_id::text
       ORDER BY o.position, o.event_seq LIMIT 1`,
      [partition, before.position, selected.subjectId, selected.documentId, selected.publicationId],
    );
    if (!withdrawal) throw new Error('Missing withdrawal event or stale Knowledge association');
    const delivery = async () => {
      const result = await client.query<{ state: string }>(
        `SELECT state FROM core.history_event_consumer
         WHERE partition_no=$1 AND position=$2 AND event_seq=$3 AND consumer='search_knowledge_publication'`,
        [partition, withdrawal.position, withdrawal.event_seq],
      );
      return result.rows[0]?.state;
    };
    expect(await delivery()).toBeUndefined();
    await client.query('ROLLBACK');
    await expect.poll(delivery, { timeout: 60_000, intervals: [250, 500, 1_000] }).toBe('completed');
  } finally {
    // Ending this isolated connection also rolls back the lock if the browser or an assertion failed.
    await close();
    release?.();
  }
}
