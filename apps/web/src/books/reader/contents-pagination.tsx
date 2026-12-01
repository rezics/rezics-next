import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import type { MouseEventHandler } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';

type PageAction = {
  kind: 'previous' | 'first' | 'retry' | 'more';
} & (
  | { href: string; onClick: MouseEventHandler<HTMLAnchorElement> }
  | { onClick: MouseEventHandler<HTMLButtonElement>; disabled?: boolean; branchResult?: boolean }
);

const chapterLabels = {
  previous: m.book_reader_previous_page,
  first: m.book_reader_first_page,
  retry: m.book_reader_retry,
  more: m.book_reader_more,
};
const publicationLabels = {
  previous: m.book_reader_catalogues_previous,
  first: m.book_reader_catalogues_first,
  retry: m.book_reader_retry,
  more: m.book_reader_catalogues_more,
};
const control = 'h-auto min-h-11 max-w-full whitespace-normal text-start [overflow-wrap:anywhere] sm:min-h-8';

export function ContentsPagination({
  actions,
  locale,
  publications = false,
  className,
  label,
}: {
  actions: readonly (PageAction | false | null)[];
  locale: Locale;
  publications?: boolean;
  className?: string;
  label?: string;
}) {
  if (!actions.some(Boolean)) return null;
  const labels = publications ? publicationLabels : chapterLabels;
  const Region = label ? 'nav' : 'div';
  return (
    <Region aria-label={label} className={cn('flex min-w-0 flex-wrap items-center gap-2', className)}>
      {actions.map((action) => {
        if (!action) return null;
        const label = labels[action.kind]({}, { locale });
        return 'href' in action ? (
          <a
            key={action.kind}
            href={action.href}
            className={cn(
              control,
              'inline-flex items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring',
            )}
            onClick={action.onClick}
          >
            {label}
          </a>
        ) : (
          <Button
            key={action.kind}
            type="button"
            size="sm"
            className={control}
            variant={action.kind === 'previous' || action.kind === 'first' ? 'ghost' : 'outline'}
            data-branch-result={action.branchResult || undefined}
            disabled={action.disabled}
            onClick={action.onClick}
          >
            {label}
          </Button>
        );
      })}
    </Region>
  );
}
