import { useEffect, useRef } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { History } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { catalogueEntries, subjectHistoryHref } from './catalogue-entry';

export function SubjectHistoryLink(address: Parameters<typeof subjectHistoryHref>[0]) {
  const location = useLocation();
  const trigger = useRef<HTMLAnchorElement>(null);
  const href = subjectHistoryHref(address, location.publicHref);
  useEffect(() => {
    const link = trigger.current;
    const state = location.state;
    if (!link || !('historyOrigin' in state) || state.historyOrigin !== address.id) return;
    const doc = link.ownerDocument;
    const frame = requestAnimationFrame(() => {
      if (!link.isConnected || (doc.activeElement !== doc.body && doc.activeElement !== link)) return;
      const tools = link.closest<HTMLDetailsElement>('details[data-slot="reading-overview-tools"]');
      if (tools) tools.open = true;
      link.focus({ preventScroll: true });
      link.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [location.state, address.id]);
  if (!href) return null;
  return (
    <Link
      ref={trigger}
      to={href as never}
      className={buttonVariants({
        variant: 'ghost',
        size: 'sm',
        className: 'ui-control-sm',
      })}
    >
      <History aria-hidden="true" />
      {m.wikientry_history({}, { locale: address.locale as never })}
    </Link>
  );
}

export function SubjectChangesLink({ id, title, locale }: { id: string; title: string; locale: string }) {
  const entry = catalogueEntries.changes({ id, title, locale });
  return (
    <a
      className="inline-flex ui-touch-target min-h-9 items-center text-sm text-primary underline underline-offset-4"
      href={entry.href}
    >
      {entry.label}
    </a>
  );
}
