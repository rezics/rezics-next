import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { coverSrc } from '../media/cover-src';
import { searchContentSubjects } from '../threads/content-subject-search';
import { useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown } from 'lucide-react';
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
          {m.knowledge_navigation_heading({}, options)}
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
          {open && allowSubjectFilter ? (
            <EntityPicker
              label={m.collection_application_filter({}, options)}
              placeholder={m.collection_application_filter({}, options)}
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
