import { fromPlainText, type DocumentSnapshot } from '@rezics/document';
import { noteTitle, parentPath, type FolderNote } from './folder-source';
import { writeReference, type ReferenceDraft } from './reference-model';
import type { KnowledgeDocumentReceipt } from './private-knowledge';

export type FolderStep = {
  path: string;
  title: string;
  parent: string;
  targets: string[];
  body: DocumentSnapshot;
  kind: 'folder' | 'note' | 'links';
};

// The server allocates IDs. Create parents and link targets before their dependents.
// Back edges get a child page so even cycles can use the unshared-only create command.
export function folderPlan(notes: FolderNote[], selected: Set<string>, linksTitle: string) {
  const index = new Map(notes.filter((n) => selected.has(n.path)).map((n) => [n.path, n]));
  const steps: FolderStep[] = [];
  const deferred: FolderStep[] = [];
  const visited = new Set<string>();
  const ready = new Set<string>();

  function folder(path: string) {
    if (!path || ready.has(path)) return;
    const parent = parentPath(path.slice(0, -1));
    folder(parent);
    const title = path.slice(parent.length);
    steps.push({ path, title, parent, targets: [], body: fromPlainText(path, 'blocks'), kind: 'folder' });
    ready.add(path);
  }

  function visit(note: FolderNote) {
    const { path, links, body } = note;
    if (visited.has(path)) return;
    visited.add(path);
    const parent = parentPath(path);
    folder(parent);
    const targets: string[] = [];
    const later: string[] = [];
    for (const target of new Set(links.map((link) => link.target))) {
      const destination = target && index.get(target);
      if (!destination) continue;
      visit(destination);
      (ready.has(destination.path) ? targets : later).push(destination.path);
    }
    steps.push({ path, parent, title: noteTitle(path), body, targets, kind: 'note' });
    ready.add(path);
    if (later.length)
      deferred.push({
        path: path + '/' + linksTitle,
        title: linksTitle,
        parent: path,
        targets: later,
        body: fromPlainText(path, 'blocks'),
        kind: 'links',
      });
  }
  for (const note of index.values()) visit(note);
  return [...steps, ...deferred];
}

export function folderDraft(step: FolderStep, saved: Map<string, KnowledgeDocumentReceipt>) {
  let draft: ReferenceDraft = { body: step.body, references: [] };
  for (const path of step.targets) {
    const documentId = saved.get(path)!.documentId;
    draft = writeReference(
      draft,
      {
        id: crypto.randomUUID(),
        role: 'uses',
        target: { kind: 'document', documentId },
      },
      path,
    );
  }
  return draft;
}
