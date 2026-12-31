import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import {
  checkDocument,
  CoreSnapshotSchema,
  fromPlainText,
  normalizeDocument,
  schemaForProfile,
  serializeDocument,
  type DocumentSnapshot,
} from '@rezics/document';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { manuscriptBlockChanges } from '../hosted-book.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';
import {
  checkedChange,
  checkedPage,
  checkedTag,
  conditional,
  cursor,
  digest,
  documentAddress,
  etag,
  hostedId,
  nullableId,
  pageQuery,
  requireReceipt,
  requireSelection,
  sameRoute,
  target,
  title,
  type DocumentTarget,
} from './studio-contract.ts';
import { studioOutlineTools } from './studio-outline.ts';
import { studioReleaseTools } from './studio-release.ts';

const maxBytes = 2 * 1024 * 1024;
const licence = t.String({ minLength: 1, maxLength: 128, pattern: '\\S' });
const subjectIds = t.Array(hostedId, { maxItems: 128, uniqueItems: true });
const metadata = { title, licence, subjectIds };
const assignedTitle = t.Object({ catalogueId: hostedId, title }, closed);
const discovery = t.Object(
  {
    catalogueId: hostedId,
    revisionId: hostedId,
    enabled: t.Boolean(),
    independent: t.Boolean(),
    title: t.Union([title, t.Null()]),
  },
  closed,
);
const privateTitle = t.Union([title, t.Literal('')]);
const savedRow = t.Object({ ...target.properties, title: privateTitle, updatedAt: t.String() }, closed);
const byline = t.Union([t.Null(), t.Object({ claimId: hostedId, subjectId: hostedId, label: title }, closed)]);
const content = t.Union([
  t.Object({ ...metadata, text: t.String({ maxLength: maxBytes }) }, closed),
  t.Object({ ...metadata, body: t.Unsafe<DocumentSnapshot>(CoreSnapshotSchema) }, closed),
]);
const offset = t.Optional(t.Integer({ minimum: 0, maximum: maxBytes }));
const edit = { ...documentAddress, expectedRevisionId: hostedId, key: id };
const revision = t.Object(
  { ...edit, titleFromRevisionId: t.Optional(hostedId), replaceErasedTitle: t.Optional(t.Literal(true)) },
  closed,
);
const paragraph = t.Object(
  {
    blockId: t.String({ minLength: 1, maxLength: 256 }),
    before: t.String({ maxLength: maxBytes }),
    after: t.String({ maxLength: maxBytes, pattern: '^[^\\r\\n]*$' }),
  },
  closed,
);
const patch = t.Object(
  {
    title: t.Optional(title),
    licence: t.Optional(licence),
    subjectIds: t.Optional(subjectIds),
    paragraphs: t.Optional(t.Array(paragraph, { minItems: 1, maxItems: 20 })),
  },
  { ...closed, minProperties: 1 },
);
const visibility = t.Union([t.Literal('draft'), t.Literal('published')]);
const receiptFields = (value: DocumentTarget) => ({
  catalogueId: value.catalogueId,
  documentId: value.documentId,
  revisionId: value.revisionId,
  sha256: value.sha256,
});

function validTitle(value: string) {
  return value.isWellFormed() && !value.includes('\0');
}

function bodyDigest(body: DocumentSnapshot) {
  const bytes = new TextEncoder().encode(serializeDocument(body));
  if (bytes.byteLength > maxBytes) throw new AgentError('The canonical Studio document exceeds 2 MiB.');
  return bytesToHex(sha256(bytes));
}

function draft(input: Static<typeof content>) {
  const { title, licence, subjectIds } = input;
  // A retried create or replacement must reproduce the same snapshot, even in another CLI process.
  let index = 0;
  if ('text' in input) {
    // Every canonical paragraph costs more than 32 bytes even without its text.
    // Reject a newline flood before expanding it to millions of nodes.
    const text = input.text.replace(/\r\n?/g, '\n');
    const bytes = new TextEncoder().encode(text).length;
    let minimum = bytes + 32;
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') minimum += 31;
    if (minimum > maxBytes) throw new AgentError('The canonical Studio document exceeds 2 MiB.');
  }
  const body = 'text' in input ? fromPlainText(input.text, 'blocks', () => 'paragraph-' + ++index) : input.body;
  if (!checkDocument(body)) throw new AgentError('Check the native document and its unique block IDs.');
  return { title, licence, subjectIds, body: normalizeDocument(body) };
}

