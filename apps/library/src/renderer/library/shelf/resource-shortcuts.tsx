import type { LibraryReader, LibraryRef } from '@rezics/library-contract';
import type { WorkspaceKey } from '@rezics/launcher-contract';
import { LibraryRailItem } from '@rezics/ui/library-rail';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useRemote } from '../../actions';
import { resourceNames } from '../../resources/shared';
import type { WorkspaceState } from '../../workspaces';
import { WorkspaceButton } from './application-library';

type Props = {
  api: Pick<LibraryReader, 'get'>;
  state: WorkspaceState;
  selected: LibraryRef | null;
  open: (ref: LibraryRef, trigger: HTMLButtonElement) => void;
};

export function resourceSource({ scope }: LibraryRef, scopes?: string[]) {
  if (scope === 'local') return 'This device';
  if (scope === 'personal') return 'Personal';
  if (scopes && !scopes.some((other) => other !== scope && other.startsWith('organization:'))) return 'Team';
  const teams = scopes
    ?.filter((value) => value.startsWith('organization:'))
    .map((value) => value.slice('organization:'.length));
  return 'Team · ' + shortenIdentifier(scope.slice('organization:'.length), teams);
}

const pageSize = 6;

export function ResourceShortcuts({
  entries,
  ...props
}: Props & { entries: { key: WorkspaceKey; ref: LibraryRef }[] }) {
  const { state } = props;
  const [page, setPage] = useState(0);
  const pages = Math.ceil(entries.length / pageSize);
  const current = Math.min(page, pages - 1);
  const visible = entries.slice(current * pageSize, (current + 1) * pageSize);
  const scopes = visible.map(({ ref }) => ref.scope);

  return (
    <section className="app-shortcuts" aria-label="Workspace resources">
      <h2>{state.active.id === 'all' ? 'Pinned resources' : 'Workspace resources'}</h2>
      {visible.map(({ key, ref }) => (
        <ResourceShortcut {...props} key={key} itemKey={key} reference={ref} source={resourceSource(ref, scopes)} />
      ))}
      {pages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Previous workspace resources"
            disabled={!current}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft />
          </Button>
          <span>
            {current + 1} / {pages}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Next workspace resources"
            disabled={current + 1 === pages}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      )}
    </section>
  );
}

function ResourceShortcut({
  api,
  state,
  selected,
  open,
  itemKey,
  reference,
  source,
}: Props & { itemKey: WorkspaceKey; reference: LibraryRef; source: string }) {
  const { scope, resourceId } = reference;
  const read = useRemote(useCallback(() => api.get(scope, resourceId), [api, scope, resourceId]));
  useEffect(() => {
    window.addEventListener('focus', read.reload);
    return () => window.removeEventListener('focus', read.reload);
  }, [read.reload]);
  const name = read.pending ? 'Loading…' : read.error || !read.data ? 'Unavailable resource' : read.data.name;
  const detail =
    (read.data && !read.error ? resourceNames[read.data.kind] : shortenIdentifier(resourceId)) + ' · ' + source;
  const current = selected?.scope === scope && selected.resourceId === resourceId;
  return (
    <LibraryRailItem
      label={<bdi>{name}</bdi>}
      current={current}
      detail={detail}
      actions={<WorkspaceButton state={state} entry={{ key: itemKey, name, detail, kind: read.data?.kind }} />}
      render={(content) => (
        <button
          type="button"
          aria-current={current ? 'page' : undefined}
          title={name + ' · ' + scope + ' · ' + resourceId}
          onClick={(event) => open(reference, event.currentTarget)}
        >
          {content}
        </button>
      )}
    />
  );
}
