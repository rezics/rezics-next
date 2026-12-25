import { createContext, useContext, useState, type ReactNode } from 'react';
import { canonicalMediaId } from '../subject-artwork/read';

export function galleryItemHref(href: string, id: string) {
  return canonicalMediaId(id) ? href.split('#')[0] + '#media-' + id : href;
}

const Selected = createContext<string | undefined>(undefined);
const Choose = createContext<((id: string | undefined) => void) | undefined>(undefined);

/** The compact Subject header and the active gallery share a visit, not the browser session. */
export function GalleryReturn({ children }: { children: ReactNode }) {
  const [selection, choose] = useState<string>();
  return (
    <Choose value={choose}>
      <Selected value={selection}>{children}</Selected>
    </Choose>
  );
}

export function useGalleryOverviewHref(href: string) {
  const id = useContext(Selected);
  return id ? galleryItemHref(href, id) : href;
}

export function useGallerySelection() {
  return useContext(Choose);
}
