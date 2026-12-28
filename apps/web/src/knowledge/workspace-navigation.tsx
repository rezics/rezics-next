import { useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { KnowledgePrivateOperations } from './private-page';
import type { KnowledgePrivateAddress } from './private-knowledge';
import type { KnowledgeNavigationReader } from './navigation-model';
import { KnowledgeNavigationEntry, type KnowledgeNavigationOperations } from './navigation-page';
import { knowledgeControl, knowledgeLink } from './workspace';
import { ShellContextNavigation, useShellContextNavigationSelection } from '../shell/contextual-navigation';

/** Declare the editor's outline in the shell's existing sidebar or phone Menu. */
export function KnowledgeWorkspaceNavigation({
  address,
  title,
  titleLabel,
  locale,
  binding,
  operations,
  admission,
  canCreateChild,
  allowSubjectFilter = true,
  current,
}: {
  address: KnowledgePrivateAddress;
  title: string;
  titleLabel: string;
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
  const regionId = useId();
  const titleId = `${regionId}-title`;
  const options = { locale: locale as never };
  const currentVisit = useRef(current);
  currentVisit.current = current;
  const navigation = useMemo<KnowledgeNavigationOperations>(() => {
    function bySubject(appliedSubjectId?: string): KnowledgeNavigationReader {
      return async (request) => {
        if (request.kind !== 'outline' || request.notebookId !== address.notebookId) return { state: 'changed' };
        const result = await operations.readOutline(
          {
            notebookId: request.notebookId,
            parentPlacementId: request.parentPlacementId,
            cursor: request.cursor ?? null,
            ...(appliedSubjectId ? { appliedSubjectId } : {}),
          },
          binding,
        );
        if (result.state === 'ready') return { state: 'ready', page: { kind: 'outline', ...result.page } };
        if (result.state === 'retired' || result.state === 'signed-out' || result.state === 'denied')
          return { state: result.state };
        if (request.cursor && result.state === 'unavailable' && result.status === 400) return { state: 'changed' };
        return { state: result.state === 'stale' || result.state === 'not-found' ? 'changed' : 'unavailable' };
      };
    }
    return {
      canCreateChild,
      current: () => currentVisit.current(),
      read: bySubject(),
      ...(allowSubjectFilter && { bySubject }),
    };
  }, [operations, binding, address.notebookId, allowSubjectFilter, canCreateChild]);
  const lifetime = useMemo(() => ({}), [binding.viewer, binding.csrfToken, address.documentId, operations]);
  const selectNavigation = useShellContextNavigationSelection(lifetime);
  if (admission !== 'available') return null;
  return (
    <ShellContextNavigation workspace label={m.knowledge_workspace_documents({}, options)}>
      <div
        className="min-w-0 space-y-2 [overflow-wrap:anywhere]"
        onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
          const link = event.target instanceof Element ? event.target.closest('a[aria-current="page"]') : null;
          // The same-document route keeps its path, so it needs no new path-focus effect.
          if (link) selectNavigation(current(), () => document.getElementById('main-content'));
        }}
      >
        <Link
          to="/knowledge"
          search={{ view: 'notebooks' }}
          activeOptions={{ exact: true }}
          preload={false}
          className={`${knowledgeLink} min-h-10 gap-2 px-2 text-sm`}
        >
          <ArrowLeft aria-hidden className="size-4 shrink-0" />
          {m.rw_knowledge_notebooks({}, options)}
        </Link>
        <p id={titleId} className="min-w-0 px-2 text-sm [overflow-wrap:anywhere]">
          <span className="block text-xs text-muted-foreground">{titleLabel}</span>
          <bdi className="line-clamp-3 font-semibold">{title}</bdi>
        </p>
        <Button
          type="button"
          variant="outline"
          className={`${knowledgeControl} w-full justify-between`}
          aria-expanded={open}
          aria-controls={regionId}
          aria-describedby={titleId}
          onClick={() => {
            setOpened(true);
            setOpen((value) => !value);
          }}
        >
          {m.knowledge_workspace_navigation_open({}, options)}
          <ChevronDown aria-hidden className={open ? 'rotate-180' : ''} />
        </Button>
        <div id={regionId} hidden={!open} className="min-w-0 space-y-3">
          {opened && (
            <KnowledgeNavigationEntry
              address={{ kind: 'outline', notebookId: address.notebookId, parentPlacementId: null }}
              locale={locale}
              binding={JSON.stringify(binding)}
              access={admission}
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
