import { createUsePuck } from '@puckeditor/core';
import type { CompositionDocument, CompositionRegistry } from '@rezics/composition';
import { useCallback, useMemo } from 'react';
import { bookSourceLists, bookSources, toComposition, type PageEditorData } from './editor-config';

const useEditor = createUsePuck();

/** Sibling edits can invalidate a feed. Watch the whole draft and use the same conversion on a live click. */
export function useDraftBookSources(registry: CompositionRegistry, locale: string) {
  const data = useEditor((state) => state.appState.data);
  const readDraft = useCallback((page: typeof data) => toComposition(page as PageEditorData, registry), [registry]);
  const document = useMemo(() => readDraft(data), [data, readDraft]);
  const sources = useMemo(() => bookSources(registry, document, locale), [registry, document, locale]);
  return { data, document, sources, readDraft };
}

/** Membership needs neither translated labels nor a replacement when the chosen list disappears. */
export function hasBookSource(registry: CompositionRegistry, document: CompositionDocument, source: string) {
  for (const { props } of bookSourceLists(registry, document)) {
    if (props.id === source) return true;
  }
  return false;
}
