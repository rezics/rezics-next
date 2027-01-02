import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { KnowledgeOwnedNotebookList } from '../navigation-lists';
import {
  KnowledgeNavigationReading,
  knowledgeNavigationRoot,
  type KnowledgeNavigationReader,
} from '../navigation-model';
import { KnowledgeOutlineRows } from '../navigation-page';
import { KnowledgeOutlineReading } from '../navigation-reading';
import { knowledgeControl } from '../workspace';
import type { RowReference } from './records';

export function NotePicker({
  browse,
  current,
  choose,
}: {
  browse: KnowledgeNavigationReader;
  current: () => boolean;
  choose: (reference: RowReference, suffix: string, notebook: string) => void;
}) {
  const locale = getLocale();
  const mounted = useRef(false);
  const [directory] = useState(
    () =>
      new KnowledgeNavigationReading(
        browse,
        knowledgeNavigationRoot({ kind: 'owned' }),
        false,
        () => mounted.current && current(),
      ),
  );
  const snapshot = useSyncExternalStore(directory.subscribe, directory.getSnapshot, directory.getSnapshot);
  const actions = directory.actions(snapshot);
  const [book, setBook] = useState<{
    title: string;
    label: string;
    notebookId: string;
    outline: KnowledgeOutlineReading;
  }>();
  useLayoutEffect(() => {
    mounted.current = true;
    let active = true;
    queueMicrotask(() => {
      if (active) void directory.open();
    });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [directory]);
  useLayoutEffect(() => () => book?.outline.retire(), [book]);
  if (book)
    return (
      <>
        <p className="font-medium">
          <bdi>{book.label}</bdi>
        </p>
        <KnowledgeOutlineRows
          reading={book.outline}
          locale={locale}
          binding=""
          canCreateChild={false}
          inspectNote={(_, documentId, suffix) => {
            choose({ notebookId: book.notebookId, target: { kind: 'document', documentId } }, suffix, book.title);
          }}
        />
        <Button type="button" variant="outline" className={knowledgeControl} onClick={() => setBook(undefined)}>
          {m.knowledge_backlinks_other_notebook()}
        </Button>
      </>
    );
  return (
    <KnowledgeOwnedNotebookList
      locale={locale}
      state={snapshot.state}
      page={snapshot.page?.kind === 'owned' ? snapshot.page : null}
      busy={snapshot.state === 'preparing'}
      selectedId={null}
      positions={directory.positions}
      onPage={actions.turnPage}
      onRetry={snapshot.state === 'unavailable' ? actions.retry : actions.restart}
      onSelect={({ notebookId, title }, detail) => {
        const outline = new KnowledgeOutlineReading(
          browse,
          knowledgeNavigationRoot({ kind: 'outline', notebookId, parentPlacementId: null }),
          false,
          current,
        );
        setBook({ notebookId, title, label: detail ? title + ' · ' + detail : title, outline });
        void outline.open();
      }}
    />
  );
}
