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

export function memoTools(context: AgentContext) {
  const memos = () => context.kernel().accounts({ accountId: context.account() }).knowledge.memos;
  return [
    tool(
      'knowledge_memo_list',
      'List private memos newest first by originalCapturedAt when present, otherwise createdAt. Use state trashed for recoverable memos in deletion order. Continue with next as cursor and the same state.',
      t.Object({ state: t.Optional(t.Union([t.Literal('active'), t.Literal('trashed')])), cursor }, closed),
      async (query) => result(await memos().get({ query: { limit: 20, ...query } })),
      'private',
    ),
    tool(
      'knowledge_memo_search',
      'Search current private memos. Match q literally ignoring case and repeated whitespace. Combine exact tag, pin, tasks and capture dates. For checklists use open for unfinished, done for fully checked or any for either. Summaries with tasks include checklist.open and checklist.total. Dates use originalCapturedAt when present, otherwise createdAt. Supply UTC instants with milliseconds, from inclusive and until exclusive. Continue with next and unchanged filters even after an empty page. Only a null next ends coverage.',
      t.Object(
        {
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
      async (input) => result(await memos().$search.post(input)),
      'private',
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
      'private',
    ),
    tool(
      'knowledge_memo_history',
      'List saved private memo revisions newest first. Continue with next as cursor. Inspect one revision with knowledge_memo_read.',
      t.Object({ memoId: id, cursor }, closed),
      async ({ memoId, ...query }) => result(await memos()({ memoId }).history.get({ query: { limit: 20, ...query } })),
      'private',
    ),
    tool(
      'knowledge_memo_create',
      'Save one untitled owner-only memo from Markdown. Optionally pin it and add up to 12 distinct personal tags. No notebook or Subject is needed. Retry an uncertain write with its original key and input. After receipt, read the memo by ID.',
      t.Object({ key: id, markdown, ...organization }, closed),
      async ({ key, markdown, ...labels }) =>
        result(await memos().post({ body: memoText(markdown), ...labels }, command(key))),
      'draft',
    ),
    tool(
      'knowledge_memo_revise',
      'Use the reviewed current versionId. Replace the entire text only with confirmation. Link one original Subject ID or remove one zero-based slot including unavailable slots. Set pinned independently or replace all tags. Send [] to clear tags. Omitted fields are retained. Organization alone keeps the writing revision. Retry uncertain changes with identical input.',
      t.Object(
        {
          ...basis,
          ...organization,
          markdown: t.Optional(markdown),
          replaceConfirmed: t.Optional(t.Literal(true)),
          link: t.Optional(link),
        },
        closed,
      ),
      async (input) => {
        if (input.markdown !== undefined && !input.replaceConfirmed)
          throw new AgentError('Confirm replacing the entire memo text.');
        if (!input.markdown && !input.link && input.pinned === undefined && input.tags === undefined)
          throw new AgentError('Specify text, a Subject link change, pin status or tags.');
        return result(
          await memos()({ memoId: input.memoId }).put(
            {
              expectedVersionId: input.expectedVersionId,
              ...(input.markdown ? { body: memoText(input.markdown) } : {}),
              ...(input.link ? { link: input.link } : {}),
              ...(input.pinned === undefined ? {} : { pinned: input.pinned }),
              ...(input.tags === undefined ? {} : { tags: input.tags }),
            },
            command(input.key),
          ),
        );
      },
      'draft',
      'replace',
    ),
    tool(
      'knowledge_memo_trash',
      'Move one reviewed private memo to trash after confirmation. Use its current versionId. Recovery is available for 30 days.',
      t.Object({ ...basis, trashConfirmed: t.Literal(true) }, closed),
      async ({ key, memoId, expectedVersionId }) =>
        result(await memos()({ memoId }).$trash.post({ expectedVersionId }, command(key))),
      'discard',
    ),
    tool(
      'knowledge_memo_restore',
      'Restore one private memo with its versionId from the trash listing. Reopen the restored memo by ID.',
      t.Object(basis, closed),
      async ({ key, memoId, expectedVersionId }) =>
        result(await memos()({ memoId }).$restore.post({ expectedVersionId }, command(key))),
      'draft',
    ),
  ];
}
