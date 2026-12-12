import { InvalidHostedStructureError, type HostedChapterTarget } from './hosted-chapters-model.ts';
import { HostedPublicationStagingConflictError } from './hosted-publication-staging-model.ts';
import { hostedDocumentId, hostedSourceKey, hostedTargetFromKey, validateHostedTarget } from './hosted-target.ts';

export type StagedTargetIdentity = Readonly<{
  source_key: string;
  document_id: string;
  target_revision_id: string;
  sha256: string;
}>;

export function stagedTargetFields(target: HostedChapterTarget): StagedTargetIdentity {
  return {
    source_key: hostedSourceKey(target),
    document_id: hostedDocumentId(target),
    target_revision_id: target.revisionId,
    sha256: target.sha256,
  };
}

/** Storage and continuation keys are private staging input. Reject a foreign
 * Book or an opening here, before an observation can join the next page. */
export function readStagedTarget(catalogueId: string, row: StagedTargetIdentity): HostedChapterTarget {
  try {
    const target = hostedTargetFromKey(row.source_key, row.document_id, row.target_revision_id, row.sha256);
    validateHostedTarget(target, catalogueId);
    return target;
  } catch (error) {
    if (!(error instanceof InvalidHostedStructureError)) throw error;
    throw new HostedPublicationStagingConflictError('Invalid staged chapter target');
  }
}