async function readDocument(
  context: AgentContext,
  catalogueId: string,
  documentId: string,
  revisionId?: string,
  expectedSha256?: string,
) {
  const response = await context
    .kernel()
    .manuscripts({ catalogueId })
    .documents({ documentId })
    .get({
      query: revisionId ? { revisionId } : {},
    });
  const value = result(response);
  const opening = documentId === catalogueId;
  requireSelection(
    response.status === 200 &&
      value.authorId === context.account() &&
      sameRoute(value.authorId, catalogueId, documentId, value.revisionId, value.headRevisionId) &&
      Value.Check(privateTitle, value.title) &&
      Value.Check(licence, value.licence) &&
      Value.Check(subjectIds, value.subjectIds) &&
      (value.byline === undefined || (opening && Value.Check(byline, value.byline))) &&
      (value.accountLabel === undefined || (opening && typeof value.accountLabel === 'string')) &&
      value.catalogueId === catalogueId &&
      value.documentId === documentId &&
      value.revisionId === (revisionId ?? value.headRevisionId) &&
      (revisionId || new Headers(response.headers).get('etag') === JSON.stringify(value.headRevisionId)) &&
      (value.visibility === 'published'
        ? opening &&
          value.publishedRevisionId !== undefined &&
          sameRoute(catalogueId, value.publishedRevisionId) &&
          typeof value.openingChanged === 'boolean' &&
          (!value.openingChanged || value.publishedRevisionId !== value.headRevisionId)
        : value.visibility === 'draft' &&
          value.publishedRevisionId === undefined &&
          value.openingChanged === undefined) &&
      (expectedSha256 === undefined || value.sha256 === expectedSha256) &&
      checkDocument(value.body) &&
      bodyDigest(value.body) === value.sha256,
  );
  return {
    ...receiptFields(value),
    headRevisionId: value.headRevisionId,
    visibility: value.visibility,
    title: value.title,
    licence: value.licence,
    subjectIds: value.subjectIds,
    ...(opening && {
      publishedRevisionId: value.publishedRevisionId ?? null,
      openingChanged: value.openingChanged ?? null,
      byline: value.byline
        ? { subjectId: value.byline.subjectId, label: value.byline.label }
        : { label: value.accountLabel ?? null },
    }),
    body: normalizeDocument(value.body),
  };
}

type Saved = Awaited<ReturnType<typeof readDocument>>;

function compare(before: Saved, after: Saved, offset: number) {
  const schema = schemaForProfile('blocks');
  function excerpt(side: Saved, index: number | null) {
    if (index === null) return null;
    const block = side.body.doc.content![index]!;
    const text = schema.nodeFromJSON(block).textContent;
    const excerpt = text.slice(0, 256);
    return {
      index,
      blockId: block.attrs!.id,
      type: block.type,
      text: excerpt.isWellFormed() ? excerpt : excerpt.slice(0, -1),
      truncated: text.length > 256,
    };
  }
  type Excerpt = ReturnType<typeof excerpt>;
  const items: { before: Excerpt; after: Excerpt; edited: boolean; reordered: boolean }[] = [];
  let differences = 0;
  const counts = manuscriptBlockChanges(before.body, after.body, schema, (from, to, edited, reordered) => {
    if (differences++ < offset || items.length === 20) return;
    items.push({ before: excerpt(before, from), after: excerpt(after, to), edited, reordered });
  });
  requireSelection(offset <= differences);
  const details = ({ body, ...saved }: Saved) => ({
    ...saved,
    profile: body.profile,
    lang: body.doc.attrs?.lang ?? null,
  });
  return {
    before: details(before),
    after: details(after),
    ...counts,
    items,
    nextOffset: offset + items.length < differences ? offset + items.length : null,
  };
}

function patched(saved: Saved, changes: Static<typeof patch>) {
  const { body } = saved;
  const updates = new Map((changes.paragraphs ?? []).map((item) => [item.blockId, item]));
  if (updates.size !== (changes.paragraphs?.length ?? 0)) throw new AgentError('Choose each paragraph only once.');
  const content = body.doc.content!.map((node) => {
    const id = node.attrs?.id;
    const update = typeof id === 'string' ? updates.get(id) : undefined;
    if (!update) return node;
    updates.delete(update.blockId);
    const { content = [], ...block } = node;
    if (
      node.type !== 'paragraph' ||
      content.length > 1 ||
      content.some((leaf) => leaf.type !== 'text' || leaf.marks?.length) ||
      (content[0]?.text ?? '') !== update.before
    )
      throw new AgentError('Check the exact unformatted paragraph. Use a full native revision for rich text.');
    return update.after ? { ...block, content: [{ type: 'text', text: update.after }] } : block;
  });
  requireSelection(!updates.size);
  return {
    title: changes.title ?? saved.title,
    licence: changes.licence ?? saved.licence,
    subjectIds: changes.subjectIds ?? saved.subjectIds,
    body: normalizeDocument({ ...body, doc: { ...body.doc, content } }),
  };
}

