import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { bundledRelease } from '@rezics/definitions/bundled';
import { IdempotencyConflictError } from '../../src/command/command.ts';
import { RevisionPreconditionError } from '../../src/content/commands.ts';
import { DocumentTooLargeError, InvalidDocumentError, MAX_DOCUMENT_BYTES } from '../../src/content/document.ts';
import type { HostedCommandDependencies } from '../../src/content/hosted-chapters-commands.ts';
import {
  createManuscriptBook,
  createManuscriptDocument,
  reviseManuscriptDocument,
  setManuscriptVisibility,
} from '../../src/content/manuscript-commands.ts';
import { restrictManuscript } from '../../src/content/manuscript-protection.ts';
import { ContentNotFoundError } from '../../src/content/reads.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { seedGovernanceAuthority } from './support/disclosure-fixtures.ts';
import { createNativeContentSystem, type NativeContentSystem } from './support/native-system.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(30_000);

let system: NativeContentSystem;
let deps: HostedCommandDependencies;
let author: NativeContentSystem['actors']['author']['actor'];
let route: number;

beforeAll(async () => {
  system = await createNativeContentSystem({ databaseUrl: process.env.DATABASE_URL! });
  deps = {
    pool: system.database.pool,
    access: system.access,
    routeKey: system.routeKey,
    tokens: system.tokenKeys,
    clock: () => new Date(),
  };
  author = system.actors.author.actor;
  route = routeOf(author.accountId)!;
}, 60_000);

afterAll(async () => system?.close());

function context(idempotencyKey = crypto.randomUUID()) {
  return { idempotencyKey, requestId: crypto.randomUUID(), deadline: Date.now() + 10_000 };
}

function input(title: string) {
  return { title, body: fromPlainText(`${title} body`), licence: 'MIT', subjectIds: [] as string[] };
}

async function counts() {
  const result = await deps.pool.query(`SELECT
    (SELECT count(*) FROM content.manuscript) AS documents,
    (SELECT count(*) FROM content.manuscript_revision) AS revisions,
    (SELECT count(*) FROM content.hosted_catalogue) AS books,
    (SELECT count(*) FROM content.hosted_structure_revision) AS structures,
    (SELECT count(*) FROM access.resource_role_grant WHERE grant_role='content.manuscript.owner') AS grants,
    (SELECT count(*) FROM core.outbox WHERE type LIKE 'com.rezics.content.manuscript.%') AS events,
    (SELECT count(*) FROM core.receipt WHERE command_kind LIKE 'content.manuscript.%') AS receipts`);
  return result.rows[0];
}

async function epoch() {
  const result = await deps.pool.query('SELECT epoch FROM core.publication_authority_epoch WHERE home_no=$1', [
    partitionOf(route),
  ]);
  return BigInt(result.rows[0].epoch);
}

