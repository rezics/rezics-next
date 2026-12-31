import type { VideoSubmission } from '@rezics/definitions/video';

/** Before sending bytes, match the fresh session to the draft that authorized this transfer. */
export function freshVideoSession(draft: VideoSubmission, session: VideoSubmission) {
  return (
    session.state === 'uploading' &&
    session.id === draft.id &&
    session.packageRevisionId === draft.packageRevisionId &&
    session.revision === draft.revision + 1 &&
    session.subjectId === draft.subjectId &&
    session.galleryStorage?.subjectId === draft.galleryStorage?.subjectId &&
    session.galleryStorage?.statementId === draft.galleryStorage?.statementId &&
    session.timelineId === draft.timelineId &&
    session.context === draft.context &&
    session.rights.retainMaster === draft.rights.retainMaster &&
    session.rights.allowEmbed === draft.rights.allowEmbed &&
    session.reservedParts === 0 &&
    session.confirmedParts === 0
  );
}