function checkedReceipt(
  response: { status: number; data: DocumentTarget | null },
  expectedSha256: string,
  catalogueId?: string,
  documentId?: string,
  expectedRevisionId?: string,
) {
  const receipt = result(response);
  requireReceipt(
    response.status === (expectedRevisionId ? 200 : 201) &&
      Value.Check(target, receipt) &&
      sameRoute(receipt.catalogueId, receipt.documentId, receipt.revisionId) &&
      receipt.sha256 === expectedSha256 &&
      receipt.revisionId !== expectedRevisionId &&
      (catalogueId === undefined || receipt.catalogueId === catalogueId) &&
      (documentId
        ? receipt.documentId === documentId
        : (receipt.catalogueId === receipt.documentId) === (catalogueId === undefined)),
  );
  return receipt;
}

export function studioTools(context: AgentContext) {
  const owned = () => context.kernel().accounts({ accountId: context.account() }).hostedCatalogues;
  const book = (catalogueId: string) => context.kernel().manuscripts({ catalogueId });

  async function save(input: Static<typeof revision>, snapshot: ReturnType<typeof draft>) {
    const { catalogueId, documentId, expectedRevisionId, key, titleFromRevisionId, replaceErasedTitle } = input;
    if (documentId !== catalogueId && (titleFromRevisionId || replaceErasedTitle))
      throw new AgentError('Only a Book opening can restore an earlier title or replace an erased one.');
    const hash = bodyDigest(snapshot.body);
    const response = await book(catalogueId)
      .documents({ documentId })
      .put(
        {
          ...snapshot,
          ...(titleFromRevisionId && { titleFromRevisionId }),
          ...(replaceErasedTitle && { replaceErasedTitle }),
        },
        conditional(key, JSON.stringify(expectedRevisionId)),
      );
    return checkedReceipt(response, hash, catalogueId, documentId, expectedRevisionId);
  }

  return [
    tool(
      'studio_books',
      'With permission to browse the author’s works, list one page of original Books. Continue even after an empty page. For a known catalogueId use studio_book directly.',
      t.Object({ browseConfirmed: t.Literal(true), cursor }, closed),
      async ({ cursor }) => {
        const page = checkedPage(
          result(await owned().get({ query: { scope: 'same-home', ...pageQuery(cursor) } })),
          cursor,
        );
        requireSelection(page.viewer.accountId === context.account() && page.scope.kind === 'same-home');
        return { items: page.items.filter((item) => item.threadId === null), nextCursor: page.nextCursor };
      },
      { access: 'private', operations: ['own_hosted_catalogues.list'] },
    ),
    tool(
      'studio_book',
      'Inspect one owned manuscript. documentRevisionId selects the opening, headRevisionId the private outline, and publicationId the current release or null.',
      t.Object({ catalogueId: hostedId }, closed),
      async ({ catalogueId }) => {
        const { item, viewer } = result(await owned()({ id: catalogueId }).get());
        requireSelection(
          viewer.accountId === context.account() &&
            item.catalogueId === catalogueId &&
            item.threadId === null &&
            Value.Check(hostedId, item.headRevisionId) &&
            Value.Check(hostedId, item.documentRevisionId) &&
            Value.Check(nullableId, item.publicationId),
        );
        return item;
      },
      { access: 'private', operations: ['own_hosted_catalogues.get'] },
    ),
    tool(
      'studio_title',
      'As an assigned title editor, read only the private opening title. Use the Book ID from the editing link. Keep the quoted etag with this Book and viewer for studio_edit_title.',
      t.Object({ catalogueId: hostedId }, closed),
      async ({ catalogueId }) => {
        const response = await book(catalogueId).title.get();
        const row = result(response);
        // An assigned editor can live on a different route from the author.
        requireSelection(
          response.status === 200 &&
            Value.Check(assignedTitle, row) &&
            row.catalogueId === catalogueId &&
            validTitle(row.title),
        );
        return { ...row, etag: checkedTag(response.headers) };
      },
      { access: 'private', operations: ['manuscript.get_title'] },
    ),
    tool(
      'studio_edit_title',
      'As the assigned editor, replace just the reviewed draft title with the exact quoted etag from studio_title. Keep the original key, title and etag on retry. The revision receipt acknowledges this save. Read the current wording separately.',
      t.Object({ ...assignedTitle.properties, etag, key: id }, closed),
      async ({ catalogueId, title, etag, key }) => {
        if (!validTitle(title)) throw new AgentError('Provide a complete title without a null character.');
        // A newer title must not block replay. Kernel checks the original editor grant before receipt lookup.
        const response = await book(catalogueId).title.put({ title }, conditional(key, etag));
        return checkedChange(response, catalogueId);
      },
      { access: 'draft', operations: ['manuscript.edit_title'] },
      'replace',
    ),
    tool(
      'studio_discovery',
      'As the author, inspect full title lookup consent for the published opening. Optionally pin its revisionId. An enabled setting can have a withheld title and does not guarantee search results. This tool never changes discovery.',
      t.Object({ catalogueId: hostedId, revisionId: t.Optional(hostedId) }, closed),
      async ({ catalogueId, revisionId }) => {
        const response = await book(catalogueId).discovery.get();
        const row = result(response);
        requireSelection(
          response.status === 200 &&
            Value.Check(discovery, row) &&
            row.catalogueId === catalogueId &&
            sameRoute(catalogueId, row.revisionId) &&
            (revisionId === undefined || row.revisionId === revisionId) &&
            (row.title === null || validTitle(row.title)),
        );
        return { ...row, etag: checkedTag(response.headers) };
      },
      { access: 'private', operations: ['manuscript.get_discovery'] },
    ),
    tool(
      'studio_documents',
      'Page saved chapter heads in one Book, including unplaced drafts. Use documentId and revisionId to distinguish identical titles.',
      t.Object({ catalogueId: hostedId, cursor }, closed),
      async ({ catalogueId, cursor }) => {
        const page = checkedPage(result(await book(catalogueId).documents.get({ query: pageQuery(cursor) })), cursor);
        requireSelection(
          page.items.every(
            (row) =>
              Value.Check(savedRow, row) &&
              row.catalogueId === catalogueId &&
              row.documentId !== catalogueId &&
              sameRoute(catalogueId, row.documentId, row.revisionId),
          ),
        );
        return page;
      },
      { access: 'private', operations: ['manuscript.list_documents'] },
    ),
    tool(
      'studio_revisions',
      'Page the saved revisions of one document, newest first. Use the Book ID as documentId for the opening.',
      t.Object({ ...documentAddress, cursor }, closed),
      async ({ catalogueId, documentId, cursor }) => {
        const response = await book(catalogueId)
          .documents({ documentId })
          .revisions.get({ query: pageQuery(cursor) });
        const page = checkedPage(result(response), cursor);
        requireSelection(
          page.items.every(
            (row) =>
              Value.Check(savedRow, row) &&
              row.catalogueId === catalogueId &&
              row.documentId === documentId &&
              sameRoute(catalogueId, row.documentId, row.revisionId),
          ),
        );
        return page;
      },
      { access: 'private', operations: ['manuscript.list_revisions'] },
    ),
    tool(
      'studio_document',
      'Read up to 20 private blocks. Omit revisionId for the head. Pass revisionId and sha256 from a pin, and nextBlock as fromBlock to continue. Request full for one complete native snapshot including concealed material.',
      t.Object(
        {
          ...documentAddress,
          revisionId: t.Optional(hostedId),
          sha256: t.Optional(digest),
          fromBlock: offset,
          full: t.Optional(t.Literal(true)),
        },
        closed,
      ),
      async ({ catalogueId, documentId, revisionId, sha256, fromBlock = 0, full }) => {
        if ((fromBlock && (!revisionId || full)) || (sha256 && !revisionId))
          throw new AgentError('Use an exact revision for a continuation or digest. Omit fromBlock for a full read.');
        const saved = await readDocument(context, catalogueId, documentId, revisionId, sha256);
        if (full) return saved;
        const { body, ...selected } = saved;
        const content = body.doc.content!;
        requireSelection(fromBlock <= content.length);
        const blocks = content.slice(fromBlock, fromBlock + 20);
        return {
          ...selected,
          profile: body.profile,
          lang: body.doc.attrs?.lang ?? null,
          fromBlock,
          blocks,
          nextBlock: fromBlock + blocks.length < content.length ? fromBlock + blocks.length : null,
        };
      },
      { access: 'private', operations: ['manuscript.get_document'] },
    ),
    tool(
      'studio_diff',
      'Compare two exact saves of one document, including metadata, block identity, order and formatting. Page changes with nextOffset and inspect the indexed blocks for full wording.',
      t.Object({ ...documentAddress, beforeRevisionId: hostedId, afterRevisionId: hostedId, offset }, closed),
      async ({ catalogueId, documentId, beforeRevisionId, afterRevisionId, offset = 0 }) => {
        const before = await readDocument(context, catalogueId, documentId, beforeRevisionId);
        const after = await readDocument(context, catalogueId, documentId, afterRevisionId);
        return compare(before, after, offset);
      },
      { access: 'private', operations: ['manuscript.get_document'] },
    ),
    tool(
      'studio_create_book',
      'Create a private Book opening and empty outline under the account byline. Supply plain text or a complete native body with title, licence and Subject IDs.',
      t.Object({ key: id, content }, closed),
      async ({ key, content }) => {
        const snapshot = draft(content);
        const hash = bodyDigest(snapshot.body);
        return checkedReceipt(await context.kernel().manuscripts.post(snapshot, command(key)), hash);
      },
      { access: 'draft', operations: ['manuscript.create_book'] },
    ),
    tool(
      'studio_create_chapter',
      'Save one private chapter outside the outline. Keep its full receipt for review and placement.',
      t.Object({ catalogueId: hostedId, key: id, content }, closed),
      async ({ catalogueId, key, content }) => {
        const snapshot = draft(content);
        const hash = bodyDigest(snapshot.body);
        return checkedReceipt(await book(catalogueId).documents.post(snapshot, command(key)), hash, catalogueId);
      },
      { access: 'draft', operations: ['manuscript.create_document'] },
    ),
    tool(
      'studio_edit',
      'Edit private metadata or up to 20 exact plain paragraphs. Supply the reviewed document head, digest, block IDs and previous words. Other blocks, formatting, byline, outline and public selection stay intact.',
      t.Object({ ...edit, sha256: digest, changes: patch }, closed),
      async ({ changes, sha256, ...address }) => {
        const edits = structuredClone(changes);
        const saved = await readDocument(
          context,
          address.catalogueId,
          address.documentId,
          address.expectedRevisionId,
          sha256,
        );
        return save(address, patched(saved, edits));
      },
      { access: 'draft', operations: ['manuscript.get_document', 'manuscript.revise_document'] },
      'replace',
    ),
    tool(
      'studio_revise',
      'Replace the complete private draft at the reviewed document head. Plain text replaces all formatting. Keep a native body for rich content. The byline, outline and public text stay unchanged.',
      t.Object({ ...revision.properties, content, replaceConfirmed: t.Literal(true) }, closed),
      (input) => save(input, draft(input.content)),
      { access: 'draft', operations: ['manuscript.revise_document'] },
      'replace',
    ),
    tool(
      'studio_opening_visibility',
      'After separate explicit approval publish the exact reviewed opening or withdraw it and close Book access. This can affect earlier releases. Use the opening head and its body digest.',
      t.Object(
        {
          catalogueId: hostedId,
          expectedRevisionId: hostedId,
          expectedPublishedRevisionId: nullableId,
          sha256: digest,
          visibility,
          key: id,
          permissionConfirmed: t.Literal(true),
        },
        closed,
      ),
      async ({ catalogueId, expectedRevisionId, expectedPublishedRevisionId, sha256, visibility, key }) => {
        const saved = await readDocument(context, catalogueId, catalogueId, expectedRevisionId, sha256);
        // A later head must not block the original receipt. Kernel rejects a fresh stale If-Match.
        if (saved.headRevisionId === expectedRevisionId)
          requireSelection(saved.publishedRevisionId === expectedPublishedRevisionId);
        const response = await book(catalogueId).visibility.put(
          { visibility },
          conditional(key, JSON.stringify(expectedRevisionId)),
        );
        return checkedReceipt(response, sha256, catalogueId, catalogueId, expectedRevisionId);
      },
      { access: 'publish', operations: ['manuscript.get_document', 'manuscript.set_visibility'] },
    ),
    ...studioOutlineTools(context),
    ...studioReleaseTools(context),
  ];
}