test('a failed Book creation leaves no source, role, structure or receipt and the same key can retry', async () => {
  const original = input('Private opening');
  const key = crypto.randomUUID();
  const create = () => createManuscriptBook(deps, author, original, context(key));
  const before = await counts();
  const authority = await epoch();
  // Fail after the source, grants and initial structure, at the real outbox fence.
  await deps.pool.query(`CREATE FUNCTION public.reject_manuscript() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'manuscript commit fault'; END $$;
    CREATE TRIGGER reject_manuscript BEFORE INSERT ON core.outbox FOR EACH ROW
      WHEN (NEW.type='com.rezics.content.manuscript.changed.v1') EXECUTE FUNCTION public.reject_manuscript()`);
  try {
    await expect(create()).rejects.toThrow('manuscript commit fault');
  } finally {
    await deps.pool.query('DROP TRIGGER reject_manuscript ON core.outbox; DROP FUNCTION public.reject_manuscript()');
  }
  expect(await counts()).toEqual(before);
  expect(await epoch()).toBe(authority);

  const result = await create();
  const { catalogueId, documentId, revisionId, sha256 } = result.value;
  expect(Object.keys(result.value).sort()).toEqual(['catalogueId', 'documentId', 'revisionId', 'sha256']);
  expect(documentId).toBe(catalogueId);
  expect(routeOf(catalogueId)).toBe(route);
  expect(routeOf(revisionId)).toBe(route);
  expect(result.partition).toBe(partitionOf(route));
  expect(sha256).toBe(createHash('sha256').update(serializeDocument(original.body)).digest('hex'));
  expect(await epoch()).toBeGreaterThan(authority);
  const row = await deps.pool.query(
    `SELECT m.visibility,m.head_revision_id,m.author_account_id,c.thread_id,c.manuscript_id,c.publication_id,
            c.head_revision_id AS structure,s.recorded_transaction_id AS created,r.recorded_transaction_id AS saved,
            g.transaction_id AS granted
       FROM content.manuscript m JOIN content.hosted_catalogue c USING (route,catalogue_id)
       JOIN content.hosted_structure_revision s USING (route,catalogue_id)
       JOIN content.manuscript_revision r USING (route,catalogue_id,document_id)
       JOIN access.resource_role_grant g ON g.route=m.route AND g.resource_id=m.catalogue_id
         AND g.subject_id=m.author_account_id AND g.grant_role='content.manuscript.owner'
      WHERE m.route=$1 AND m.catalogue_id=$2 AND s.revision_id=c.head_revision_id`,
    [route, catalogueId],
  );
  expect(row.rows).toEqual([
    {
      visibility: 'draft',
      head_revision_id: revisionId,
      author_account_id: author.accountId,
      thread_id: null,
      manuscript_id: catalogueId,
      publication_id: null,
      structure: expect.any(String),
      created: result.transactionId,
      saved: result.transactionId,
      granted: result.transactionId,
    },
  ]);
  expect(row.rows[0].structure).not.toBe(revisionId);
  const committed = await counts();
  expect(await create()).toEqual({ ...result, replayed: true });
  await expect(
    createManuscriptBook(deps, author, { ...original, title: 'Changed' }, context(key)),
  ).rejects.toBeInstanceOf(IdempotencyConflictError);
  expect(await counts()).toEqual(committed);
});

test('private editing, discarding and withdrawal keep the reviewed opening separate from the working head', async () => {
  const opening = input('Foreword');
  const { value: book } = await createManuscriptBook(deps, author, opening, context());
  const id = book.catalogueId;
  const key = crypto.randomUUID();
  const publish = () => setManuscriptVisibility(deps, author, id, book.revisionId, 'published', context(key));
  const first = await publish();
  expect(first.value.revisionId).not.toBe(book.revisionId);
  expect(first.value.sha256).toBe(book.sha256);
  const updated = input('Corrected foreword');
  const edit = await reviseManuscriptDocument(deps, author, id, id, first.value.revisionId, updated, context());
  const discarded = await reviseManuscriptDocument(deps, author, id, id, edit.value.revisionId, opening, context());
  const selected = await deps.pool.query(
    'SELECT published_revision_id,copy_source_revision_id FROM content.manuscript WHERE route=$1 AND document_id=$2',
    [route, id],
  );
  expect(selected.rows).toEqual([
    { published_revision_id: first.value.revisionId, copy_source_revision_id: first.value.revisionId },
  ]);
  const before = await counts();
  await expect(
    setManuscriptVisibility(deps, author, id, edit.value.revisionId, 'published', context()),
  ).rejects.toBeInstanceOf(RevisionPreconditionError);
  await expect(
    setManuscriptVisibility(deps, author, id, first.value.revisionId, 'draft', context()),
  ).rejects.toBeInstanceOf(RevisionPreconditionError);
  expect(await counts()).toEqual(before);

  const draft = await setManuscriptVisibility(deps, author, id, discarded.value.revisionId, 'draft', context());
  expect(draft.value.revisionId).not.toBe(first.value.revisionId);
  expect(draft.value.sha256).toBe(book.sha256);
  const identical = await reviseManuscriptDocument(deps, author, id, id, draft.value.revisionId, opening, context());
  const withdrawal = await deps.pool.query(
    'SELECT copy_source_revision_id FROM content.manuscript WHERE route=$1 AND document_id=$2',
    [route, id],
  );
  expect(withdrawal.rows).toEqual([{ copy_source_revision_id: first.value.revisionId }]);
  const saved = await reviseManuscriptDocument(deps, author, id, id, identical.value.revisionId, updated, context());
  // A lost response to the original publish cannot republish the new private bytes.
  expect(await publish()).toEqual({ ...first, replayed: true });
  const current = await deps.pool.query(
    'SELECT visibility,head_revision_id,copy_source_revision_id FROM content.manuscript WHERE route=$1 AND document_id=$2',
    [route, id],
  );
  expect(current.rows).toEqual([
    { visibility: 'draft', head_revision_id: saved.value.revisionId, copy_source_revision_id: null },
  ]);
  const events = await deps.pool.query(
    `SELECT data FROM core.outbox WHERE subject=$1 AND type='com.rezics.content.manuscript.visibility.v1'
      ORDER BY position`,
    [id],
  );
  expect(events.rows).toEqual([
    {
      data: {
        catalogueId: id,
        revisionId: first.value.revisionId,
        previousPublishedRevisionId: null,
        visibility: 'published',
      },
    },
    {
      data: {
        catalogueId: id,
        revisionId: draft.value.revisionId,
        previousPublishedRevisionId: first.value.revisionId,
        visibility: 'draft',
      },
    },
  ]);
});

