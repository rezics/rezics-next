import { useLocation } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { History } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { catalogueEntries, subjectHistoryHref } from './catalogue-entry';

export function SubjectHistoryLink(address: Parameters<typeof subjectHistoryHref>[0]) {
  const href = subjectHistoryHref(address, useLocation().publicHref);
  if (!href) return null;
  return (
    <a
      href={href}
      className={buttonVariants({
        variant: 'ghost',
        size: 'sm',
        className: 'h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere max-md:min-h-11 pointer-coarse:min-h-11',
      })}
    >
      <History aria-hidden="true" />
      {m.wikientry_history({}, { locale: address.locale as never })}
    </a>
  );
}

export function SubjectChangesLink({ id, title, locale }: { id: string; title: string; locale: string }) {
  const entry = catalogueEntries.changes({ id, title, locale });
  return (
    <a className="text-sm text-primary underline underline-offset-4" href={entry.href}>
      {entry.label}
    </a>
  );
}
