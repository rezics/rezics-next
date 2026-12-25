import { ArrowLeftIcon } from 'lucide-react';
import { m } from '../../paraglide/messages.js';

/** Only use with the route's already admitted Subject visit return. */
export function CollectionVisitLink({ href, locale }: { href: string; locale: string }) {
  return (
    <a
      className="ui-control inline-flex w-fit max-w-full items-center gap-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      href={href}
    >
      <ArrowLeftIcon className="size-4 shrink-0 rtl:rotate-180" aria-hidden />
      {m.rw_collections_back({}, { locale: locale as never })}
    </a>
  );
}
