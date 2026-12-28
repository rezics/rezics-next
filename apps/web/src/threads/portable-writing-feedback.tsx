import { m } from '../paraglide/messages.js';
import { portableWritingLimits, type PortableErrorCode, type WritingRepairs } from './portable-writing';

export const writingActionClass = 'ui-control leading-snug';

export function WritingRepairNotice({ repairs }: { repairs: WritingRepairs }) {
  if (!repairs.attachments && !repairs.components && !repairs.links && !repairs.mentions) return null;
  return (
    <div role="status" className="space-y-2 text-sm">
      {repairs.attachments > 0 ? <p>{m.thread_portable_attachments({ count: repairs.attachments })}</p> : null}
      {repairs.components > 0 ? <p>{m.thread_portable_components({ count: repairs.components })}</p> : null}
      {repairs.mentions ? <p>{m.thread_portable_mentions({ count: repairs.mentions })}</p> : null}
      {repairs.links > 0 ? <p>{m.thread_portable_links({ count: repairs.links })}</p> : null}
    </div>
  );
}

export function portableErrorText(code: PortableErrorCode): string {
  switch (code) {
    case 'type':
      return m.thread_portable_error_type();
    case 'size':
      return m.thread_portable_error_size({ bytes: portableWritingLimits.fileBytes });
    case 'read':
      return m.thread_portable_error_read();
    case 'json':
      return m.thread_portable_error_json();
    case 'document':
      return m.thread_portable_error_document();
    case 'depth':
      return m.thread_portable_error_depth({ depth: portableWritingLimits.depth });
    case 'expanded':
      return m.thread_portable_error_expanded({ bytes: portableWritingLimits.snapshotBytes });
    case 'changed':
      return m.thread_portable_error_changed();
    case 'busy':
      return m.thread_portable_error_busy();
    case 'pending':
      return m.thread_portable_error_pending();
    case 'recovery':
      return m.thread_portable_error_recovery();
    case 'download':
      return m.thread_portable_error_download();
    case 'copy':
      return m.thread_portable_error_copy();
  }
}
