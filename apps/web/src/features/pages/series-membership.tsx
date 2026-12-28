import { createContext, useMemo, type ReactNode } from 'react';
import { defaultReader, type Reader } from '../../subject/reader';
import { literaryWindow, type LiteraryWindow } from '../catalogue/literary-reader/model';
import type { SubjectPageData } from './page-model';
import { useSubjectCommunityReading } from './subject-community-lifetime';
import { profileRelationWindows } from './profile-relation-windows';

export const SeriesMembershipContext = createContext<(LiteraryWindow & { key: string }) | undefined>(undefined);

/** The overview count and its preview must agree on the current, admitted inverse membership window. */
export function SeriesMembershipProvider({
  page,
  locale,
  reader,
  children,
}: {
  page: SubjectPageData;
  locale: string;
  reader: Reader;
  children: ReactNode;
}) {
  const catalogue = page.catalogue;
  const reading = useSubjectCommunityReading({
    source: page,
    reader: page.requestedReader ?? null,
    descriptor: JSON.stringify([page.subject, page.context?.id, catalogue?.digest, locale]),
    spoiler: reader === defaultReader ? undefined : reader.spoilerLevel,
    suitability: reader === defaultReader ? undefined : reader.suitability,
  });
  const membership = useMemo(() => {
    if (!reading.available || !page.subject || catalogue?.state !== 'released' || !catalogue.definitions) return;
    const property = 'wdt:P179';
    const admitted = catalogue.directions?.some(
      (direction) =>
        direction.state === 'admitted' &&
        direction.property === property &&
        direction.direction === 'inverse' &&
        direction.release === catalogue.digest,
    );
    if (!admitted) return;
    const native = profileRelationWindows(page).find(
      (window) => window.property === property && window.direction === 'inverse',
    );
    if (native) return { ...literaryWindow(native, page.subject, locale, reader), key: reading.key };
  }, [page, reader, catalogue, locale, reading.available, reading.key]);
  return <SeriesMembershipContext.Provider value={membership}>{children}</SeriesMembershipContext.Provider>;
}
