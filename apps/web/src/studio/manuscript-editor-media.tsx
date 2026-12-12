import { useEffect, useMemo, useState } from 'react';
import type { DocumentNode, DocumentSnapshot } from '@rezics/document';
import type { DocumentImageRenderer, ImageUploader } from '@rezics/editor';
import { NativeDocumentImage, type DocumentImagePresentation } from '../threads/document-media';
import { DOCUMENT_MEDIA_LIMIT } from '../threads/document-media-limit';
import {
  createMediaReservationIntent,
  resumeManuscriptImageUpload,
  uploadManuscriptImage,
  type MediaReservationIntent,
} from '../threads/upload';
import type { ManuscriptView } from './manuscript-contract';
import { exactTarget, type ManuscriptBinding, type ManuscriptEditorVisit } from './manuscript-editor-visit';
import { readManuscriptImages } from './manuscript-editor-media-read';

function sources(body: DocumentSnapshot) {
  const ids = new Set<string>();
  function walk(node: DocumentNode) {
    if (node.type === 'image' && typeof node.attrs?.src === 'string') ids.add(node.attrs.src);
    node.content?.forEach(walk);
  }
  walk(body.doc);
  return [...ids];
}

/** Reuse only references still available through the exact private version. */
export async function manuscriptImagesAvailable(
  binding: ManuscriptBinding,
  view: ManuscriptView,
  signal: AbortSignal,
) {
  const ids = sources(view.body);
  if (!ids.length) return true;
  if (ids.length > DOCUMENT_MEDIA_LIMIT) return false;
  const images = await readManuscriptImages({
    data: { expectedViewer: binding.viewer, target: exactTarget(view), ids },
    signal,
  });
  return ids.every((id) => images.some((image) => image.id === id));
}

type Reservation = { intent: MediaReservationIntent; mediaId?: string };

/** Attachment retries stay bound to the same File, occurrence, credential and catalogue. */
export function manuscriptUploader(
  visit: ManuscriptEditorVisit,
  binding: ManuscriptBinding,
  catalogueId: string,
): ImageUploader {
  const attempts = new WeakMap<File, Map<string, Reservation>>();
  let pending = 0;
  return async (file, signal, occurrence) => {
    const active = () => !signal.aborted && visit.isCurrent() && visit.snapshot().phase === 'editing';
    if (!active()) throw new DOMException('Visit ended', 'AbortError');
    if (sources(visit.snapshot().working.body).length + pending >= DOCUMENT_MEDIA_LIMIT)
      throw new Error('Manuscript image limit reached');
    let uploads = attempts.get(file);
    if (!uploads) {
      uploads = new Map();
      attempts.set(file, uploads);
    }
    const key = occurrence?.id ?? '';
    let attempt = uploads.get(key);
    if (!attempt) {
      attempt = {
        intent: createMediaReservationIntent(
          { containerId: catalogueId },
          file,
          'manuscript-image',
          binding.viewer.accountId,
          binding.csrfToken,
        ),
      };
      uploads.set(key, attempt);
    }
    const reservation = attempt;
    const options = {
      reservation: reservation.intent,
      onStage: (_stage: unknown, mediaId?: string) => {
        if (mediaId) reservation.mediaId = mediaId;
      },
    };
    pending++;
    try {
      const image = await (reservation.mediaId
        ? resumeManuscriptImageUpload(catalogueId, reservation.mediaId, file, signal, options)
        : uploadManuscriptImage(catalogueId, file, signal, options));
      if (!active()) throw new DOMException('Visit ended', 'AbortError');
      uploads.delete(key);
      return image;
    } finally {
      pending--;
    }
  };
}

/** Before a save the shared editor owns the local File preview. Only an exact read can replace it. */
export function useManuscriptImages(
  binding: Pick<ManuscriptBinding, 'viewer' | 'locale'>,
  saved: ManuscriptView | null,
  current: () => boolean,
): DocumentImageRenderer {
  const [page, setPage] = useState<{ view: ManuscriptView; images: Map<string, DocumentImagePresentation> }>();
  const { viewer, locale } = binding;
  useEffect(() => {
    if (!saved || !current()) return;
    const ids = sources(saved.body);
    if (!ids.length || ids.length > DOCUMENT_MEDIA_LIMIT) return;
    const request = new AbortController();
    void readManuscriptImages({
      data: { expectedViewer: viewer, target: exactTarget(saved), ids },
      signal: request.signal,
    })
      .then((images) => {
        if (current() && !request.signal.aborted)
          setPage({ view: saved, images: new Map(images.map((image) => [image.id, image])) });
      })
      .catch(() => {
        /* Unavailable images retain the document's alt text. */
      });
    return () => request.abort();
  }, [viewer, saved, current]);
  return useMemo<DocumentImageRenderer>(
    () => (occurrence) => {
      if (!saved || page?.view !== saved || !current()) return null;
      const image = page.images.get(occurrence.src);
      if (!image) return null;
      return (
        <NativeDocumentImage
          image={image}
          mediaId={image.id}
          occurrence={occurrence}
          alt={occurrence.alt}
          locale={locale}
        />
      );
    },
    [page, saved, locale, current],
  );
}
