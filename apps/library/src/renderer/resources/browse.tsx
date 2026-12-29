import type {
  BindingLocation,
  LibraryDesktopApi,
  LibraryRef,
  LibraryResource,
  LibraryResourceKind,
  LibraryScope,
} from '@rezics/library-contract';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronRight } from 'lucide-react';
import { useCallback } from 'react';
import { PageList, ResourceIcon, Source, resourceNames, scopeName } from './shared';

type Result = { ref: LibraryRef; item: LibraryResource | null };

export function BrowseSource({
  api,
  scope,
  query,
  kind,
  identify,
  selected,
  select,
  clear,
  create,
  multiple,
  unavailable,
}: {
  api: LibraryDesktopApi;
  scope: LibraryScope;
  query: string;
  kind: LibraryResourceKind | '';
  identify: BindingLocation | undefined;
  selected: LibraryRef | null;
  select: (ref: LibraryRef, opener: HTMLButtonElement) => void;
  clear: () => void;
  create: () => void;
  multiple: boolean;
  unavailable: (scope: LibraryScope) => void;
}) {
  const failed = useCallback(() => unavailable(scope), [unavailable, scope]);
  const read = useCallback(
    async (cursor?: string) => {
      if (identify) {
        const page = await api.identify(scope, identify, cursor);
        // Several targets may refer to one resource. Limit concurrent reads within this authorized page.
        const ids = [...new Set(page.items.map((ref) => ref.resourceId))];
        const names = new Map<string, LibraryResource | null>();
        for (let offset = 0; offset < ids.length; offset += 4) {
          await Promise.all(ids.slice(offset, offset + 4).map(async (id) => names.set(id, await api.get(scope, id))));
        }
        return { ...page, items: page.items.map((ref): Result => ({ ref, item: names.get(ref.resourceId) ?? null })) };
      }
      const page = await api.find({ scope, query, ...(kind && { kind }), ...(cursor && { cursor }), limit: 12 });
      return { ...page, items: page.items.map((item): Result => ({ ref: { scope, resourceId: item.id }, item })) };
    },
    [api, scope, query, kind, identify],
  );
  return (
    <section className="resource-section" aria-label={scopeName(scope)}>
      <h2>
        <Source scope={scope} />
      </h2>
      <PageList
        read={read}
        onFailure={failed}
        name={scopeName(scope)}
        empty={
          <div className="resource-empty">
            {identify ? (
              <p>No matching links in this library.</p>
            ) : query || kind ? (
              <>
                <p>No resources match these filters.</p>
                <Button size="sm" variant="outline" onClick={clear}>
                  Clear filters
                </Button>
              </>
            ) : (
              <>
                <p>
                  {scope === 'local'
                    ? 'Keep a project, game or tool privately on this device.'
                    : 'No resources in this library yet.'}
                </p>
                {multiple && (
                  <Button size="sm" variant="outline" onClick={create}>
                    Create here
                  </Button>
                )}
              </>
            )}
          </div>
        }
      >
        {(items) =>
          items.map(({ ref, item }, index) => {
            const target = item?.targets.find((entry) => entry.id === ref.targetId);
            if (!item || (ref.targetId && !target))
              return (
                <p className="muted" key={index}>
                  This match is no longer available.
                </p>
              );
            const peers = items.filter((entry) => entry.item?.name === item.name).map((entry) => entry.ref.resourceId);
            const active =
              selected?.scope === scope &&
              selected.resourceId === item.id &&
              (!ref.targetId || selected.targetId === ref.targetId);
            const matched = query
              ? item.targets.filter((entry) => entry.name.toLowerCase().includes(query.toLowerCase()))
              : [];
            const preview = matched.length ? matched : item.targets;
            const hint =
              preview
                .slice(0, 3)
                .map((entry) => entry.name)
                .join(' · ') || item.description;
            return (
              <Button
                variant="ghost"
                className="resource-row"
                key={item.id + (ref.targetId ?? '')}
                aria-current={active ? 'true' : undefined}
                onClick={(event) => select(ref, event.currentTarget)}
              >
                <ResourceIcon kind={item.kind} />
                <span className="resource-title">
                  <strong>
                    <bdi>{item.name}</bdi>
                  </strong>
                  <span className="muted">
                    {resourceNames[item.kind]}
                    {peers.length > 1 && (
                      <>
                        {' '}
                        · <code>{shortenIdentifier(item.id, peers)}</code>
                      </>
                    )}
                    {target && (
                      <>
                        {' '}
                        · <bdi>{target.name}</bdi>
                      </>
                    )}
                  </span>
                </span>
                {!target && (
                  <span className="resource-preview">
                    {hint}
                    {preview.length > 3 && ' · +' + (preview.length - 3)}
                  </span>
                )}
                <ChevronRight aria-hidden="true" />
              </Button>
            );
          })
        }
      </PageList>
    </section>
  );
}
