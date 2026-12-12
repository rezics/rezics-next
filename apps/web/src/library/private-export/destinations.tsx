import { ShellPathLink } from '../../shell/path-link';
import { useId } from 'react';
import { Link } from '@tanstack/react-router';
import { useOperation } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import { actionClass } from './controls';
import { buttonVariants } from '@rezics/ui/shadcn/button';

export type ArchiveRecoveryDestination = 'export' | 'collections' | 'entries' | 'progress';

const items: readonly { id: ArchiveRecoveryDestination; href: `/${string}`; label: () => string }[] = [
  { id: 'export', href: '/library/export', label: () => m.library_export_title() },
  { id: 'collections', href: '/library/recover-collections', label: () => m.library_archive_recovery_nav() },
  { id: 'entries', href: '/library/recover-archive', label: () => m.library_archive_title() },
  { id: 'progress', href: '/library/recover-progress', label: () => m.library_archive_progress_title() },
];

/** Each recovery owns its upload/reuse, review and confirmation. Export itself restores nothing. */
export function ArchiveRecoveryDestinations({ current }: { current?: ArchiveRecoveryDestination }) {
  const headingId = useId();
  const exportAdmitted = useOperation('library_export.create');
  if (current === 'export') {
    const destinations = [
      { href: '/library/recover-collections', label: m.library_export_restore_collections() },
      { href: '/library/recover-archive', label: m.library_export_restore_entries() },
      { href: '/library/recover-progress', label: m.library_export_restore_progress() },
    ] as const;
    return (
      <section aria-labelledby={headingId} className="space-y-4 border-t pt-6">
        <h2 id={headingId} className="text-lg font-semibold">
          {m.library_export_restore_heading()}
        </h2>
        <p className="text-sm text-muted-foreground">{m.library_export_restore_help()}</p>
        <nav aria-label={m.library_archive_destinations()} className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
          {destinations.map((item) => (
            <Link
              key={item.href}
              className={buttonVariants({ variant: 'link', className: actionClass })}
              to={item.href}
              search={{}}
              preload={false}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </section>
    );
  }
  return (
    <nav aria-label={m.library_archive_destinations()} className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 border-t pt-3">
      {items
        .filter((item) => item.id !== current && (item.id !== 'export' || exportAdmitted))
        .map((item) => (
          <ShellPathLink
            path={item.href}
            key={item.href}
            className={buttonVariants({ variant: 'link', className: actionClass })}
            href={localizeHref(item.href)}
          >
            {item.label()}
          </ShellPathLink>
        ))}
    </nav>
  );
}
