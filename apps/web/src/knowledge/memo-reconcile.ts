import { normalizeDocument, serializeDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import type { MemoOrganization } from './memo';

export type MemoDraft = MemoOrganization & { body: DocumentSnapshot };

function mapChecks(snapshot: DocumentSnapshot, change: (id: string, checked: boolean) => boolean) {
  const visit = (node: DocumentNode): DocumentNode => {
    let updated = node;
    if (node.type === 'taskItem') {
      const id = node.attrs?.id;
      const checked = node.attrs?.checked;
      if (typeof id !== 'string' || !id || typeof checked !== 'boolean') throw new Error('Unidentified task');
      const next = change(id, checked);
      if (next !== checked) updated = { ...node, attrs: { ...node.attrs, checked: next } };
    }
    if (!node.content) return updated;
    const children = node.content.map(visit);
    return children.some((child, i) => child !== node.content![i]) ? { ...updated, content: children } : updated;
  };
  const doc = visit(snapshot.doc);
  return doc === snapshot.doc ? snapshot : normalizeDocument({ ...snapshot, doc });
}

function reconcileBody(base: DocumentSnapshot, mine: DocumentSnapshot, saved: DocumentSnapshot) {
  if (base === mine) return saved;
  const original = serializeDocument(base);
  const local = serializeDocument(mine);
  const current = serializeDocument(saved);
  if (local === original || local === current) return saved;
  if (current === original) return mine;

  // The normalized snapshots have unique block IDs. Restoring only the old checkboxes
  // must reproduce every other byte, including nesting, wording, links and inline marks.
  const checks = new Map<string, boolean>();
  const changes = new Map<string, boolean>();
  try {
    mapChecks(base, (id, checked) => {
      checks.set(id, checked);
      return checked;
    });
    if (checks.size === 0) return;
    const beforeMine = mapChecks(mine, (id, checked) => {
      const previous = checks.get(id);
      if (previous !== checked) changes.set(id, checked);
      return previous ?? checked;
    });
    if (serializeDocument(beforeMine) !== original) return;
    const beforeSaved = mapChecks(saved, (id, checked) => checks.get(id) ?? checked);
    if (serializeDocument(beforeSaved) !== original) return;
    // Both sides changing a boolean from the same base agree. Keep the actual saved
    // snapshot when there is nothing left to write, including after a repeated save.
    return mapChecks(saved, (id, checked) => changes.get(id) ?? checked);
  } catch {
    return;
  }
}

function reconcileTags(base: string[], mine: string[], saved: string[]) {
  const index = (tags: string[]) => new Map(tags.map((tag) => [tag.toLowerCase(), tag]));
  const original = index(base);
  const local = index(mine);
  const current = index(saved);
  const result: string[] = [];
  // Keep the current order first, then append new local labels. A removal and a
  // spelling change to the same label need a choice, even if only one tag survives.
  for (const key of new Set([...current.keys(), ...local.keys()])) {
    const before = original.get(key);
    const left = local.get(key);
    const right = current.get(key);
    if (left !== before && right !== before && left !== right) return;
    const chosen = left === before ? right : left;
    if (chosen !== undefined) result.push(chosen);
  }
  if (result.length <= 12) return result;
}

/** Compare one memo against the last agreed version. A missing field needs an explicit choice. */
export function reconcileMemo(base: MemoDraft, draft: MemoDraft, saved: MemoDraft) {
  return {
    body: reconcileBody(base.body, draft.body, saved.body),
    pinned: draft.pinned === base.pinned ? saved.pinned : draft.pinned,
    tags: reconcileTags(base.tags, draft.tags, saved.tags),
  };
}
