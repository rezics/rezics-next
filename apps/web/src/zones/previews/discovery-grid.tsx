import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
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
      {pageHref && (
        <CataloguePageNavigation
          className="justify-end py-0"
          page={page}
          pages={pages}
          hrefForPage={pageHref}
          labels={{ navigation: label + ' pages', previous: 'Previous ' + items, next: 'Next ' + items }}
          onPageChange={(target) =>
            void router.navigate({ href: pageHref(target), resetScroll: false, hashScrollIntoView: false })
          }
        />
      )}
      <div role="region" aria-label={label} data-discovery-page={page}>
        {children(works.slice(start, start + pageSize))}
      </div>
    </div>
  );
}
