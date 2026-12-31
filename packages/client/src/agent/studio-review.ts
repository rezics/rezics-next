import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { normalizeDocument, schemaForProfile, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { manuscriptBlockChanges } from '../hosted-book.ts';
import { AgentError, closed, id, result, tool, type AgentContext } from './runtime.ts';
import {
  digest,
  documentAddress,
  hostedId,
  licence,
  maxBytes,
  privateTitle,
  requireSelection,
  sameRoute,
  subjectIds,
  target,
  title,
  visibility,
  type DocumentTarget,
} from './studio-contract.ts';

const byline = t.Union([t.Null(), t.Object({ claimId: hostedId, subjectId: hostedId, label: title }, closed)]);
const fields = t.Object(
  {
    ...target.properties,
    authorId: hostedId,
    headRevisionId: hostedId,
    title: privateTitle,
    licence,
    subjectIds,
    visibility,
    publishedRevisionId: t.Optional(hostedId),
    openingChanged: t.Optional(t.Boolean()),
    byline: t.Optional(byline),
    accountLabel: t.Optional(t.String({ minLength: 1, maxLength: 512 })),
  },
  closed,
);

export function bodyDigest(body: DocumentSnapshot) {
  const bytes = new TextEncoder().encode(serializeDocument(body));
  if (bytes.byteLength > maxBytes) throw new AgentError('The canonical Studio document exceeds 2 MiB.');
  return bytesToHex(sha256(bytes));
}

function checkedFields(
  context: AgentContext,
  value: unknown,
  catalogueId: string,
  documentId: string,
  revisionId?: string,
  expectedSha256?: string,
) {
  const opening = documentId === catalogueId;
  requireSelection(
    Value.Check(fields, value) &&
      value.authorId === context.account() &&
      sameRoute(value.authorId, catalogueId, documentId, value.revisionId, value.headRevisionId) &&
      (opening || (value.byline === undefined && value.accountLabel === undefined)) &&
      value.catalogueId === catalogueId &&
      value.documentId === documentId &&
      value.revisionId === (revisionId ?? value.headRevisionId) &&
      (value.visibility === 'published'
        ? opening &&
          value.publishedRevisionId !== undefined &&
          sameRoute(catalogueId, value.publishedRevisionId) &&
          typeof value.openingChanged === 'boolean' &&
          (!value.openingChanged || value.publishedRevisionId !== value.headRevisionId)
        : value.publishedRevisionId === undefined && value.openingChanged === undefined) &&
      (expectedSha256 === undefined || value.sha256 === expectedSha256),
  );
  return {
    catalogueId,
    documentId,
    revisionId: value.revisionId,
    sha256: value.sha256,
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
  };
}

export async function readDocument(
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
    .get({ query: revisionId ? { revisionId } : {} });
  const value = result(response);
  requireSelection(response.status === 200 && typeof value === 'object' && 'body' in value);
  const { body: source, ...metadata } = value;
  const selected = checkedFields(context, metadata, catalogueId, documentId, revisionId, expectedSha256);
  requireSelection(revisionId || new Headers(response.headers).get('etag') === JSON.stringify(selected.headRevisionId));
  // Normalization validates the snapshot and freezes every block. Hash this same validated value once.
  let body: DocumentSnapshot;
  try {
    body = normalizeDocument(source);
  } catch {
    throw new AgentError('Studio could not validate the selected document.', {
      code: 'selection_changed',
      next: 'review_state',
    });
  }
  requireSelection(bodyDigest(body) === selected.sha256);
  return { ...selected, body };
}

export type Saved = Awaited<ReturnType<typeof readDocument>>;
type Pin = DocumentTarget & { body: DocumentSnapshot };

// Mutable disclosure (including an erased title or a changed account label) never survives in the visit.
function pin({ catalogueId, documentId, revisionId, sha256, body }: Saved): Pin {
  return { catalogueId, documentId, revisionId, sha256, body };
}

async function review(context: AgentContext, first: Pin, second?: Pin) {
  const { catalogueId, documentId, revisionId } = first;
  const response = await context
    .kernel()
    .manuscripts({ catalogueId })
    .documents({ documentId })
    .get({ query: { view: 'review', revisionId, ...(second && { compareRevisionId: second.revisionId }) } });
  const value = result(response);
  requireSelection(
    response.status === 200 &&
      typeof value === 'object' &&
      'items' in value &&
      !('body' in value) &&
      Array.isArray(value.items) &&
      value.items.length === (second ? 2 : 1),
  );
  const restore = (source: Pin, row: unknown): Saved => ({
    ...checkedFields(context, row, catalogueId, documentId, source.revisionId, source.sha256),
    body: source.body,
  });
  const before = restore(first, value.items[0]);
  const after = second && restore(second, value.items[1]);
  if (after)
    requireSelection(
      before.headRevisionId === after.headRevisionId &&
        before.visibility === after.visibility &&
        before.publishedRevisionId === after.publishedRevisionId &&
        before.openingChanged === after.openingChanged,
    );
  return { before, after };
}

function details({ body, ...saved }: Saved) {
  return { ...saved, profile: body.profile, lang: body.doc.attrs?.lang ?? null };
}

function compare(first: Pin, second: Pin) {
  const changes: { from: number | null; to: number | null; edited: boolean; reordered: boolean }[] = [];
  const counts = manuscriptBlockChanges(
    first.body,
    second.body,
    schemaForProfile('blocks'),
    (from, to, edited, reordered) => {
      changes.push({ from, to, edited, reordered });
    },
  );
  return { second, counts, changes };
}

type Comparison = ReturnType<typeof compare>;
const pageSize = 20;

function diffPage(before: Saved, after: Saved, { counts, changes }: Comparison, offset: number) {
  requireSelection(offset <= changes.length);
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
  const items = changes.slice(offset, offset + pageSize).map(({ from, to, edited, reordered }) => ({
    before: excerpt(before, from),
    after: excerpt(after, to),
    edited,
    reordered,
  }));
  return {
    before: details(before),
    after: details(after),
    ...counts,
    items,
    nextOffset: offset + items.length < changes.length ? offset + items.length : null,
  };
}

const offset = t.Optional(t.Integer({ minimum: 0, maximum: maxBytes }));
const visit = t.Optional(t.Union([id, t.Literal('start')]));
const idle = 15 * 60_000;
type Review = { first: Pin; comparison?: Comparison };
type Session = { current: (Review & { handle: string; expires: number }) | undefined };

function restart() {
  return new AgentError(
    'Use the returned visit in the same MCP or SDK session. To start again at a known position, pass the exact revisions and visit "start". A single CLI call cannot retain a visit.',
    { code: 'studio_restart_required', next: 'restart_selection' },
  );
}

// A discarded dispatcher and its private bodies can be collected before the timer fires.
function expire(ref: WeakRef<Session>) {
  const session = ref.deref();
  if (session) session.current = undefined;
}

function reviewSession(context: AgentContext, lifetime: 'session' | 'call') {
  const session: Session = { current: undefined };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  function drop() {
    clearTimeout(timer);
    session.current = undefined;
  }

  return async (
    token: string | undefined,
    position: number,
    read: (active?: Review) => Promise<{ output: object; keep: Review | undefined }>,
  ) => {
    if (pending) throw new AgentError('Wait for the current Studio page to finish.');
    if (session.current && Date.now() >= session.current.expires) drop();
    const continuing = token !== undefined && token !== 'start';
    const current = continuing ? session.current : undefined;
    if (continuing && (!current || token !== current.handle)) throw restart();
    if (position && token === undefined) throw restart();
    if (!current) drop();
    pending = true;
    try {
      const { output, keep } = await read(current);
      if (current && (current !== session.current || Date.now() >= current.expires)) throw restart();
      requireSelection(context.canAccess('private'));
      if (!keep) return { ...output, visit: null };
      // A one-request connection can deliver its final page but cannot retain a live visit.
      if (!context.allows('manuscript.get_document')) {
        drop();
        return { ...output, visit: null, continuation: 'Use a new connection to continue from this exact save.' };
      }
      if (lifetime === 'call')
        return { ...output, visit: null, continuation: 'Use one MCP or SDK session for a multi-page review.' };
      const handle = current?.handle ?? crypto.randomUUID();
      clearTimeout(timer);
      session.current = { ...keep, handle, expires: Date.now() + idle };
      timer = setTimeout(expire, idle, new WeakRef(session));
      timer.unref?.();
      return { ...output, visit: handle };
    } catch (error) {
      // A transport retry can only try the same live check again. Never fall back to an old disclosure.
      const retry = error instanceof AgentError && (error.cause?.kind === 'transport' || error.toJSON().retryable);
      if (!retry || !context.canAccess('private') || !context.allows('manuscript.get_document')) drop();
      throw error;
    } finally {
      pending = false;
    }
  };
}

export function studioReviewTools(context: AgentContext, lifetime: 'session' | 'call') {
  const page = reviewSession(context, lifetime);
  const policy = { access: 'private', operations: ['manuscript.get_document'] } as const;
  return [
    tool(
      'studio_document',
      'Read 20 private blocks or use full for one native snapshot including concealed material. Omit revisionId for the head. Continue in one MCP or SDK session with visit, revisionId, sha256 and nextBlock as fromBlock. A diff visit can open either side. Use visit "start" to reload an exact save at an index.',
      t.Object(
        {
          ...documentAddress,
          revisionId: t.Optional(hostedId),
          sha256: t.Optional(digest),
          fromBlock: offset,
          visit,
          full: t.Optional(t.Literal(true)),
        },
        closed,
      ),
      async ({ catalogueId, documentId, revisionId, sha256, fromBlock = 0, visit, full }) => {
        if ((full && (fromBlock || visit)) || (!revisionId && (fromBlock || sha256 || visit)))
          throw new AgentError(
            'Select an exact save for a visit, index or digest. Omit fromBlock and visit for a full read.',
          );
        if (full) return readDocument(context, catalogueId, documentId, revisionId, sha256);
        return page(visit, fromBlock, async (active) => {
          let saved: Saved;
          if (active) {
            const source = active.first.revisionId === revisionId ? active.first : active.comparison?.second;
            requireSelection(
              source &&
                source.catalogueId === catalogueId &&
                source.documentId === documentId &&
                source.revisionId === revisionId &&
                (!sha256 || source.sha256 === sha256),
            );
            saved = (await review(context, source)).before;
          } else {
            saved = await readDocument(context, catalogueId, documentId, revisionId, sha256);
          }
          const content = saved.body.doc.content!;
          requireSelection(fromBlock <= content.length);
          const blocks = content.slice(fromBlock, fromBlock + pageSize);
          const nextBlock = fromBlock + blocks.length < content.length ? fromBlock + blocks.length : null;
          return {
            output: { ...details(saved), fromBlock, blocks, nextBlock },
            keep: active ?? (content.length > pageSize ? { first: pin(saved) } : undefined),
          };
        });
      },
      policy,
    ),
    tool(
      'studio_diff',
      'Compare two exact saves, including metadata, block identity, order and formatting. Continue in one MCP or SDK session with the same pair, visit and nextOffset as offset. Pass visit to studio_document for full wording. Use visit "start" to rebuild at a known offset.',
      t.Object({ ...documentAddress, beforeRevisionId: hostedId, afterRevisionId: hostedId, offset, visit }, closed),
      async ({ catalogueId, documentId, beforeRevisionId, afterRevisionId, offset = 0, visit }) =>
        page(visit, offset, async (active) => {
          let first: Pin;
          let comparison: Comparison;
          if (active) {
            requireSelection(
              active.first.catalogueId === catalogueId &&
                active.first.documentId === documentId &&
                active.first.revisionId === beforeRevisionId &&
                active.comparison &&
                active.comparison.second.revisionId === afterRevisionId,
            );
            first = active.first;
            comparison = active.comparison;
          } else {
            first = pin(await readDocument(context, catalogueId, documentId, beforeRevisionId));
            const second =
              afterRevisionId === beforeRevisionId
                ? first
                : pin(await readDocument(context, catalogueId, documentId, afterRevisionId));
            comparison = compare(first, second);
          }
          // Even the first page closes both full reads with one fresh, all-or-nothing native selection.
          const { before, after } = await review(context, first, comparison.second);
          requireSelection(after);
          return { output: diffPage(before, after, comparison, offset), keep: { first, comparison } };
        }),
      policy,
    ),
  ];
}
