import {
  createMediaReservationIntent,
  resumeManuscriptImageUpload,
  uploadManuscriptImage,
  uploadReplyImage,
  type ManuscriptImageUploadOptions,
} from './upload';

export function createManuscriptImageIntent(catalogueId: string, file: File, viewer: string, credential: string) {
  return createMediaReservationIntent({ containerId: catalogueId }, file, 'manuscript-image', viewer, credential);
}

export function uploadManuscriptAttachment(
  catalogueId: string,
  file: File,
  signal: AbortSignal,
  options: ManuscriptImageUploadOptions,
  mediaId?: string,
) {
  return mediaId
    ? resumeManuscriptImageUpload(catalogueId, mediaId, file, signal, options)
    : uploadManuscriptImage(catalogueId, file, signal, options);
}

/** A saved Studio draft already has a thread. It never reserves a future thread. */
export function uploadDraftImage(threadId: string, file: File, signal: AbortSignal) {
  return uploadReplyImage(threadId, file, signal);
}
