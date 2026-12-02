import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { coverSrc } from '../media/cover-src';
import { searchContentSubjects } from '../threads/content-subject-search';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { KnowledgePrivateOperations } from './private-page';
import type { KnowledgePrivateAddress } from './private-knowledge';
import type { KnowledgeNavigationRequest } from './navigation-read';
import { KnowledgeNavigationEntry, type KnowledgeNavigationOperations } from './navigation-page';
import { knowledgeControl, knowledgeLink } from './workspace';
import { ShellContextNavigation, useShellContextNavigationSelection } from '../shell/contextual-navigation';

/** Declare the editor's outline in the shell's existing sidebar or phone Menu. */
export function KnowledgeWorkspaceNavigation({
  address,
  title,
  locale,
  binding,
  operations,
  admission,
  canCreateChild,
  allowSubjectFilter = true,
  current,
  notebookReturn,
}: {
  notebookReturn?: ReactNode;
  address: KnowledgePrivateAddress;
  title: string;
  locale: string;
  binding: { viewer: string; csrfToken: string };
  operations: KnowledgePrivateOperations;
  admission: 'unknown' | 'available' | 'denied' | 'unavailable';
  canCreateChild: boolean;
  allowSubjectFilter?: boolean;
  current: () => boolean;
}) {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const [subjects, setSubjects] = useState<EntityPickerSubject[]>([]);
  const appliedSubjectId = subjects[0]?.id;
  const regionId = useId();
  const titleId = `${regionId}-title`;
  const options = { locale: locale as never };
  const currentVisit = useRef(current);
  currentVisit.current = current;
  const navigation = useMemo<KnowledgeNavigationOperations>(
    () => ({
      canCreateChild,
      current: () => currentVisit.current(),
      async read(request) {
        // This embedded reader always starts and stays in this notebook's outline.
        const outline = request as Extract<KnowledgeNavigationRequest, { kind: 'outline' }>;
        const result = await operations.readOutline(
          {
            notebookId: outline.notebookId,
            parentPlacementId: outline.parentPlacementId,
            cursor: outline.cursor ?? null,
            ...(appliedSubjectId ? { appliedSubjectId } : {}),
          },
          binding,
        );
        if (result.state === 'ready') return { state: 'ready', page: { kind: 'outline', ...result.page } };
        if (result.state === 'retired' || result.state === 'signed-out' || result.state === 'denied')
          return { state: result.state };
        return { state: result.state === 'stale' || result.state === 'not-found' ? 'changed' : 'unavailable' };
      },
    }),
    [operations, binding, appliedSubjectId, canCreateChild],
  );
  const lifetime = useMemo(() => ({}), [binding.viewer, binding.csrfToken, address.documentId, operations]);
  const selectNavigation = useShellContextNavigationSelection(lifetime);
  return (
    <ShellContextNavigation label={m.knowledge_workspace_documents({}, options)}>
      <div
        className="min-w-0 space-y-4 [overflow-wrap:anywhere]"
        onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
          const link = event.target instanceof Element ? event.target.closest('a[aria-current="page"]') : null;
          // The same-document route keeps its path, so it needs no new path-focus effect.
          if (link) selectNavigation(current(), () => document.getElementById('main-content'));
        }}
      >
        <p
          id={titleId}
          aria-current="page"
          className="min-w-0 border-l-2 border-primary py-2 pl-3 text-sm font-medium [overflow-wrap:anywhere]"
        >
          {title}
        </p>
        <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-2 lg:flex-col lg:items-start">
          {notebookReturn ?? (
            <Link
              to="/knowledge/notebooks/$notebookId"
              params={{ notebookId: address.notebookId }}
              preload={false}
              className={`${knowledgeLink} shrink-0`}
            >
              {m.knowledge_navigation_return({}, options)}
            </Link>
          )}
          <Link to="/knowledge" preload={false} className={`${knowledgeLink} shrink-0`}>
            {m.knowledge_navigation_heading({}, options)}
          </Link>
        </div>
        <Button
          type="button"
          variant="outline"
          className={knowledgeControl}
          aria-expanded={open}
          aria-controls={regionId}
          aria-describedby={titleId}
          onClick={() => {
            setOpened(true);
            setOpen((value) => !value);
          }}
        >
          {m.knowledge_workspace_navigation_open({}, options)}
        </Button>
        <div id={regionId} hidden={!open}>
          {open && admission === 'available' && allowSubjectFilter ? (
            <EntityPicker
              label={m.collection_application_filter({}, options)}
              search={searchContentSubjects}
              value={subjects}
              onValueChange={setSubjects}
              src={coverSrc}
            />
          ) : null}
          {opened && (
            <KnowledgeNavigationEntry
              key={appliedSubjectId ?? 'unfiltered'}
              address={{ kind: 'outline', notebookId: address.notebookId, parentPlacementId: null }}
              locale={locale}
              binding={JSON.stringify(binding)}
              access={admission === 'unknown' ? 'preparing' : admission}
              operations={navigation}
              selectedDocumentId={address.documentId}
              embedded
            />
          )}
        </div>
      </div>
    </ShellContextNavigation>
  );
}
