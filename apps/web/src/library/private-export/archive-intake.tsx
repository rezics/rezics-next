import type { ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { actionClass } from './controls';

/** Upload, retry and original-byte custody stay with the receiving route. */
export function ArchiveIntake({
  children,
  source,
  disabled,
  onReuse,
  tooLarge,
}: {
  children: ReactNode;
  source: 'original' | 'completed' | null;
  disabled: boolean;
  onReuse: () => void;
  tooLarge?: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-4 [overflow-wrap:anywhere]">
      {source ? (
        <div className="flex min-w-0 flex-wrap items-center gap-3 border-y py-4">
          <Button type="button" className={actionClass} disabled={disabled || tooLarge} onClick={onReuse}>
            {source === 'original'
              ? m.library_archive_recovery_restart_original()
              : m.library_archive_use_completed_export()}
          </Button>
          {source === 'completed' ? (
            <p className="min-w-0 flex-1 basis-56 text-sm text-muted-foreground">
              {tooLarge ? m.library_archive_progress_oversize() : m.library_archive_completed_export_help()}
            </p>
          ) : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}
