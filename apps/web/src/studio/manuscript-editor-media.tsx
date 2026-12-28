import { useEffect, useMemo, useState } from 'react';
import type { DocumentNode, DocumentSnapshot } from '@rezics/document';
import type { DocumentImageRenderer, ImageUploader, RichTextEditorProps, UploadAttachment } from '@rezics/editor';
import { NativeDocumentImage, type DocumentImagePresentation } from '../threads/document-media';
import { DOCUMENT_MEDIA_LIMIT } from '../threads/document-media-limit';
import { ComposerAttachmentRow } from '../threads/thread-upload-episode/attachment-row';
import type { AttachmentObservation } from '../threads/thread-upload-episode/attachments';
import { createMediaReservationIntent, resumeManuscriptImageUpload, uploadManuscriptImage } from '../threads/upload';
import { UploadRefusal, type MediaReservationIntent } from '../threads/upload-vocabulary';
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

type Reservation = {
  intent: MediaReservationIntent;
  mediaId?: string;
  observation?: AttachmentObservation;
};

/** The editor retains the same occurrence through retries and retires it on dismissal or snapshot publication. */
export function manuscriptUploader(
  visit: ManuscriptEditorVisit,
  binding: ManuscriptBinding,
  catalogueId: string,
): Pick<RichTextEditorProps, 'upload' | 'renderUpload'> {
  const attempts = new WeakMap<UploadAttachment | File, Reservation>();
  const pending = new Set<AbortSignal>();
  const upload: ImageUploader = async (file, attachmentSignal, occurrence) => {
    const signal = AbortSignal.any([attachmentSignal, visit.signal]);
    const active = () => !signal.aborted && visit.isCurrent() && visit.snapshot().phase === 'editing';
    if (!active()) throw new DOMException('Visit ended', 'AbortError');
    const key = occurrence ?? file;
    const reservation: Reservation = attempts.get(key) ?? {
      intent: createMediaReservationIntent(
        { containerId: catalogueId },
        file,
        'manuscript-image',
        binding.viewer.accountId,
        binding.csrfToken,
      ),
    };
    if (reservation.intent.file !== file) throw new UploadRefusal('unavailable');
    attempts.set(key, reservation);
    delete reservation.observation;
    const options = {
      reservation: reservation.intent,
      onStage: (_stage: unknown, mediaId?: string) => {
        if (active() && mediaId) reservation.mediaId = mediaId;
      },
    };
    const release = () => pending.delete(signal);
    try {
      if (sources(visit.snapshot().working.body).length + pending.size >= DOCUMENT_MEDIA_LIMIT)
        throw new UploadRefusal('unavailable');
      pending.add(signal);
      signal.addEventListener('abort', release, { once: true });
      const image = await (reservation.mediaId
        ? resumeManuscriptImageUpload(catalogueId, reservation.mediaId, file, signal, options)
        : uploadManuscriptImage(catalogueId, file, signal, options));
      if (!active()) throw new DOMException('Visit ended', 'AbortError');
      // Insertion can still fail. Retry must check this reservation again, never reserve a second image.
      reservation.mediaId = image.src;
      reservation.observation = { stage: 'insertion' };
      return image;
    } catch (error) {
      if (active()) {
        const refusal = error instanceof UploadRefusal ? error : new UploadRefusal('unavailable');
        if (refusal.mediaId) reservation.mediaId = refusal.mediaId;
        reservation.observation = {
          stage: 'failed',
          refusal,
          recovery: ['rejected', 'type', 'too-large'].includes(refusal.reason)
            ? 'replace'
            : reservation.mediaId
              ? 'known-media'
              : 'exact',
        };
      }
      throw error;
    } finally {
      signal.removeEventListener('abort', release);
      release();
    }
  };
  return {
    upload,
    renderUpload: (attachment, actions) => (
      <ComposerAttachmentRow
        attachment={attachment}
        observation={attempts.get(attachment)?.observation}
        actions={actions}
        current={visit.isCurrent}
      />
    ),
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
