import { ShellPathLink } from '../../shell/path-link';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { importLibraryReturnHref } from '../showcase-import-return/address';
import { buttonVariants } from '@rezics/ui/shadcn/button';

export function ImportReturn({ currentLibrary = false }: { currentLibrary?: boolean }) {
  return (
    <ShellPathLink
      className={buttonVariants({
        variant: 'link',
        className: 'ui-control shrink',
      })}
      path={currentLibrary ? undefined : '/library'}
      href={currentLibrary ? importLibraryReturnHref(getLocale()) : `/${getLocale()}/library`}
    >
      {m.library_anilist_return_library()}
    </ShellPathLink>
  );
}
