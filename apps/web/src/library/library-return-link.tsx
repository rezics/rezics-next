import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useOperation } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';

export function LibraryReturnLink() {
  const canOpenLibrary = useOperation('library_entry.list');
  return (
    <a
      href={localizeHref(canOpenLibrary ? '/library' : '/')}
      className={buttonVariants({
        variant: 'link',
        className: 'h-auto min-h-11 min-w-11 max-w-full shrink whitespace-normal [overflow-wrap:anywhere]',
      })}
    >
      {canOpenLibrary ? m.library_export_return_library() : m.status_home()}
    </a>
  );
}
