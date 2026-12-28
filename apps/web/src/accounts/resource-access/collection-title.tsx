import { createContext, useEffect, useState, type ReactNode } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import type { AccessIO } from './data';
import type { AccessSnapshot } from './model';
import { reviewWithin } from './read';

type Label = { title: string; preview: string; curator: string | null };
export const CollectionTitle = createContext<Label | null | undefined>(null);

/** The sheet has a fixed header. Leave room for the actions and keep differences at either end. */
function collectionLabel(title: string, curator: string | null): Label {
  const text = Array.from(title);
  const preview = text.length <= 48 ? title : text.slice(0, 32).join('') + '…' + text.slice(-15).join('');
  return { title, preview, curator };
}

/** Share one optional Library read across the admitted window, including its portals. */
export function AccessCollection({
  page,
  io,
  children,
}: {
  page: AccessSnapshot | null;
  io: AccessIO;
  children: ReactNode;
}) {
  const locale = getLocale();
  const [result, setResult] = useState<{ page: AccessSnapshot; locale: string; label: Label | null }>();
  useEffect(() => {
    setResult(undefined);
    const read = io.collection;
    if (!read || page?.resource.type !== 'library.collection') return;
    const caller = new AbortController();
    const { id } = page.resource;
    void reviewWithin((signal) => read(page.authority.accountId, id, signal), caller.signal)
      .catch(() => null)
      .then((choice) => {
        if (caller.signal.aborted || io.isCurrent?.() === false) return;
        const label = choice?.id === id && choice.title?.trim() ? collectionLabel(choice.title, choice.detail) : null;
        setResult({ page, locale, label });
      });
    return () => caller.abort();
  }, [page, io, locale]);

  const label = result && result.page === page && result.locale === locale ? result.label : undefined;
  return <CollectionTitle.Provider value={io.collection ? label : null}>{children}</CollectionTitle.Provider>;
}
