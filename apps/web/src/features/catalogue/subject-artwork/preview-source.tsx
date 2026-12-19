import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { DocumentImageCredit } from '../../../threads/document-image-credit-text';
import type { DocumentImagePresentation } from '../../../threads/document-media';

type Source = { label: string; credit: NonNullable<DocumentImagePresentation['credit']> };

const SelectedSource = createContext<Source | null>(null);
const PublishSource = createContext<((source: Source | null) => void) | null>(null);

/** A game or software overview has one selected gallery image. Its inspector owns a separate credit. */
export function GallerySourceProvider({ children }: { children: ReactNode }) {
  const [source, publish] = useState<Source | null>(null);
  return (
    <PublishSource.Provider value={publish}>
      <SelectedSource.Provider value={source}>{children}</SelectedSource.Provider>
    </PublishSource.Provider>
  );
}

export function PreviewSource({ label, credit }: Source) {
  const publish = useContext(PublishSource);
  useLayoutEffect(() => {
    if (!publish) return;
    publish({ label, credit });
    return () => publish(null);
  }, [publish, label, credit]);
  return null;
}

export function useGallerySource(locale: string) {
  const source = useContext(SelectedSource);
  return source ? (
    <li>
      <bdi className="me-2">{source.label}</bdi>
      <DocumentImageCredit credit={source.credit} locale={locale} />
    </li>
  ) : null;
}
