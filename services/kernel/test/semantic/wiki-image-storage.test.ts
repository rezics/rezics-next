import { expect, test } from 'bun:test';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createSharedSummaryCoverFixture } from './support/shared-summary-cover-fixture.ts';

test('a full Game pays for each current native image once across both Global slots', async () => {
  const f = await createSharedSummaryCoverFixture();
  try {
    const { id, media, source, candidate } = await f.seedCover(undefined, 'schema:VideoGame');
    const db = f.runtime.database.admin;
    const usage = async (image: string) =>
      (
        await db.query(
          `SELECT r.owner_kind,r.owner_id,b.resource_id,b.files,b.used_bytes,b.physical_bytes,b.contributor_id
           FROM content.file_binding b JOIN content.file_resource r USING(route,category,resource_id)
           WHERE b.route=$1 AND b.source='image' AND b.id=$2 AND b.category='wiki'`,
          [routeOf(id), image],
        )
      ).rows[0];
    const balances = async () =>
      (
        await db.query(
          'SELECT purpose,used_bytes,files FROM content.file_subject_balance WHERE subject_id=$1 ORDER BY purpose',
          [id],
        )
      ).rows;
    const original = await usage(media);
    expect(original).toMatchObject({ owner_kind: 'subject', owner_id: id, resource_id: media, files: 1 });
    expect(Number(original.used_bytes)).toBeGreaterThan(0);
    expect(Number(original.physical_bytes)).toBeGreaterThanOrEqual(Number(original.used_bytes));
    expect(original.contributor_id).not.toBeNull();
    const balance = (purpose: string) => ({ purpose, used_bytes: original.used_bytes, files: '1' });
    await db.query(
      `INSERT INTO content.file_subject_policy(subject_type,subject_id,limit_bytes,limits)
       SELECT subject_type,$1,$2,limits FROM content.file_subject_policy
       WHERE subject_type='schema:VideoGame' AND subject_id='00000000-0000-0000-0000-000000000000'`,
      [id, original.used_bytes],
    );
    await f.adopt(id, 'rezics:galleryImage', media, source);
    expect(await balances()).toEqual([balance('cover'), balance('total')]);
    await f.select(id, 'schema:image', []);
    expect(await balances()).toEqual([balance('screenshot'), balance('total')]);
    await f.select(id, 'schema:image', [{ candidate, rank: 'normal' }]);

    const provenance = f.source(undefined, 'cover');
    const nextMedia = await f.importCover(id, provenance);
    const next = await f.propose(id, 'schema:image', nextMedia, provenance);
    const path = `/v1/subjects/${id}`;
    const accept = await f.editorRequest(`${path}/candidates/${next}:accept`, {
      context: GLOBAL_CONTEXT,
      expected_head: null,
    });
    expect(accept.status).toBe(200);
    const replace = () =>
      f.editorRequest(`${path}:adopt`, {
        context: GLOBAL_CONTEXT,
        property: 'schema:image',
        mode: 'replace',
        selection: [{ candidate: next, rank: 'normal' }],
        expected_head: 3,
      });
    // The old image still has a gallery use. Rejecting a second file rolls back the slot and its role.
    expect((await replace()).status).toBe(413);
    expect(await usage(nextMedia)).toMatchObject({ owner_kind: 'staging', files: 0 });
    expect(await balances()).toEqual([balance('cover'), balance('total')]);
    await f.select(id, 'rezics:galleryImage', []);
    expect((await replace()).status).toBe(200);
    expect(await usage(media)).toEqual({ ...original, files: 0, used_bytes: '0', contributor_id: null });
    expect(await usage(nextMedia)).toEqual({ ...original, resource_id: nextMedia });

    const statement = `${path}/candidates/${next}`;
    const restore = () => f.editorRequest(`${statement}:restore`, { reason: 'Complaint resolved' });
    await f.takeDownSubject(id);
    expect(await balances()).toEqual([balance('cover'), balance('total')]);
    const takedown = await f.editorRequest(`${statement}:takedown`, {
      notice: { complaint: 'Rights complaint', received_at: new Date().toISOString() },
    });
    expect(takedown.status).toBe(200);
    expect(await balances()).toEqual([]);
    expect((await restore()).status).toBe(409);
    expect((await f.editorRequest(`${path}:restore`, { reason: 'Subject released' })).status).toBe(200);
    await db.query('UPDATE content.file_subject_policy SET limit_bytes=0 WHERE subject_id=$1', [id]);
    expect((await restore()).status).toBe(413);
    expect(await balances()).toEqual([]);
    await db.query('DELETE FROM content.file_subject_policy WHERE subject_id=$1', [id]);
    expect((await restore()).status).toBe(200);
    expect(await balances()).toEqual([balance('cover'), balance('total')]);
    await f.takeDownMedia(nextMedia);
    expect(await balances()).toEqual([]);
  } finally {
    await f.close();
  }
}, 180_000);
