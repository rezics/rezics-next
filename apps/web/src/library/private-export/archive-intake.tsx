import { useId, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { ArchiveIdentity } from './archive-identity';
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
  source: { originalName: string } | ArchiveIdentity | null;
  disabled: boolean;
  onReuse: () => void;
  tooLarge?: boolean;
}) {
  const identity = useId();
  const original = source !== null && 'originalName' in source;
  const basename = original ? source.originalName.split(/[\\/]/).pop() : null;
  return (
    <div className="grid min-w-0 gap-4 [overflow-wrap:anywhere]">
      {source ? (
        <div className="flex min-w-0 flex-wrap items-center gap-3 border-y py-4">
          {original ? (
            basename ? (
              <bdi id={identity} className="min-w-0 flex-1 basis-48 wrap-anywhere text-sm font-medium">
                {basename}
              </bdi>
            ) : null
          ) : (
            <div id={identity} className="min-w-0 flex-1 basis-72 space-y-2">
              <ArchiveIdentity capturedAt={source.capturedAt} filename={source.filename} />
              <p className="text-sm text-muted-foreground">
                {tooLarge ? m.library_archive_progress_oversize() : m.library_archive_completed_export_help()}
              </p>
            </div>
          )}
          <Button
            type="button"
            className={actionClass}
            aria-describedby={original && !basename ? undefined : identity}
            disabled={disabled || tooLarge}
            onClick={onReuse}
          >
            {original ? m.library_archive_recovery_restart_original() : m.library_archive_use_completed_export()}
          </Button>
        </div>
      ) : null}
      {children}
    </div>
  );
}
