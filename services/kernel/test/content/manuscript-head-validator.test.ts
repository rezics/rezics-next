import { expect, test } from 'bun:test';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import { routeOf } from '../../src/route/route.ts';
import { manuscript, withManuscriptJourney } from './support/manuscript-journey.ts';
import { nativeOperator } from './support/native-system.ts';

test('an opening cannot reuse a retained validator after publication or withdrawal', async () => {
  await withManuscriptJourney(async (f) => {
    const input = manuscript('The last ferry ran at midnight.');
    const book = await f.createBook(input);
    const { catalogueId, opening } = book;
    const route = routeOf(catalogueId)!;
    const { pool } = f.system.database;
    const visibility = `${book.privatePath}/visibility`;
    const ifMatch = await book.head(opening, input);
    const key = crypto.randomUUID();
    const publish = () =>
      f.request<HostedDocumentTarget>('PUT', visibility, { visibility: 'published' }, { ifMatch, key });
    const { value: published } = await publish();
    expect(published.revisionId).not.toBe(opening.revisionId);
    expect(published.sha256).toBe(opening.sha256);

    // Simulate a faulty writer that increments security_revision but selects an old, identical copy.
    const reuse = (revisionId: string, state: 'draft' | 'published') =>
      pool.query(
        `UPDATE content.manuscript
            SET head_revision_id=$3, visibility=$4, security_revision=security_revision+1
          WHERE route=$1 AND catalogue_id=$2 AND document_id=$2`,
        [route, catalogueId, revisionId, state],
      );
    await expect(reuse(opening.revisionId, 'draft')).rejects.toMatchObject({ code: '23514' });
    const withdrawn = await book.visibility(published, 'draft');
    expect(withdrawn.revisionId).not.toBe(opening.revisionId);
    expect(withdrawn.sha256).toBe(opening.sha256);
    await expect(reuse(published.revisionId, 'published')).rejects.toMatchObject({ code: '23514' });
    await expect(reuse(opening.revisionId, 'draft')).rejects.toMatchObject({ code: '23514' });

    // Only the original command key recovers the publication receipt. It must leave the new draft current.
    await f.request('PUT', visibility, { visibility: 'published' }, { ifMatch, status: 412 });
    expect((await publish()).value).toEqual(published);
    await book.head(withdrawn, input);
    const history = await pool.query<{ revision_id: string }>(
      'SELECT revision_id FROM content.manuscript_revision WHERE route=$1 AND catalogue_id=$2 AND document_id=$2',
      [route, catalogueId],
    );
    expect(history.rows.map((row) => row.revision_id).sort()).toEqual(
      [opening.revisionId, published.revisionId, withdrawn.revisionId].sort(),
    );

    // A moderation decision changes security and visibility while retaining the author's exact head.
    await f.post(
      `/v1/manuscript-documents/${catalogueId}:takeDown`,
      { reason: 'Opening under review', expectedRevisionId: withdrawn.revisionId },
      { as: nativeOperator(f.system) },
    );
    const held = await pool.query(
      'SELECT head_revision_id, visibility FROM content.manuscript WHERE route=$1 AND catalogue_id=$2 AND document_id=$2',
      [route, catalogueId],
    );
    expect(held.rows).toEqual([{ head_revision_id: withdrawn.revisionId, visibility: 'taken_down' }]);
  });
}, 180_000);
