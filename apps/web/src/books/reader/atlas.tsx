import type { DocumentExtensionOccurrence } from '@rezics/editor/reader';
import { lazy, Suspense } from 'react';
import { atlasBlock } from '../../atlas/embed-model';

const AtlasEmbed = lazy(() => import('../../atlas/embed').then(({ AtlasEmbed }) => ({ default: AtlasEmbed })));

export function bookAtlasReference(occurrence: DocumentExtensionOccurrence) {
  return occurrence.inline ? null : atlasBlock({ type: 'extensionBlock', attrs: occurrence });
}

function bookAtlas(occurrence: DocumentExtensionOccurrence, editing: boolean) {
  const view = bookAtlasReference(occurrence);
  return view ? (
    <Suspense fallback={occurrence.fallback}>
      <AtlasEmbed view={view} editing={editing} />
    </Suspense>
  ) : null;
}

export function renderBookAtlas(occurrence: DocumentExtensionOccurrence) {
  return bookAtlas(occurrence, false);
}

export function previewBookAtlas(occurrence: DocumentExtensionOccurrence) {
  return bookAtlas(occurrence, true);
}