test('private opening copies keep receipts and changes without projecting draft Subjects', async () => {
  const original = { ...input('Original'), subjectIds: [newId(route ^ 16)] };
  const { value: book } = await createManuscriptBook(deps, author, original, context());
  const id = book.catalogueId;
  const visibility = (head: string, state: 'draft' | 'published', key = crypto.randomUUID()) =>
    setManuscriptVisibility(deps, author, id, head, state, context(key));
  const key = crypto.randomUUID();
  const copy = await visibility(book.revisionId, 'draft', key);
  expect(copy.value.revisionId).not.toBe(book.revisionId);
  expect(copy.value.sha256).toBe(book.sha256);
  const first = await visibility(copy.value.revisionId, 'published');
  const withdrawn = await visibility(first.value.revisionId, 'draft');
  const repeated = await visibility(withdrawn.value.revisionId, 'draft');
  const revised = { ...input('Revised'), subjectIds: [newId(route ^ 16)] };
  const edit = await reviseManuscriptDocument(deps, author, id, id, repeated.value.revisionId, revised, context());
  const privateCopy = await visibility(edit.value.revisionId, 'draft');
  const published = await visibility(privateCopy.value.revisionId, 'published');
  expect(await visibility(book.revisionId, 'draft', key)).toEqual({ ...copy, replayed: true });

  const changes = await deps.pool.query(
    `SELECT data->>'revisionId' AS revision FROM core.outbox
      WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.content.manuscript.changed.v1' ORDER BY position`,
    [partitionOf(route), id],
  );
  expect(changes.rows.map(({ revision }) => revision)).toEqual([
    book.revisionId,
    ...[copy, first, withdrawn, repeated, edit, privateCopy, published].map(({ value }) => value.revisionId),
  ]);
  // Even when consumed after republication, the withdrawal addresses the original Subjects.
  const notices = await deps.pool.query(
    `SELECT e.data, r.subject_ids FROM core.outbox e
       LEFT JOIN content.manuscript_revision r ON r.route=$3 AND r.catalogue_id=$2::uuid AND r.document_id=$2::uuid
         AND r.revision_id=(e.data->>'revisionId')::uuid
      WHERE e.partition_no=$1 AND e.subject=$2::text AND e.type='com.rezics.content.manuscript.visibility.v1'
      ORDER BY e.position`,
    [partitionOf(route), id, route],
  );
  expect(notices.rows).toEqual([
    {
      data: {
        catalogueId: id,
        revisionId: first.value.revisionId,
        previousPublishedRevisionId: null,
        visibility: 'published',
      },
      subject_ids: original.subjectIds,
    },
    {
      data: {
        catalogueId: id,
        revisionId: withdrawn.value.revisionId,
        previousPublishedRevisionId: first.value.revisionId,
        visibility: 'draft',
      },
      subject_ids: original.subjectIds,
    },
    {
      data: {
        catalogueId: id,
        revisionId: published.value.revisionId,
        previousPublishedRevisionId: null,
        visibility: 'published',
      },
      subject_ids: revised.subjectIds,
    },
  ]);
});

