import { admitKnowledgeOutline } from '../../../knowledge/navigation';
import type { KnowledgeNavigationOperations } from '../../../knowledge/navigation-page';
import type { KnowledgePrivateHead } from '../../../knowledge/private-knowledge';
import { admitTitlePage } from '../../../knowledge/title-read';
import { knowledgeBody } from './knowledge-document-fixtures';

const id = (index: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(index).padStart(12, '0');

export type TitleScenario = 'interrupted' | 'renamed' | 'revoked';

/** A shared handbook with a misleading root hit and the current procedure under a different parent. */
export function titleExample(
  scenario: TitleScenario,
  heads: Map<string, KnowledgePrivateHead>,
  base: KnowledgePrivateHead,
  structureRevisionId: string,
) {
  const { notebookId } = base;
  heads.clear();
  let titleRevisionId = id(800);
  let attempted = false;
  const rows: {
    title: string;
    documentId: string;
    placementId: string;
    parentPlacementId: string | null;
    position: string;
    ancestors: string[];
  }[] = [];
  function place(index: number, title: string, text: string, parent?: number) {
    const documentId = id(index);
    const placementId = id(index + 1000);
    const ancestor = rows.find((row) => row.documentId === id(parent ?? 0));
    const ancestors = ancestor ? [...ancestor.ancestors, ancestor.title] : [];
    heads.set(documentId, { ...base, documentId, title, revisionId: id(index + 2000), body: knowledgeBody(text) });
    rows.push({
      documentId,
      placementId,
      title,
      position: String(rows.length),
      parentPlacementId: ancestor?.placementId ?? null,
      ancestors,
    });
  }
  const opening =
    'Check the last departure on the harbour board. Walk the platform, secure the gates and note the time of the last crossing in the shift log. Check every door with the duty officer and collect the keys before going back to the office to finish the report.';
  place(320, 'Closing checklist', opening + '\nFile the paper log in the office.');
  place(201, 'Previous seasons', 'Local procedures by pier.');
  place(202, 'Summer service', 'North pier is open until October.');
  place(203, 'North pier', 'Review the closing checklist before the evening shift.', 202);
  for (let pier = 1; pier <= 19; pier++) {
    place(210 + pier, 'Jetty ' + pier, 'Past shift records.', 201);
    place(300 + pier, 'Closing checklist', opening + '\nArchive the log for jetty ' + pier + '.', 210 + pier);
  }
  place(
    321,
    'Closing checklist',
    opening + '\nAsk the north pier supervisor to sign off before locking the office.',
    203,
  );
  place(322, 'Closing times', 'Last departures for the week.', 202);

  const findTitles: NonNullable<KnowledgeNavigationOperations['findTitles']> = async (request) => {
    if (request.cursor && !attempted) {
      attempted = true;
      if (scenario === 'interrupted') return { state: 'unavailable' };
      if (scenario === 'renamed') {
        titleRevisionId = id(801);
        const row = rows.find((row) => row.documentId === id(320))!;
        row.title = 'Archived closing checklist';
        heads.set(row.documentId, { ...heads.get(row.documentId)!, title: row.title, revisionId: id(802) });
        return { state: 'changed' };
      }
    }
    if (attempted && scenario === 'revoked') return { state: 'denied' };
    const offset = request.cursor ? 20 : 0;
    const matches = rows
      .filter((row) => row.title.toLowerCase().startsWith(request.titlePrefix.toLowerCase()))
      .sort((left, right) => left.title.localeCompare(right.title) || left.documentId.localeCompare(right.documentId));
    return admitTitlePage(
      200,
      {
        notebookId,
        structureRevisionId,
        titleRevisionId,
        titlePrefix: request.titlePrefix,
        parentPlacementId: null,
        placements: matches.slice(offset, offset + 20),
        next: matches.length > offset + 20 ? 'title-continuation' : null,
      },
      notebookId,
      request,
    );
  };
  return {
    findTitles,
    outline(parentPlacementId: string | null) {
      const placements = rows.filter((row) => row.parentPlacementId === parentPlacementId);
      return admitKnowledgeOutline(
        attempted && scenario === 'revoked' ? 403 : 200,
        { notebookId, structureRevisionId, parentPlacementId, placements, next: null },
        { notebookId, parentPlacementId },
      );
    },
  };
}
