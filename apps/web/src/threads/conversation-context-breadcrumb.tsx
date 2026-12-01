import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from '@rezics/ui/shadcn/breadcrumb';
import { Fragment, type ComponentProps, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';

const linkClass =
  'inline-flex h-auto min-h-11 min-w-11 max-w-full items-center rounded-sm px-2 whitespace-normal [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export type ConversationContextCrumb = {
  key: 'place' | 'board' | 'conversation';
  label: string;
  link?: { href: string } | { render: NonNullable<ComponentProps<typeof BreadcrumbLink>['render']> };
};

/** Presents the context supplied by the caller. The caller owns each destination and its navigation behavior. */
export function ConversationContextBreadcrumb({
  items,
  leading,
}: {
  items: readonly ConversationContextCrumb[];
  leading?: ReactNode;
}) {
  if (items.length === 0) return null;
  return (
    <Breadcrumb
      aria-label={m.board_context_label()}
      className="flex min-w-0 max-w-full items-center gap-1.5 text-muted-foreground"
    >
      {leading}
      <BreadcrumbList role="list" className="min-w-0 max-w-full flex-1 gap-x-1.5 gap-y-0.5 sm:gap-1.5">
        {items.map(({ key, label, link }, index) => (
          <Fragment key={key}>
            {index > 0 ? <BreadcrumbSeparator className="shrink-0 rtl:rotate-180" /> : null}
            <BreadcrumbItem className="min-w-0 max-w-full">
              {link ? (
                <BreadcrumbLink {...link} className={linkClass}>
                  <span className="min-w-0">{label}</span>
                </BreadcrumbLink>
              ) : (
                <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
