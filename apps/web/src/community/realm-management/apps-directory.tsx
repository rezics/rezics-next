import { directoryAppTarget, type DirectoryApp } from '@rezics/auth-contract';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useSparseNavigation } from '../../search/use-sparse-navigation';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLinkIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { readRealmApps } from '../realm-app-directory';
import { useRealmPageLifetime } from '../realm-page-lifetime';
import type { RealmAppPage, RealmAppQuery } from '../realm-app-directory-data';
import { appCopy } from './apps-messages';

export type Listing = { app: DirectoryApp; issuer: string };

export function useDirectory(active: boolean, query: RealmAppQuery) {
  const [read, setRead] = useState<{ query: RealmAppQuery; page: RealmAppPage | null }>();
  const lifetime = useRealmPageLifetime();
  const current = read?.query === query;
  useEffect(() => {
    if (!active || current || !lifetime?.current()) return;
    const request = new AbortController();
    const finish = (page: RealmAppPage | null) => {
      if (!request.signal.aborted && lifetime.current()) setRead({ query, page });
    };
    async function load() {
      const { signal } = request;
      if (document.visibilityState === 'hidden' || navigator.onLine === false) await nextVisibleRead(signal);
      if (!signal.aborted && lifetime?.current()) finish(await readRealmApps({ data: query, signal }));
    }
    void load().catch(() => finish(null));
    return () => request.abort();
  }, [active, current, query, lifetime]);
  return { page: current ? read.page : undefined, retry: () => setRead(undefined) };
}

export function DirectoryLabel({ app, issuer }: Listing) {
  const lifetime = useRealmPageLifetime();
  return (
    <div className="min-w-0 flex-1 basis-44 wrap-anywhere">
      <a
        href={new URL(directoryAppTarget(app.app_id), issuer).href}
        onClick={(event) => {
          if (!lifetime?.current()) event.preventDefault();
        }}
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        className="font-medium underline underline-offset-4"
      >
        <bdi>{app.name}</bdi> <ExternalLinkIcon aria-hidden className="inline size-3.5" />
      </a>
      <p className="text-sm text-muted-foreground">
        {app.organization && (
          <>
            <bdi>@{app.organization.handle}</bdi> ·{' '}
          </>
        )}
        <bdi>{new URL(app.homepage).host}</bdi>
      </p>
    </div>
  );
}

export function DirectoryPicker({
  active,
  chosen,
  onAdd,
}: {
  active: boolean;
  chosen: string[];
  onAdd: (listing: Listing) => void;
}) {
  const label = appCopy();
  const heading = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const [pages, setPages] = useState<RealmAppQuery[]>([{}]);
  const lifetime = useRealmPageLifetime();
  const address = pages[pages.length - 1]!;
  const { page, retry } = useDirectory(active, address);
  const { pending, cycle } = useSparseNavigation({
    cursor: address.after ?? null,
    next: active && page && !page.apps.length ? page.next : null,
    prior: pages.slice(0, -1).map((query) => query.after),
    replace: (after) => {
      if (active && lifetime?.current()) setPages([...pages.slice(0, -1), { after }]);
    },
  });
  const next = pending || cycle ? null : page?.next;
  function turnPage(queries: RealmAppQuery[]) {
    setPages(queries);
    title.current?.focus();
  }
  return (
    <section aria-labelledby={heading} className="space-y-2 border-t pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 ref={title} tabIndex={-1} className="me-auto font-medium" id={heading}>
          {label.directory}
        </h3>
        {pages.length > 1 && (
          <Button
            type="button"
            variant="outline"
            className="ui-control-sm"
            onClick={() => turnPage(pages.slice(0, -1))}
          >
            {label.previous}
          </Button>
        )}
        {next && (
          <Button
            type="button"
            variant="outline"
            className="ui-control-sm"
            onClick={() => turnPage([...pages, { after: next }])}
          >
            {label.next}
          </Button>
        )}
      </div>
      {pending || page === undefined ? (
        <p role="status">{label.loading}</p>
      ) : page === null || cycle ? (
        <p role="status">
          {label.offline}{' '}
          <Button type="button" variant="outline" className="ui-control-sm" onClick={retry}>
            {m.realm_setup_retry()}
          </Button>
        </p>
      ) : page.apps.length === 0 ? (
        <p role="status">{label.empty}</p>
      ) : (
        <ul className="space-y-1">
          {page.apps.map((app) => {
            const selected = chosen.includes(app.app_id);
            return (
              <ListRow key={app.app_id} className="flex flex-wrap items-center gap-3 py-2">
                <DirectoryLabel app={app} issuer={page.issuer} />
                <Button
                  type="button"
                  disabled={selected}
                  variant="outline"
                  className="ui-control-sm"
                  onClick={() => onAdd({ app, issuer: page.issuer })}
                >
                  {selected ? label.added : label.add}
                  <span className="sr-only"> {app.name}</span>
                </Button>
              </ListRow>
            );
          })}
        </ul>
      )}
    </section>
  );
}