test('an unplaced chapter keeps its frozen bytes and its own head in a published Book', async () => {
  const { value: book } = await createManuscriptBook(deps, author, input('Opening'), context());
  const id = book.catalogueId;
  await setManuscriptVisibility(deps, author, id, book.revisionId, 'published', context());
  const original = input('Working title');
  const expected = structuredClone(original);
  const key = crypto.randomUUID();
  const observer = observeSql(deps.pool);
  try {
    const creating = createManuscriptDocument(deps, author, id, original, context(key));
    original.title = 'Late edit';
    original.subjectIds.push(newId(route));
    original.body = fromPlainText('Late bytes');
    const result = await creating;
    const { documentId, revisionId, sha256 } = result.value;
    expect(documentId).not.toBe(id);
    expect(routeOf(documentId)).toBe(route);
    const bytes = Buffer.from(serializeDocument(expected.body));
    expect(sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
    const save = (title: string) =>
      reviseManuscriptDocument(deps, author, id, documentId, revisionId, input(title), context());
    const saved = await save('Revised chapter');
    const secondKey = crypto.randomUUID();
    const another = input('Third revision');
    const revise = () =>
      reviseManuscriptDocument(deps, author, id, documentId, saved.value.revisionId, another, context(secondKey));
    const concurrent = await Promise.all([revise(), revise()]);
    expect(concurrent[0].value).toEqual(concurrent[1].value);
    expect(concurrent.map((outcome) => outcome.replayed).sort()).toEqual([false, true]);
    await expect(save('Stale chapter')).rejects.toBeInstanceOf(RevisionPreconditionError);
    expect(await createManuscriptDocument(deps, author, id, expected, context(key))).toEqual({
      ...result,
      replayed: true,
    });
    const observed = observer.records.map(({ statement }) => statement).join('\n');
    expect(observed).toContain('content.manuscript_revision');
    expect(observed).not.toMatch(/content\.(?:post|thread|board|reaction)(?:\b|_)/i);
    const rows = await deps.pool.query(
      `SELECT d.visibility,d.head_revision_id,r.title,r.body,r.subject_ids,c.publication_id,
              EXISTS (SELECT FROM content.hosted_occurrence o WHERE o.route=d.route AND o.catalogue_id=d.catalogue_id)
                AS placed
         FROM content.manuscript d JOIN content.manuscript_revision r USING (route,catalogue_id,document_id)
         JOIN content.hosted_catalogue c USING (route,catalogue_id)
        WHERE d.route=$1 AND d.document_id=$2 AND r.revision_id=$3`,
      [route, documentId, revisionId],
    );
    expect(rows.rows).toEqual([
      {
        visibility: 'draft',
        head_revision_id: concurrent[0].value.revisionId,
        title: expected.title,
        body: bytes,
        subject_ids: [],
        publication_id: null,
        placed: false,
      },
    ]);
    const other = await createManuscriptBook(deps, author, input('Another book'), context());
    await expect(
      reviseManuscriptDocument(
        deps,
        author,
        other.value.catalogueId,
        documentId,
        saved.value.revisionId,
        expected,
        context(),
      ),
    ).rejects.toBeInstanceOf(ContentNotFoundError);
  } finally {
    await observer.close();
  }
});

test('malformed drafts are refused and erased documents cannot replay, mutate or recover bytes', async () => {
  const { value: book } = await createManuscriptBook(deps, author, input('Draft'), context());
  const key = crypto.randomUUID();
  const chapter = input('Chapter');
  const create = () => createManuscriptDocument(deps, author, book.catalogueId, chapter, context(key));
  const before = await counts();
  const subject = newId(route);
  for (const invalid of [
    { title: ' ' },
    { title: String.fromCharCode(0xd800) },
    { title: 'a'.repeat(257) },
    { licence: 'not a licence' },
    { subjectIds: [subject, subject] },
    { subjectIds: Array.from({ length: 129 }, () => newId(route)) },
    { body: { ...chapter.body, doc: { ...chapter.body.doc, type: 'text' } } },
  ]) {
    await expect(
      createManuscriptDocument(deps, author, book.catalogueId, { ...chapter, ...invalid }, context(key)),
    ).rejects.toBeInstanceOf(InvalidDocumentError);
  }
  await expect(
    createManuscriptDocument(
      deps,
      author,
      book.catalogueId,
      {
        ...chapter,
        body: fromPlainText('a'.repeat(MAX_DOCUMENT_BYTES)),
      },
      context(key),
    ),
  ).rejects.toBeInstanceOf(DocumentTooLargeError);
  expect(await counts()).toEqual(before);
  const result = await create();
  const params = [route, result.value.documentId];
  const purge = () =>
    deps.pool.query(
      `UPDATE content.manuscript_revision SET availability='erased',title=NULL,body=NULL,body_sha256=NULL,character_count_v1=NULL,word_count_v1=NULL,
           licence=NULL,subject_ids='{}',media_ids='{}' WHERE route=$1 AND document_id=$2`,
      params,
    );
  await expect(purge()).rejects.toMatchObject({ code: '23514' });
  const authority = await epoch();
  await deps.pool.query(
    `UPDATE content.manuscript SET availability='erased',author_erased=true,security_revision=security_revision+1
      WHERE route=$1 AND document_id=$2`,
    params,
  );
  expect(await epoch()).toBeGreaterThan(authority);
  await expect(create()).rejects.toBeInstanceOf(ContentNotFoundError);
  expect((await purge()).rowCount).toBe(1);
  await expect(
    deps.pool.query(
      `UPDATE content.manuscript SET availability='available',security_revision=security_revision+1
      WHERE route=$1 AND document_id=$2`,
      params,
    ),
  ).rejects.toMatchObject({ code: '23514' });
  await expect(
    deps.pool.query('DELETE FROM content.manuscript_revision WHERE route=$1 AND document_id=$2', params),
  ).rejects.toMatchObject({ code: '23514' });
});

test('an exact hold blocks an old receipt and cannot be removed by a visibility round trip', async () => {
  const opening = input('Original');
  const { value: book } = await createManuscriptBook(deps, author, opening, context());
  const id = book.catalogueId;
  const first = await setManuscriptVisibility(deps, author, id, book.revisionId, 'published', context());
  const chapter = input('Held chapter');
  const key = crypto.randomUUID();
  const create = () => createManuscriptDocument(deps, author, id, chapter, context(key));
  const { value: original } = await create();
  await reviseManuscriptDocument(deps, author, id, original.documentId, original.revisionId, input('Later'), context());

  // Only the moderator needs a Global grant. The author already created and saved the Book.
  await bootstrapRelease(deps.pool, bundledRelease);
  const moderator = system.actors.moderator.actor;
  await seedGovernanceAuthority(deps.pool, 0, GLOBAL_CONTEXT, moderator.accountId, ['moderation:takedown']);
  await restrictManuscript(
    deps,
    moderator,
    { documentId: original.documentId, revisionId: original.revisionId, mode: 'hard', reason: 'Exact chapter' },
    context(),
  );
  await expect(create()).rejects.toBeInstanceOf(ContentNotFoundError);

  await restrictManuscript(
    deps,
    moderator,
    { documentId: id, revisionId: first.value.revisionId, mode: 'public', reason: 'Exact opening' },
    context(),
  );
  const correction = await reviseManuscriptDocument(
    deps,
    author,
    id,
    id,
    first.value.revisionId,
    input('Updated'),
    context(),
  );
  const discard = await reviseManuscriptDocument(deps, author, id, id, correction.value.revisionId, opening, context());
  await expect(
    setManuscriptVisibility(deps, author, id, discard.value.revisionId, 'published', context()),
  ).rejects.toBeInstanceOf(ContentNotFoundError);
  const draft = await setManuscriptVisibility(deps, author, id, discard.value.revisionId, 'draft', context());
  const copy = await setManuscriptVisibility(deps, author, id, draft.value.revisionId, 'draft', context());
  expect(copy.value.revisionId).not.toBe(draft.value.revisionId);
  await expect(
    setManuscriptVisibility(deps, author, id, copy.value.revisionId, 'published', context()),
  ).rejects.toBeInstanceOf(ContentNotFoundError);
});
