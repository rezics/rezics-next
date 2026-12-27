import type { KnowledgeOutlineSnapshot } from './navigation-reading';

/** Filtering never opens a branch. Include paths to loaded matches and unfinished reads,
 * even inside collapsed branches. Clearing the query restores the original disclosures. */
export function outlineFilter(snapshot: KnowledgeOutlineSnapshot, query: string, locale: string) {
  const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase(locale);
  const term = fold(query.trim());
  if (!term) return null;

  const matches = new Set<string>();
  const paths = new Set<string>();
  function visit(parent: string | null) {
    const branch = snapshot.branches.get(parent);
    if (!branch) return false;
    let show = branch.next !== null || branch.state !== 'ready';
    for (const { placement } of branch.rows) {
      const id = placement.placementId;
      if (fold(placement.title).includes(term)) matches.add(id);
      if (visit(id)) paths.add(id);
      if (matches.has(id) || paths.has(id)) show = true;
    }
    return show;
  }
  visit(snapshot.root);
  return { matches, paths };
}
