import { createContext, useContext, useState, type ReactNode } from 'react';
import { zoneSubjectVisitReturn } from '../../../zones/visit';
import { canonicalMediaId } from '../subject-artwork/read';

export function galleryItemHref(href: string, id: string) {
  return canonicalMediaId(id) ? href.split('#')[0] + '#media-' + id : href;
}

const Selected = createContext<string | undefined>(undefined);
const Choose = createContext<((id: string | undefined) => void) | undefined>(undefined);
const GalleryAddress = createContext<string | undefined>(undefined);

/** The compact Subject header and the active gallery share a visit, not the browser session. */
export function GalleryReturn({ children, currentHref }: { children: ReactNode; currentHref?: string | undefined }) {
  const [selection, choose] = useState<string>();
  return (
    <Choose value={choose}>
      <Selected value={selection}>
        <GalleryAddress value={currentHref}>{children}</GalleryAddress>
      </Selected>
    </Choose>
  );
}

/** The full Gallery has its own frame. An overview rail shares its enclosing Subject's address. */
export function useZoneGalleryOrigin(overviewHref: string | undefined, subject: string, locale: string) {
  const href = useContext(GalleryAddress) ?? overviewHref;
  if (href?.startsWith('/' + locale + '/zones/'))
    return zoneSubjectVisitReturn(href.split('#', 1)[0]!, subject, locale);
}

export function useGalleryOverviewHref(href: string) {
  const id = useContext(Selected);
  return id ? galleryItemHref(href, id) : href;
}

export function useGallerySelection() {
  return useContext(Choose);
}
