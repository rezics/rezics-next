import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { CompletedArchiveCustody } from './custody';

export type ArchiveIdentity = Pick<CompletedArchiveCustody, 'capturedAt' | 'filename'>;

/** The short download deadline applies to the exporting visit, not the copy held for recovery. */
export function ArchiveIdentity({ capturedAt, filename, expiresAt }: ArchiveIdentity & { expiresAt?: string }) {
  const datetime = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'medium' });
  const local = (timestamp: string) => {
    const time = Date.parse(timestamp);
    return Number.isFinite(time) ? datetime.format(time) : timestamp;
  };
  return (
    <div className="space-y-1 text-sm">
      <p className="font-medium">{m.library_export_captured_at({ value: local(capturedAt) })}</p>
      {expiresAt && <p>{m.library_export_deadline({ time: local(expiresAt) })}</p>}
      <p className="text-muted-foreground wrap-anywhere">{filename}</p>
    </div>
  );
}
