import type { MemoSummary } from '../../knowledge/memo';
import { isKnowledgeId } from '../../knowledge/private-knowledge';
import { isRecord } from './languages';

type Edge = { relationId: string; source: string; target: string; position: number };
type Position = { memoId: string; direction: 'incoming' | 'outgoing'; limit: number; before: number };
type Change = { add: string; expectedTargetVersionId: string } | { remove: string };

export function relationChange(input: Record<string, unknown>, source: string): Change | null {
  const { relation, expectedVersionId } = input;
  if (Object.keys(input).length !== 2 || !isKnowledgeId(expectedVersionId) || !isRecord(relation)) return null;
  const { add, expectedTargetVersionId, remove } = relation;
  const fields = Object.keys(relation).length;
  if (fields === 1 && isKnowledgeId(remove)) return { remove };
  if (fields === 2 && isKnowledgeId(add) && add !== source && isKnowledgeId(expectedTargetVersionId))
    return { add, expectedTargetVersionId };
  return null;
}

/** One account per story visit. Insertion order stands in for the Kernel's (created_at, relation_id) order. */
export class MemoRelations {
  private newest = 0;
  private readonly edges: Edge[] = [];
  private readonly cursors = new Map<string, Position>();

  add(source: string, target: string) {
    if (this.edges.some((edge) => edge.source === source && edge.target === target)) return false;
    this.edges.unshift({ source, target, relationId: crypto.randomUUID(), position: ++this.newest });
    return true;
  }

  remove(source: string, relationId: string) {
    const index = this.edges.findIndex((edge) => edge.source === source && edge.relationId === relationId);
    if (index < 0) return false;
    this.edges.splice(index, 1);
    return true;
  }

  search(input: Record<string, unknown>, active: (memoId: string) => MemoSummary | null) {
    const { relations, limit = 20, cursor } = input;
    const invalid = { status: 400, code: 'invalid_request' };
    if (
      Object.keys(input).some((key) => key !== 'relations' && key !== 'limit' && key !== 'cursor') ||
      !isRecord(relations) ||
      Object.keys(relations).length !== 2 ||
      typeof limit !== 'number' ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 50
    )
      return invalid;
    const { memoId, direction } = relations;
    if (!isKnowledgeId(memoId) || (direction !== 'outgoing' && direction !== 'incoming')) return invalid;
    let before = Infinity;
    if (cursor !== undefined) {
      const position = typeof cursor === 'string' && this.cursors.get(cursor);
      if (!position || position.memoId !== memoId || position.direction !== direction || position.limit !== limit)
        return { status: 400, code: 'invalid_cursor' };
      before = position.before;
    }
    const focal = active(memoId);
    if (!focal) return { status: 404, code: 'not_found' };

    // Page raw links first. A whole page of trashed sources still has a continuation.
    const incoming = direction === 'incoming';
    const page: Edge[] = [];
    let next: string | null = null;
    for (const edge of this.edges) {
      if (edge.position >= before || (incoming ? edge.target : edge.source) !== memoId) continue;
      if (page.length === limit) {
        next = crypto.randomUUID();
        this.cursors.set(next, { memoId, direction, limit, before: page[limit - 1]!.position });
        break;
      }
      page.push(edge);
    }
    const items = page.flatMap(({ source, target, relationId }) => {
      const memo = active(incoming ? source : target);
      return incoming && !memo ? [] : [{ relationId, memo }];
    });
    return {
      status: 200,
      items: [],
      examined: page.length,
      next,
      relations: { versionId: focal.versionId, items },
    };
  }
}
