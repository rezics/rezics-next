import { Button } from '@rezics/ui/shadcn/button';
import { ClientOnly, useRouter } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { SampleWork } from './sample-page';

export function DiscoveryGrid({
  kind,
  label,
  works,
  requestedPage = 1,
  pageHref,
  children,
}: {
  kind: 'covers' | 'cards';
  label: string;
  works: readonly SampleWork[];
  requestedPage?: number;
  pageHref?: ((page: number) => string) | undefined;
  children: (visible: readonly SampleWork[]) => ReactNode;
}) {
  const router = useRouter();
  const host = useRef<HTMLDivElement>(null);
  const id = useId();
  const [pageSize, setPageSize] = useState(6);
  useLayoutEffect(() => {
    const node = host.current!;
    const readSize = () => {
      const style = getComputedStyle(node);
      setPageSize(
        Number(style.getPropertyValue('--discovery-grid-columns')) *
          Number(style.getPropertyValue('--discovery-grid-rows')) || 6,
      );
    };
    readSize();
    const observer = new ResizeObserver(readSize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const pages = Math.max(1, Math.ceil(works.length / pageSize));
  const page = pageHref ? Math.min(Math.max(1, requestedPage), pages) : 1;
  const start = (page - 1) * pageSize;
  const items = kind === 'covers' ? 'books' : 'items';

  return (
    <div ref={host} data-discovery-paged={kind} data-page-size={pageSize}>
      {pageHref && pages > 1 && (
        <ClientOnly
          fallback={
            <nav className="zone-sample-chips" aria-label={`${label} pages`}>
              {page > 1 && <a href={pageHref(page - 1)}>Previous {items}</a>}
              {page < pages && <a href={pageHref(page + 1)}>Next {items}</a>}
            </nav>
          }
        >
          <div className="discovery-grid-controls" role="group" aria-label={`${label} pages`}>
            <Button
              className="ui-touch-target"
              type="button"
              size="icon"
              variant="outline"
              aria-label={`Previous ${items}`}
              aria-controls={id}
              aria-disabled={page === 1}
              onClick={() =>
                page > 1 && router.navigate({ href: pageHref(page - 1), resetScroll: false, hashScrollIntoView: false })
              }
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <span role="status">
              Page {page} of {pages}
            </span>
            <Button
              className="ui-touch-target"
              type="button"
              size="icon"
              variant="outline"
              aria-label={`Next ${items}`}
              aria-controls={id}
              aria-disabled={page === pages}
              onClick={() =>
                page < pages &&
                router.navigate({ href: pageHref(page + 1), resetScroll: false, hashScrollIntoView: false })
              }
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </ClientOnly>
      )}
      <div id={id} role="region" aria-label={label} data-discovery-page={page}>
        {children(works.slice(start, start + pageSize))}
      </div>
    </div>
  );
}
