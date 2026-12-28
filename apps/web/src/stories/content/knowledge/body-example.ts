import { findSnapshotPassages } from '@rezics/editor';
import { admitBodyPage, type BodyRow } from '../../../knowledge/body-read';
import { admitKnowledgeOutline } from '../../../knowledge/navigation';
import type { KnowledgeNavigationOperations } from '../../../knowledge/navigation-page';
import type { KnowledgePrivateHead } from '../../../knowledge/private-knowledge';
import { admitTitlePage } from '../../../knowledge/title-read';
import { knowledgeBody } from './knowledge-document-fixtures';

const id = (index: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(index).padStart(12, '0');
export type BodyScenario = 'findCitation' | 'citationTitles' | 'pageText' | 'pageTextDenied' | 'pageTextMoved';

/** A closed archive, twenty roots and 600 leaves. The first hit changes before opening. */
export function bodyExample(
  scenario: BodyScenario,
  heads: Map<string, KnowledgePrivateHead>,
  base: KnowledgePrivateHead,
  structureRevisionId: string,
) {
  heads.clear();
  const { notebookId } = base;
  const log = Array.from(
    { length: 28 },
    (_, index) =>
      'Round ' + (index + 1) + '. Walk both platforms with the duty officer and record any damage to the railings.',
  ).join('\n');
  const rows = Array.from({ length: 620 }, (_, index) => {
    const root = index < 20;
    const parent = Math.floor((index - 20) / 30);
    const documentId = id(1000 + index);
    const title = root ? 'Season ' + (index + 1) : 'Shift report';
    const instruction =
      index === 520
        ? 'South pier · Winter archive. Leave the brass key with the night porter until March.'
        : index === (scenario === 'findCitation' || scenario === 'citationTitles' ? 531 : 521)
          ? 'North pier · Summer service. Leave the brass key with the crossing supervisor before the tide turns.'
          : index === 603
            ? 'Museum store. Leave the brass key in the display cabinet.'
            : null;
    const body = knowledgeBody(
      instruction
        ? log + '\n' + instruction + '\n' + log
        : root
          ? 'Daily rounds and exceptions.'
          : 'Round ' + (index - 19) + '. No repairs needed.',
    );
    heads.set(documentId, { ...base, documentId, title, revisionId: id(2000 + index), body });
    return {
      title,
      documentId,
      placementId: id(3000 + index),
      position: String(index + 1),
      parentPlacementId: root ? null : id(3000 + parent),
      ancestors: root ? [] : ['Season ' + (parent + 1)],
    };
  });
  let interrupted = false;
  let changed = false;
  const findBodies: NonNullable<KnowledgeNavigationOperations['findBodies']> = async (request, signal) => {
    await new Promise((resolve) => setTimeout(resolve, request.cursor === '64' ? 850 : 90));
    signal.throwIfAborted();
    const start = Number(request.cursor);
    if (start && scenario === 'pageTextDenied') return { state: 'denied' };
    if (start === 128 && !interrupted) {
      interrupted = true;
      return { state: scenario === 'pageTextMoved' ? 'changed' : 'unavailable' };
    }
    const items: BodyRow[] = [];
    let index = start;
    while (index < Math.min(rows.length, start + 64) && items.length < 12) {
      const { documentId } = rows[index++]!;
      const { body, revisionId, title } = heads.get(documentId)!;
      const hit = findSnapshotPassages(body, request.q, 0, 1).passages[0];
      if (hit) items.push({ documentId, revisionId, title, before: hit.before, text: hit.text, after: hit.after });
    }
    return admitBodyPage(
      200,
      {
        notebookId,
        structureRevisionId,
        items,
        examined: index - start,
        next: index < rows.length ? String(index) : null,
      },
      notebookId,
      request,
    );
  };
  const findTitles: NonNullable<KnowledgeNavigationOperations['findTitles']> = async (request) => {
    const start = Number(request.cursor);
    const matches = rows
      .filter((row) => row.title.toLowerCase().startsWith(request.titlePrefix.toLowerCase()))
      .sort((a, b) => a.title.localeCompare(b.title) || a.documentId.localeCompare(b.documentId));
    return admitTitlePage(
      200,
      {
        notebookId,
        structureRevisionId,
        titleRevisionId: id(4000),
        parentPlacementId: null,
        titlePrefix: request.titlePrefix,
        placements: matches.slice(start, start + 20),
        next: start + 20 < matches.length ? String(start + 20) : null,
      },
      notebookId,
      request,
    );
  };
  return {
    findBodies,
    findTitles,
    open(documentId: string) {
      const head = heads.get(documentId)!;
      if (!changed && documentId === id(1520)) {
        changed = true;
        heads.set(documentId, {
          ...head,
          revisionId: id(4001),
          body: knowledgeBody('South pier · Winter archive. The night porter returned all keys in March.'),
        });
      }
      return heads.get(documentId)!;
    },
    outline(parentPlacementId: string | null, cursor: string | null) {
      const start = Number(cursor);
      const children = rows.filter((row) => row.parentPlacementId === parentPlacementId);
      return admitKnowledgeOutline(
        200,
        {
          notebookId,
          structureRevisionId,
          parentPlacementId,
          placements: children.slice(start, start + 20),
          next: start + 20 < children.length ? String(start + 20) : null,
        },
        { notebookId, parentPlacementId },
      );
    },
  };
}
