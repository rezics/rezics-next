import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../search/visited-pages';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import type { KnowledgePrivateOperations } from './private-page';
import type { KnowledgeOutlinePage } from './navigation';
import type { ManualVisit } from './manual-succession';
import { mediaCount } from './manual-file';
import { knowledgeControl, KnowledgeDetails } from './workspace';

/** Only visible direct children. Never fetch descendants, reference targets or media. */
export function ManualInventory({
  visit,
  readOutline,
  denied,
}: {
  visit: ManualVisit;
  readOutline: KnowledgePrivateOperations['readOutline'];
  denied: () => void;
}) {
  const { head, expected, operations, busy, run, error } = visit;
  const [page, setPage] = useState<KnowledgeOutlinePage>();
  const [positions, setPositions] = useState(() => firstCursorPage());
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (page) list.current?.focus();
  }, [page]);
  function load(pages: CursorPage[]) {
    const cursor = pages.at(-1)?.cursor ?? null;
    run(async () => {
      const result = await readOutline(
        { notebookId: head.notebookId, parentPlacementId: head.placement!.placementId, cursor },
        expected,
      );
      if (!operations.current()) return;
      if (result.state === 'unavailable') {
        error(m.knowledge_navigation_unavailable());
        return;
      }
      if (
        result.state === 'stale' ||
        (result.state === 'ready' && result.page.structureRevisionId !== head.placement?.structureRevisionId)
      ) {
        setPage(undefined);
        error(m.knowledge_successor_stale());
        return;
      }
      if (result.state !== 'ready') {
        denied();
        return;
      }
      setPositions(pages);
      setPage(result.page);
    });
  }
  return (
    <KnowledgeDetails
      label={m.knowledge_successor_inventory({ links: head.references?.length ?? 0, media: mediaCount(head.body) })}
    >
      <p>{m.knowledge_successor_omitted()}</p>
      <p>
        {m.knowledge_licence()} · {head.licence}
        {head.language && ' · ' + head.language}
      </p>
      <p>
        {m.knowledge_private_subject_ids()} {head.subjectIds.join(', ') || '—'}
      </p>
      <p>
        {m.knowledge_history_source_digest()} <ResourceIdentifier value={head.sha256!} full />
      </p>
      {head.publicationId && (
        <p>
          {m.knowledge_publication_intro()} <ResourceIdentifier value={head.publicationId} />
        </p>
      )}
      {!page ? (
        <Button
          type="button"
          variant="outline"
          className={knowledgeControl}
          disabled={busy}
          onClick={() => load(firstCursorPage())}
        >
          {m.knowledge_navigation_children()}
        </Button>
      ) : (
        <div className="space-y-2" tabIndex={-1} ref={list}>
          <p className="font-medium">{m.knowledge_successor_children()}</p>
          {!page.placements.length && (
            <p>{page.next ? m.knowledge_navigation_sparse() : m.knowledge_navigation_empty_outline()}</p>
          )}
          <ul className="max-h-48 divide-y divide-border overflow-y-auto" tabIndex={0}>
            {page.placements.map((row) => (
              <li key={row.placementId} className="flex flex-wrap items-center justify-between gap-1">
                <bdi>{row.title}</bdi>
                <ResourceIdentifier value={row.documentId} peers={page.placements.map((item) => item.documentId)} />
              </li>
            ))}
          </ul>
          <VisitedPageNavigation
            section={m.knowledge_successor_children()}
            busy={busy}
            {...cursorPageNavigation(positions, page.next, load)}
          />
        </div>
      )}
    </KnowledgeDetails>
  );
}
