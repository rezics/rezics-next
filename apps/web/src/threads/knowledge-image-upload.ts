import {
  createMediaReservationIntent,
  resumeKnowledgeImageUpload,
  uploadKnowledgeImage,
  type KnowledgeImageUploadOptions,
} from './upload';

export function createKnowledgeImageIntent(documentId: string, file: File, viewer: string, credential: string) {
  return createMediaReservationIntent({ containerId: documentId }, file, 'knowledge-image', viewer, credential);
}

export function uploadKnowledgeAttachment(
  documentId: string,
  file: File,
  signal: AbortSignal,
  options: KnowledgeImageUploadOptions,
  mediaId?: string,
) {
  return mediaId
    ? resumeKnowledgeImageUpload(documentId, mediaId, file, signal, options)
    : uploadKnowledgeImage(documentId, file, signal, options);
}
