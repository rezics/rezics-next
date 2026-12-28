import { EmptyState } from '@rezics/ui/empty-state';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { Compass } from 'lucide-react';
import { lazy, Suspense, useId, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { ShellPathLink } from '../../shell/path-link';
import { browserSessionOwner } from '../../session/browser-state';

const Suggestions = lazy(async () => ({ default: (await import('../../feeds/book-discovery')).BookInterests }));
const visits = new WeakMap<AnyRouter, { key: string; revision: number }>();

/** Keep a public browse detour distinct from the reader's empty private list. */
export function EmptyBookShelf({
  locale,
  typeLabel,
  children,
}: {
  locale: string;
  typeLabel: string;
  children: ReactNode;
}) {
  const router = useRouter({ warn: false });
  const revision = browserSessionOwner.getSnapshot().revision;
  const id = useId();
  const [key] = useState(() => router?.history.location.state.__TSR_key);
  const [open, setOpen] = useState(() => {
    const previous = router && visits.get(router);
    return !!previous && previous.key === key && previous.revision === revision;
  });
  function toggle() {
    if (router && key) {
      if (open) visits.delete(router);
      else visits.set(router, { key, revision });
    }
    setOpen(!open);
  }
  return (
    <>
      <EmptyState
        headingLevel={3}
        role="status"
        title={m.library_type_empty_title({ type: typeLabel })}
        actions={
          <div className="grid w-full min-w-0 grid-cols-1 justify-items-center gap-2">
            <Button className="w-full" aria-expanded={open} aria-controls={id} onClick={toggle}>
              <Compass aria-hidden /> {m.books_discovery_find()}
            </Button>
            {children}
          </div>
        }
      />
      <div id={id} hidden={!open}>
        {open && <ShelfSuggestions locale={locale} />}
      </div>
    </>
  );
}

function ShelfSuggestions({ locale }: { locale: string }) {
  const target = useQuery({
    queryKey: ['book-shelf-destination', locale],
    queryFn: async ({ signal }) => (await import('./server')).loadShelfBookDestination({ signal }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const loading = <p role="status">{m.candidate_loading()}</p>;
  if (target.isFetching) return loading;
  const host = target.data;
  if (target.isError || !host || host.kind === 'unavailable')
    return (
      <div className="flex flex-wrap items-center gap-2" role="status">
        {m.zone_unavailable_message()}
        <Button variant="outline" onClick={() => void target.refetch()}>
          {m.library_follow_retry()}
        </Button>
      </div>
    );
  const path = host.kind === 'zone' ? (`/zones/${host.id}` as const) : '/books';
  return (
    <section className="min-w-0 space-y-3 border-t pt-4" aria-label={m.rw_home_books()}>
      <h3 className="font-semibold">
        <ShellPathLink path={path} href={`/${locale}${path}`} className="underline underline-offset-4">
          {m.rw_home_books()}
        </ShellPathLink>
      </h3>
      {host.kind === 'builtin' && (
        <Suspense fallback={loading}>
          <Suggestions />
        </Suspense>
      )}
    </section>
  );
}
