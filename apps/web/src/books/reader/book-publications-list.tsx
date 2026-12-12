import { cn } from '@rezics/ui/utils';
import { ArrowRight, BookOpen, ChevronDown } from 'lucide-react';
import type { MouseEventHandler } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { HostedDiscoveryPage } from './discovery';

type Publication = HostedDiscoveryPage['items'][number];
type PublicationAction =
  | { kind: 'link'; href: string; onClick: MouseEventHandler<HTMLAnchorElement> }
  | { kind: 'select'; selected: boolean; onClick: () => void };

const rowClass =
  'ui-control-sm flex w-full min-w-0 items-center gap-3 rounded-md px-3 py-2 text-start text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring';

export function BookPublicationsList({
  items,
  locale,
  actionFor,
}: {
  items: readonly Publication[];
  locale: Locale;
  actionFor: (item: Publication) => PublicationAction;
}) {
  return (
    <ol role="list" className="grid min-w-0 divide-y divide-border">
      {items.map((item, index) => {
        const action = actionFor(item);
        const title = (
          <>
            <BookOpen aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            <bdi className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">
              {item.title || m.book_reader_publication({ number: index + 1 }, { locale })}
            </bdi>
          </>
        );
        return (
          <li key={item.catalogueId} className="min-w-0">
            {action.kind === 'link' ? (
              <a
                className={rowClass}
                data-book-catalogue={item.catalogueId}
                href={action.href}
                onClick={action.onClick}
              >
                {title}
                <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
              </a>
            ) : (
              <button
                type="button"
                className={cn(rowClass, 'cursor-pointer aria-pressed:bg-muted')}
                aria-pressed={action.selected}
                onClick={action.onClick}
              >
                {title}
                <ChevronDown
                  aria-hidden="true"
                  className={cn('size-4 shrink-0 text-muted-foreground', action.selected && 'rotate-180')}
                />
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
