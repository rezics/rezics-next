import type {
  KnowledgeDiscoveryCandidate,
  KnowledgeDiscoverySource,
  KnowledgeDiscoverySummary,
} from '../content/index.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { decodeSearchCursor, encodeSearchCursor, type SearchCursorBinding, type SearchSortValue } from './cursor.ts';
import { SearchOperationError } from './operation-outcomes.ts';

export const KNOWLEDGE_DISCOVERY_PAGE_LIMIT = 20;
export const KNOWLEDGE_DISCOVERY_STEP_LIMIT = 128;

export type KnowledgeAssociation = KnowledgeDiscoveryCandidate & Readonly<{ sequence: string }>;
export type KnowledgeFrontier = Pick<KnowledgeDiscoveryCandidate, 'publishedAt' | 'documentId' | 'publicationId'>;
export type KnowledgeDiscoveryStore = Readonly<{
  /** Null means this index has not completed installation. Zero is a complete empty observation. */
  cut(subjectId: string, deadline?: number): Promise<string | null>;
  page(
    subjectId: string,
    after: KnowledgeFrontier | null,
    limit: number,
    deadline?: number,
  ): Promise<readonly KnowledgeAssociation[]>;
}>;
export type KnowledgeDiscoveryRequest = Readonly<{ limit?: number; cursor?: string }>;
export type KnowledgeDiscoveryPage =
  | Readonly<{
      state: 'ready';
      documents: readonly KnowledgeDiscoverySummary[];
      next: string | null;
    }>
  | Readonly<{ state: 'preparing'; next: string }>
  | Readonly<{ state: 'unavailable' }>;

function invalidCursor(): never {
  throw new SearchOperationError('invalid_request', { errors: [{ pointer: '/cursor', code: 'invalid_format' }] });
}
function restart(): never {
  throw new SearchOperationError('search_restart_required');
}

const cursorGeneration = 2;
type KnowledgePosition = Readonly<{
  through: string;
  after: KnowledgeFrontier | null;
  candidates: readonly KnowledgeDiscoveryCandidate[];
}>;

// The cut and last consumed key suffice for ready pages. A sparse step carries up to 19
// immutable nominations. Ten tuples per key fit the Search profile's per-key and total bounds.
function positionKeys(through: string, after: KnowledgeFrontier, candidates: readonly KnowledgeDiscoveryCandidate[]) {
  const keys = [through, after.publishedAt, after.documentId, after.publicationId];
  for (let i = 0; i < candidates.length; i += 10) {
    const tuples = candidates.slice(i, i + 10).map((c) => [c.publishedAt, c.documentId, c.publicationId, c.revisionId]);
    keys.push(JSON.stringify(tuples));
  }
  return keys;
}

function positionFromKeys(subjectId: string, limit: number, keys: readonly SearchSortValue[]): KnowledgePosition {
  const [through, publishedAt, documentId, publicationId, ...groups] = keys;
  if (
    typeof through !== 'string' ||
    !/^(0|[1-9]\d{0,18})$/.test(through) ||
    typeof publishedAt !== 'string' ||
    typeof documentId !== 'string' ||
    typeof publicationId !== 'string' ||
    groups.length > 2
  )
    invalidCursor();
  const candidates: KnowledgeDiscoveryCandidate[] = [];
  for (const group of groups) {
    if (typeof group !== 'string') invalidCursor();
    let tuples: unknown;
    try {
      tuples = JSON.parse(group);
    } catch {
      invalidCursor();
    }
    if (!Array.isArray(tuples) || tuples.length > 10 || candidates.length + tuples.length >= limit) invalidCursor();
    for (const tuple of tuples) {
      if (!Array.isArray(tuple) || tuple.length !== 4 || !tuple.every((v) => typeof v === 'string')) invalidCursor();
      candidates.push({
        subjectId,
        publishedAt: tuple[0]!,
        documentId: tuple[1]!,
        publicationId: tuple[2]!,
        revisionId: tuple[3]!,
      });
    }
  }
  return { through, after: { publishedAt, documentId, publicationId }, candidates };
}

/** A step never consumes its input cursor. Retrying a lost reply repeats only this window
 * against the same index cut, with fresh Content authority even for a completed page. */
export function createKnowledgeDiscovery(options: {
  store: KnowledgeDiscoveryStore;
  source?: KnowledgeDiscoverySource;
  tokens: KeyRing;
  now: () => number;
}) {
  const { store, source, tokens, now } = options;
  return async (
    subjectId: string,
    principal: 'anonymous' | `account:${string}`,
    request: KnowledgeDiscoveryRequest,
    context: Readonly<{ deadline: number }>,
  ): Promise<KnowledgeDiscoveryPage> => {
    if (!source) return { state: 'unavailable' };
    const subject = await source.subject(subjectId, context);
    if (subject === 'unavailable') return { state: 'unavailable' };
    // The HTTP caller performs ordinary Subject admission; a later loss of public disclosure restarts.
    if (subject !== 'available') restart();
    const limit = request.limit ?? KNOWLEDGE_DISCOVERY_PAGE_LIMIT;
    const binding: SearchCursorBinding = {
      operation: 'GET /v1/subjects/:id/knowledgeDocuments',
      request: { subjectId, limit },
      principal,
    };
    let position: KnowledgePosition;
    if (request.cursor) {
      const decoded = await decodeSearchCursor(tokens, binding, request.cursor, now());
      if (!decoded.ok) {
        if (decoded.reason === 'expired') restart();
        invalidCursor();
      }
      if (decoded.generation !== cursorGeneration) restart();
      position = positionFromKeys(subjectId, limit, decoded.after);
    } else {
      const through = await store.cut(subjectId, context.deadline);
      if (through === null) return { state: 'unavailable' };
      position = { through, after: null, candidates: [] };
    }

    const selected: KnowledgeDiscoveryCandidate[] = [];
    for (const candidate of position.candidates) {
      const current = await source.current(candidate, context);
      if (current.status === 'unavailable') return { state: 'unavailable' };
      if (current.value) selected.push(candidate);
    }
    // Rechecking nominations spends candidate budget. Post-cut inserts at old timestamps
    // also spend it: filtering on the cut in SQL could scan an unbounded suffix.
    const budget = KNOWLEDGE_DISCOVERY_STEP_LIMIT - position.candidates.length;
    const rows = await store.page(subjectId, position.after, budget + 1, context.deadline);
    const through = BigInt(position.through);
    let examined = 0;
    for (const candidate of rows) {
      if (examined === budget) break;
      examined++;
      if (BigInt(candidate.sequence) > through) continue;
      const current = await source.current(candidate, context);
      if (current.status === 'unavailable') return { state: 'unavailable' };
      if (current.value) selected.push(candidate);
      if (selected.length === limit) break;
    }

    // Disclosure can change while the page is being assembled.
    const documents: KnowledgeDiscoverySummary[] = [];
    for (const candidate of selected) {
      const current = await source.current(candidate, context);
      if (current.status === 'unavailable') return { state: 'unavailable' };
      if (current.value) documents.push(current.value);
    }
    const finalSubject = await source.subject(subjectId, context);
    if (finalSubject === 'unavailable') return { state: 'unavailable' };
    if (finalSubject !== 'available') restart();
    if (examined === rows.length) return { state: 'ready', documents, next: null };

    const ready = documents.length === limit;
    const after = positionKeys(position.through, rows[examined - 1]!, ready ? [] : documents);
    const next = await encodeSearchCursor(tokens, binding, { generation: cursorGeneration, after }, now());
    return ready ? { state: 'ready', documents, next } : { state: 'preparing', next };
  };
}
