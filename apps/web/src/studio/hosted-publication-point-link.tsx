import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { ShellPathLink } from '../shell/path-link';
import { bookReleaseCopy } from './book-release-copy';
import type { HostedOwnedBook } from './hosted-contract';
import { hostedOwnerBookHref, hostedOwnerBookSearch } from './hosted-inventory';

/** Start a new visit. No selection, draft version or publication intent travels with the link. */
export function HostedPublicationPointLink({ owner, locale }: { owner: HostedOwnedBook; locale: Locale }) {
  return (
    <div>
      <ShellPathLink
        className="studio-skip min-h-11 w-fit font-semibold"
        path="/studio"
        href={localizeHref(hostedOwnerBookHref(owner.item, owner.viewer) + '&points=publish', { locale })}
        search={{ ...hostedOwnerBookSearch(owner.item, owner.viewer), points: 'publish' }}
      >
        {m.studio_point_publication_heading({}, { locale })}
      </ShellPathLink>
      <p className="studio-help">{bookReleaseCopy[locale].one}</p>
    </div>
  );
}
