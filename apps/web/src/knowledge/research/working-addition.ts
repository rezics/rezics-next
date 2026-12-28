import { samePassage, sharedSourceLimit } from '../public-reference';
import { knowledgePublicDisclosure, sameKnowledgeRequest } from '../public-read';
import { researchTarget } from './draft';
import { checkSource, duplicate, pendingSource, priorReading, type Source } from './evidence';

// Match the closest reading in this comparison. Neither a title nor a file's
// opinion identifies a publication, a revision or a passage.
export function relatedReading(local: Source[], row: Source) {
  const { request } = row;
  const index = local.findIndex((item) => samePassage(item.request, request));
  if (index !== -1) {
    return { index, kind: sameKnowledgeRequest(local[index]!.request, request) ? 'duplicate' : 'mismatch' } as const;
  }
  const other = local.findIndex(
    (item) => item.request.documentId === request.documentId && item.request.revisionId === request.revisionId,
  );
  if (other !== -1) {
    const pin = local[other]!.request.citation;
    const same = pin?.publicationId === request.citation?.publicationId && pin?.sha256 === request.citation?.sha256;
    return { index: other, kind: same ? 'passage' : 'mismatch' } as const;
  }
  const paper = local.findIndex((item) => item.request.documentId === request.documentId);
  return paper === -1 ? null : ({ index: paper, kind: 'revision' } as const);
}

export function canAddReading(local: Source[], row: Source) {
  const match = relatedReading(local, row);
  return !!row.document && match?.kind !== 'duplicate' && match?.kind !== 'mismatch';
}

export async function checkWorkingSource(row: Source): Promise<Source> {
  const fresh = await checkSource(row);
  if (
    fresh.document &&
    (!sameKnowledgeRequest(row.request, fresh.request) || !researchTarget(row.request, fresh.document))
  )
    return { ...pendingSource(row), failure: 'missing' };
  return fresh;
}

export type Addition = { existing: Source[]; added: Source[] };

// Recheck the combined set before changing anything. Keep an old, unavailable
// position unavailable until its owner retries it. A new refusal cancels the batch.
export async function confirmAddition(
  local: Source[],
  selected: Source[],
  keepWriting: boolean,
): Promise<Addition | 'recheck'> {
  if (
    !selected.length ||
    selected.length + local.length > sharedSourceLimit ||
    selected.some((row, i) => !canAddReading(local, row) || duplicate(selected.slice(0, i), row.request))
  )
    return 'recheck';

  const batch = [...local, ...selected];
  const checked = await Promise.all(batch.map((row) => (row.document ? checkWorkingSource(row) : row)));
  const changed = checked.map((fresh, i) => {
    const before = batch[i]!.document;
    return (
      !!before && (!fresh.document || knowledgePublicDisclosure(fresh.document) !== knowledgePublicDisclosure(before))
    );
  });
  const existing = checked.slice(0, local.length);
  if (changed.some(Boolean)) {
    // A lost file reading can be checked again in the dialog. A lost local
    // reading must retire in the workbench, including its previous disclosure.
    if (!changed.slice(0, local.length).some(Boolean)) return 'recheck';
    return {
      existing: existing.map((row, i) => {
        if (!changed[i] || !row.finding) return row;
        const { finding, ...rest } = row;
        return { ...rest, previousFinding: finding };
      }),
      added: [],
    };
  }
  const added = checked.slice(local.length).map((row): Source => ({
    ...(keepWriting ? priorReading(row) : { request: row.request, comment: '' }),
    document: row.document!,
  }));
  return { existing, added };
}
