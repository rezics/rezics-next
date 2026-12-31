import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { RevisionPreconditionError } from '../../src/content/commands.ts';
import {
  createManuscriptBook,
  reviseManuscriptDocument,
  setManuscriptVisibility,
} from '../../src/content/manuscript-commands.ts';
import { readManuscriptDocument, reviewManuscriptDocument } from '../../src/content/manuscript-reads.ts';
import { readManuscriptTitle, writeManuscriptEdit } from '../../src/content/manuscript-editor.ts';
import { eraseManuscriptTitlePage } from '../../src/content/manuscript-title-erasure.ts';
import { routeOf } from '../../src/route/route.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { createNativeContentSystem } from './support/native-system.ts';

function context() {
  return { idempotencyKey: crypto.randomUUID(), requestId: crypto.randomUUID(), deadline: Date.now() + 10_000 };
}

test('erasing an editor clears inherited private titles and keeps the author’s text and selected public title', async () => {
  const system = await createNativeContentSystem({ databaseUrl: process.env.DATABASE_URL! });
  try {
    const { pool } = system.database;
    const deps = {
      pool,
      access: system.access,
      routeKey: system.routeKey,
      tokens: system.tokenKeys,
      clock: () => new Date(),
    };
    const author = system.actors.author.actor;
    const runtime = accountDeletionRuntime(system);
    const person = await runtime.person();
    const editor = await system.access.authenticate(person.bearer, { pool, deadline: context().deadline });
    if (editor.kind !== 'account') throw new Error('Expected the signed-in editor');
    const opening = { title: 'The ferry', body: fromPlainText('Preface'), licence: 'MIT', subjectIds: [] };
    const { value: book } = await createManuscriptBook(deps, author, opening, context());
    const id = book.catalogueId;
    const management = await readManuscriptTitle(deps, author, id, context().deadline, true);
    await writeManuscriptEdit(
      deps,
      author,
      id,
      management.etag,
      'title',
      { recipient: { kind: 'account', id: person.accountId } },
      context(),
    );
    const edit = async (title: string) => {
      const { etag } = await readManuscriptTitle(deps, editor, id, context().deadline, false);
      const result = await writeManuscriptEdit(deps, editor, id, etag, 'title', { title }, context());
      return result.value.revisionId!;
    };
    const released = 'The last ferry';
    const { value: published } = await setManuscriptVisibility(
      deps,
      author,
      id,
      await edit(released),
      'published',
      context(),
    );
    const privateTitle = 'The ferryman’s secret';
    const edited = await edit(privateTitle);
    const read = async (revision?: string) =>
      (await readManuscriptDocument(deps, id, id, revision, { actor: author, deadline: context().deadline })).value;
    let draft = await read();
    expect(draft.title).toBe(privateTitle);

    // The title origin survives ordinary body edits and a full disposal page.
    for (let i = 0; i < 24; i++) {
      const input = { ...opening, title: draft.title, body: fromPlainText('Private chapter notes ' + i) };
      await reviseManuscriptDocument(deps, author, id, id, draft.headRevisionId, input, context());
      draft = await read();
    }
    const stale = { ...opening, title: draft.title, body: draft.body };
    const save = (input: Parameters<typeof reviseManuscriptDocument>[5]) =>
      reviseManuscriptDocument(deps, author, id, id, draft.headRevisionId, input, context());
    const route = routeOf(person.accountId)!;
    const copies = async () => {
      const { rows } = await pool.query<{ copies: number }>(
        `SELECT count(*)::integer AS copies FROM content.manuscript_revision
         WHERE route=$1 AND catalogue_id=$2 AND title_editor_id=$3`,
        [routeOf(id), id, person.accountId],
      );
      return rows[0]!.copies;
    };
    expect(await copies()).toBe(27);
    await expect(eraseManuscriptTitlePage(pool, person.accountId, 1)).rejects.toThrow('current terminal editor step');
    await deletePersona({ version: 1, pool, auth: runtime.auth }, person);

    // Disclosure closes at confirmation, before the Content worker reaches the Book.
    expect(await read()).toMatchObject({ title: '', body: draft.body });
    expect((await read(edited)).title).toBe('');
    expect((await read(published.revisionId)).title).toBe(released);
    const review = await reviewManuscriptDocument(deps, id, id, edited, published.revisionId, {
      actor: author,
      deadline: context().deadline,
    });
    expect(review.value.map(({ revisionId, title }) => [revisionId, title])).toEqual([
      [edited, ''],
      [published.revisionId, released],
    ]);
    await expect(save(stale)).rejects.toBeInstanceOf(RevisionPreconditionError);

    // Enter the participant at the exact manuscript step after the preceding phases.
    await pool.query(
      `INSERT INTO content.erasure_fence(route,account_id,closed_at) VALUES ($1,$2,now())
       ON CONFLICT (route,account_id) DO UPDATE SET closed_at=now()`,
      [route, person.accountId],
    );
    await pool.query(
      `INSERT INTO content.account_erasure_progress(route,account_id,phase,step,erased_at)
       VALUES ($1,$2,'manuscripts',1,(SELECT at FROM access.erasure WHERE route=$1 AND account_id=$2))`,
      [route, person.accountId],
    );
    for (let step = 1; step <= 3; step++) {
      const page = await eraseManuscriptTitlePage(pool, person.accountId, step);
      expect(page).toEqual({ more: step < 3, pending: false });
      expect(await copies()).toBe(step === 1 ? 2 : 0);
      await pool.query('UPDATE content.account_erasure_progress SET step=step+1 WHERE route=$1 AND account_id=$2', [
        route,
        person.accountId,
      ]);
    }
    const stored = await pool.query(
      `SELECT revision_id,title FROM content.manuscript_revision
       WHERE route=$1 AND catalogue_id=$2 AND title<>'' AND revision_id<>$3`,
      [routeOf(id), id, book.revisionId],
    );
    expect(stored.rows).toEqual([{ revision_id: published.revisionId, title: released }]);
    await expect(save(stale)).rejects.toBeInstanceOf(RevisionPreconditionError);
    await save({ ...stale, title: 'Crossing at dawn', replaceErasedTitle: true });
    expect(await read()).toMatchObject({
      title: 'Crossing at dawn',
      body: draft.body,
      authorId: author.accountId,
      publishedRevisionId: published.revisionId,
    });
  } finally {
    await system.close();
  }
}, 180_000);
