import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@rezics/ui/shadcn/pagination';

/** Numbered navigation requires a finite page count. The caller supplies each complete address. */
export function CataloguePageNavigation({
  page,
  pages,
  hrefForPage,
  labels,
  className,
}: {
  page: number;
  pages: number;
  hrefForPage: (page: number) => string;
  labels: { navigation: string; previous: string; next: string; page: (page: number) => string };
  className?: string;
}) {
  if (pages < 2) return null;
  const visible =
    pages <= 7
      ? Array.from({ length: pages }, (_, index) => index + 1)
      : [...new Set([1, Math.max(1, page - 1), page, Math.min(pages, page + 1), pages])];
  return (
    <Pagination aria-label={labels.navigation} className={className}>
      <PaginationContent role="list" className="flex-wrap justify-center">
        {page > 1 && (
          <PaginationItem>
            <PaginationPrevious aria-label={labels.previous} text={labels.previous} href={hrefForPage(page - 1)} />
          </PaginationItem>
        )}
        {visible.map((number) => (
          <PaginationItem key={number}>
            <PaginationLink href={hrefForPage(number)} isActive={number === page} aria-label={labels.page(number)}>
              {number}
            </PaginationLink>
          </PaginationItem>
        ))}
        {page < pages && (
          <PaginationItem>
            <PaginationNext aria-label={labels.next} text={labels.next} href={hrefForPage(page + 1)} />
          </PaginationItem>
        )}
      </PaginationContent>
    </Pagination>
  );
}
