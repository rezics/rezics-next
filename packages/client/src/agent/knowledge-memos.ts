import { parseDocument, serializeDocument } from '@rezics/document';
import { Type as t } from 'typebox';
import { memoText } from './knowledge-document.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';

const markdown = t.String({ pattern: '\\S', minLength: 1, maxLength: 2 * 1024 * 1024 });
const cursor = t.Optional(t.String({ minLength: 1, maxLength: 4096 }));
const topic = t.String({ minLength: 1, maxLength: 48 });
const organization = {
  pinned: t.Optional(t.Boolean()),
  tags: t.Optional(t.Array(topic, { maxItems: 12, uniqueItems: true })),
};
const instant = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$' });
const basis = { key: id, memoId: id, expectedVersionId: id };
const link = t.Union([
  t.Object({ add: id }, closed),
  t.Object({ remove: t.Integer({ minimum: 0, maximum: 15 }) }, closed),
]);
const relation = t.Union([
  t.Object({ add: id, expectedTargetVersionId: id }, closed),
  t.Object({ remove: id }, closed),
]);

export function memoTools(context: AgentContext) {
  const memos = () => context.kernel().accounts({ accountId: context.account() }).knowledge.memos;
  return [
    tool(
      'knowledge_memo_list',
      'List private memos newest first by originalCapturedAt when present, otherwise createdAt. Use state trashed for recoverable memos in deletion order. Continue with next as cursor and the same state.',
      t.Object({ state: t.Optional(t.Union([t.Literal('active'), t.Literal('trashed')])), cursor }, closed),
      async (query) => result(await memos().get({ query: { limit: 20, ...query } })),
      { access: 'private', operations: ['knowledge_memo.list'] },
    ),
    tool(
      'knowledge_memo_search',
      'Search current private memos. Match q literally ignoring case and repeated whitespace. Combine exact tag, pin, tasks and capture dates. For checklists use open for unfinished, done for fully checked or any for either. Summaries with tasks include checklist.open and checklist.total. Dates use originalCapturedAt when present, otherwise createdAt. Supply UTC instants with milliseconds, from inclusive and until exclusive. ' +
        'For private references send relations with memoId and direction, plus only limit and cursor. Read outgoing targets or incoming sources in relations.items and the selected version in relations.versionId. Continue with next as cursor and the same selection and limit even after an empty page. Only a null next ends coverage.',
      t.Object(
        {
          relations: t.Optional(
            t.Object({ memoId: id, direction: t.Union([t.Literal('outgoing'), t.Literal('incoming')]) }, closed),
          ),
          q: t.Optional(t.String({ minLength: 1, maxLength: 128 })),
          tag: t.Optional(topic),
          pinned: t.Optional(t.Boolean()),
          tasks: t.Optional(t.Union([t.Literal('open'), t.Literal('done'), t.Literal('any')])),
          from: t.Optional(instant),
          until: t.Optional(instant),
          order: t.Optional(t.Union([t.Literal('newest'), t.Literal('oldest')])),
          limit: t.Optional(t.Integer({ minimum: 1, maximum: 50 })),
          cursor,
        },
        closed,
      ),
      async (input) => {
        if (input.relations && Object.keys(input).some((key) => !['relations', 'limit', 'cursor'].includes(key)))
          throw new AgentError('Search memo references separately from other filters and ordering.');
        const page = result(await memos().$search.post(input));
        if (input.relations && (!('relations' in page) || !page.relations))
          throw new AgentError('Expected a private memo reference page.');
        return page;
      },
      { access: 'private', operations: ['knowledge_memo.search'] },
    ),
    tool(
      'knowledge_memo_read',
      'Read a private memo. Omit revisionId to review the current version before changes. Historical revisions are for inspection only. Null Subject slots are unavailable. Pins and tags always describe the current memo. A reviewed originalCapturedAt describes the source. createdAt and savedAt describe this copy and revision.',
      t.Object({ memoId: id, revisionId: t.Optional(id) }, closed),
      async ({ memoId, revisionId }) => {
        const detail = result(await memos()({ memoId }).get({ query: revisionId ? { revisionId } : {} }));
        if (detail.memoId !== memoId || (revisionId && detail.revisionId !== revisionId))
          throw new AgentError('Unexpected memo or revision.');
        const body = parseDocument(detail.body);
        const bytes = new TextEncoder().encode(serializeDocument(body));
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        if (
          body.profile !== 'text' ||
          bytes.length > 2 * 1024 * 1024 ||
          Array.from(new Uint8Array(digest), (part) => part.toString(16).padStart(2, '0')).join('') !== detail.sha256
        )
          throw new AgentError('Invalid private memo body.');
        return { ...detail, body };
      },
      { access: 'private', operations: ['knowledge_memo.read'] },
    ),
    tool(
      'knowledge_memo_history',
      'List saved private memo revisions newest first. Continue with next as cursor. Inspect one revision with knowledge_memo_read.',
      t.Object({ memoId: id, cursor }, closed),
      async ({ memoId, ...query }) => result(await memos()({ memoId }).history.get({ query: { limit: 20, ...query } })),
      { access: 'private', operations: ['knowledge_memo.history'] },
    ),
    tool(
      'knowledge_memo_create',
      'Save one untitled owner-only memo from Markdown. Optionally pin it and add up to 12 distinct personal tags. No notebook or Subject is needed. Retry an uncertain write with its original key and input. After receipt, read the memo by ID.',
      t.Object({ key: id, markdown, ...organization }, closed),
      async ({ key, markdown, ...labels }) =>
        result(await memos().post({ body: memoText(markdown), ...labels }, command(key))),
      { access: 'draft', operations: ['knowledge_memo.create'] },
    ),
    tool(
      'knowledge_memo_revise',
      'Use the reviewed current versionId. Replace the entire text only with confirmation. Use link to add an original Subject ID or remove a zero-based slot including unavailable slots. Set pinned independently or replace all tags. Send [] to clear tags. Omitted fields are retained. ' +
        'For one private memo reference, send only relation, relationConfirmed set to true after review, key, source memoId and expectedVersionId. Add the target memo ID with expectedTargetVersionId or remove the exact relationId. Organization and references keep the writing revision. Retry uncertain changes with identical input.',
      t.Object(
        {
          ...basis,
          ...organization,
          markdown: t.Optional(markdown),
          replaceConfirmed: t.Optional(t.Literal(true)),
          link: t.Optional(link),
          relation: t.Optional(relation),
          relationConfirmed: t.Optional(t.Literal(true)),
        },
        closed,
      ),
      async (input) => {
        if (input.markdown !== undefined && !input.replaceConfirmed)
          throw new AgentError('Confirm replacing the entire memo text.');
        const editing =
          input.markdown !== undefined ||
          input.link !== undefined ||
          input.pinned !== undefined ||
          input.tags !== undefined;
        if (input.relation || input.relationConfirmed) {
          if (!input.relation || !input.relationConfirmed)
            throw new AgentError('Specify and confirm one private memo reference change.');
          if (editing || input.replaceConfirmed)
            throw new AgentError('Change a private memo reference separately from other edits.');
          if ('add' in input.relation && input.relation.add === input.memoId)
            throw new AgentError('Choose a different memo as the target.');
        } else if (!editing)
          throw new AgentError('Specify text, a Subject link, pin status, tags or a memo reference.');
        const receipt = result(
          await memos()({ memoId: input.memoId }).put(
            {
              expectedVersionId: input.expectedVersionId,
              ...(input.markdown ? { body: memoText(input.markdown) } : {}),
              ...(input.link ? { link: input.link } : {}),
              ...(input.relation ? { relation: input.relation } : {}),
              ...(input.pinned === undefined ? {} : { pinned: input.pinned }),
              ...(input.tags === undefined ? {} : { tags: input.tags }),
            },
            command(input.key),
          ),
        );
        if (receipt.memoId !== input.memoId || !receipt.versionId || receipt.versionId === input.expectedVersionId)
          throw new AgentError('Memo change uncertain. Review the source before retrying with the same key and input.');
        return receipt;
      },
      { access: 'draft', operations: ['knowledge_memo.revise'] },
      'replace',
    ),
    tool(
      'knowledge_memo_trash',
      'Move one reviewed private memo to trash after confirmation. Use its current versionId. Recovery is available for 30 days.',
      t.Object({ ...basis, trashConfirmed: t.Literal(true) }, closed),
      async ({ key, memoId, expectedVersionId }) =>
        result(await memos()({ memoId }).$trash.post({ expectedVersionId }, command(key))),
      { access: 'discard', operations: ['knowledge_memo.trash'] },
    ),
    tool(
      'knowledge_memo_restore',
      'Restore one private memo with its versionId from the trash listing. Reopen the restored memo by ID.',
      t.Object(basis, closed),
      async ({ key, memoId, expectedVersionId }) =>
        result(await memos()({ memoId }).$restore.post({ expectedVersionId }, command(key))),
      { access: 'draft', operations: ['knowledge_memo.restore'] },
    ),
  ];
}
