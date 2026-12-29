import { canonicalLanguageKey } from '@rezics/definitions/language';
import type { Actor } from '../../request/access.ts';
import { ContentNotFoundError } from '../reads.ts';
import { validateHostedTarget } from '../hosted-target.ts';
import {
  InvalidHostedStructureError,
  type HostedDependencies,
  type HostedOccurrenceView,
  type HostedRevisionView,
} from '../hosted-chapters-model.ts';
import { resolveHostedOccurrence, resolveHostedOccurrenceMetadata } from '../hosted-chapters-reads.ts';
import { readHostedReadingSubjectAssociation } from '../hosted-reading-association.ts';
import {
  hostedChapterAddress,
  matchesHostedReadingTarget,
  type HostedChapterAddress,
  type HostedReadingMetadata,
  type HostedReadingPort,
  type HostedReadingResume,
  type HostedReadingValidation,
} from '../../library/contract/hosted-reading.ts';
import { hostedChapterShape, hostedReadingUnavailable } from '../hosted-reading-shape.ts';

export {
  hostedReadingPositionIsBounded,
  hostedReadingSelectionShape,
  hostedReadingUnavailable,
} from '../hosted-reading-shape.ts';

function exactSelection(address: HostedChapterAddress) {
  return {
    revisionId: address.publicationRevisionId,
    kind: 'publication' as const,
    ...('targetDocumentId' in address
      ? { targetDocumentId: address.targetDocumentId }
      : { targetPostId: address.targetPostId }),
    targetRevisionId: address.targetRevisionId,
    targetSha256: address.targetSha256,
    ...(address.bodyLanguage === undefined ? {} : { language: address.bodyLanguage }),
  };
}

/** Keep the metadata and byte paths on the same exact publication, occurrence and source variant. */
function exactMetadata(
  address: HostedChapterAddress,
  value: HostedRevisionView & { occurrence: HostedOccurrenceView },
): HostedReadingMetadata {
  const { occurrence } = value;
  if (
    value.catalogueId !== address.catalogueId ||
    value.kind !== 'publication' ||
    value.revisionId !== address.publicationRevisionId ||
    occurrence.occurrenceId !== address.occurrenceId
  )
    return hostedReadingUnavailable(address.occurrenceId);
  if (occurrence.availability !== 'available' || occurrence.kind !== 'chapter')
    return hostedReadingUnavailable(address.occurrenceId, occurrence.kind);
  const { target } = occurrence;
  validateHostedTarget(target, address.catalogueId);
  if (
    (address.bodyLanguage !== undefined && occurrence.selectedLanguage !== address.bodyLanguage) ||
    !matchesHostedReadingTarget(address, target)
  )
    return hostedReadingUnavailable(address.occurrenceId, 'chapter');
  return {
    availability: 'available',
    occurrenceId: occurrence.occurrenceId,
    parentId: occurrence.parentId,
    position: occurrence.position,
    kind: 'chapter',
    title: occurrence.title,
    ...(occurrence.selectedLanguage == null ? {} : { bodyLanguage: occurrence.selectedLanguage }),
    target,
  };
}

async function resolve(
  deps: HostedDependencies,
  actor: Actor,
  address: HostedChapterAddress,
  deadline: number,
  expectedOpeningRevisionId?: string,
): Promise<HostedReadingResume> {
  try {
    const result = await resolveHostedOccurrence(
      deps,
      address.catalogueId,
      address.occurrenceId,
      exactSelection(address),
      { actor, deadline, ...(expectedOpeningRevisionId === undefined ? {} : { expectedOpeningRevisionId }) },
    );
    const metadata = exactMetadata(address, result.value);
    if (metadata.availability !== 'available') return metadata;
    const { document } = result.value;
    if (!document || document.sha256 !== address.targetSha256)
      return hostedReadingUnavailable(address.occurrenceId, 'chapter');
    // Library resume has its own closed body contract.
    const { encoding, canonicalBytes, sha256, authorId, licence, byline } = document;
    return {
      ...metadata,
      document: {
        encoding,
        canonicalBytes,
        sha256,
        authorId,
        licence,
        ...(byline
          ? { byline: { label: byline.label, ...(byline.subjectId ? { subjectId: byline.subjectId } : {}) } }
          : {}),
      },
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError || error instanceof InvalidHostedStructureError)
      return hostedReadingUnavailable(address.occurrenceId);
    throw error;
  }
}

async function resolveMetadata(
  deps: HostedDependencies,
  actor: Actor,
  address: HostedChapterAddress,
  deadline: number,
  expectedOpeningRevisionId?: string,
): Promise<HostedReadingMetadata> {
  try {
    const result = await resolveHostedOccurrenceMetadata(
      deps,
      address.catalogueId,
      address.occurrenceId,
      exactSelection(address),
      { actor, deadline, ...(expectedOpeningRevisionId === undefined ? {} : { expectedOpeningRevisionId }) },
    );
    return exactMetadata(address, result.value);
  } catch (error) {
    if (error instanceof ContentNotFoundError || error instanceof InvalidHostedStructureError)
      return hostedReadingUnavailable(address.occurrenceId);
    throw error;
  }
}

/** Content mapper for Library hosted reading. Validates exact publication selections
 * before save and rechecks current catalogue/target Access on resume. */
export function createNativeHostedReadingPort(deps: HostedDependencies): HostedReadingPort {
  const port: HostedReadingPort = {
    async readCurrentChapter(actor, { subjectId, catalogueId, occurrenceId, languages }, deadline) {
      const context = { actor: actor as Actor, deadline };
      const preferred = new Set(languages?.map(canonicalLanguageKey));
      preferred.delete(null);
      try {
        const { value } = await resolveHostedOccurrenceMetadata(
          deps,
          catalogueId,
          occurrenceId,
          { kind: 'publication', ...(preferred.size ? { preferredLanguages: [...preferred].join(',') } : {}) },
          context,
        );
        const { occurrence } = value;
        if (
          value.catalogueId !== catalogueId ||
          value.kind !== 'publication' ||
          !value.sourceRevisionId ||
          occurrence.occurrenceId !== occurrenceId ||
          occurrence.availability !== 'available' ||
          occurrence.kind !== 'chapter'
        )
          return null;
        validateHostedTarget(occurrence.target, catalogueId);
        // Check the Subject and current publication together. Switching an
        // opening can remove this Subject without changing any chapter.
        const current = await readHostedReadingSubjectAssociation(
          deps,
          context.actor,
          subjectId,
          catalogueId,
          deadline,
        );
        if (current?.publicationId !== value.revisionId) return null;
        return {
          occurrenceId,
          releaseRevisionId: value.revisionId,
          title: occurrence.title,
          language: occurrence.selectedLanguage ?? null,
          ...('documentId' in occurrence.target
            ? { targetDocumentId: occurrence.target.documentId }
            : { targetPostId: occurrence.target.postId }),
          targetRevisionId: occurrence.target.revisionId,
          targetSha256: occurrence.target.sha256,
        };
      } catch (error) {
        if (error instanceof ContentNotFoundError || error instanceof InvalidHostedStructureError) return null;
        throw error;
      }
    },
    async validateSelection(actor, selection, deadline): Promise<HostedReadingValidation> {
      if (!hostedChapterShape(selection)) return { ok: false, reason: 'invalid_selection' };
      const current = await readHostedReadingSubjectAssociation(
        deps,
        actor as Actor,
        selection.subjectId,
        selection.catalogueId,
        deadline,
      );
      if (!current) return { ok: false, reason: 'unavailable' };
      const resume = await resolve(deps, actor as Actor, selection, deadline, current.openingRevisionId);
      if (resume.availability !== 'available')
        return { ok: false, reason: resume.kind === 'unknown' ? 'not_found' : 'unavailable' };
      return { ok: true, address: hostedChapterAddress(selection) };
    },
    async validateMetadataSelection(actor, selection, deadline) {
      if (!hostedChapterShape(selection)) return { ok: false, reason: 'invalid_selection' };
      const { subjectId } = selection;
      const address = hostedChapterAddress(selection);
      const current = await readHostedReadingSubjectAssociation(
        deps,
        actor as Actor,
        subjectId,
        address.catalogueId,
        deadline,
      );
      if (!current) return { ok: false, reason: 'unavailable' };
      const metadata = await resolveMetadata(deps, actor as Actor, address, deadline, current.openingRevisionId);
      if (metadata.availability !== 'available') return { ok: false, reason: 'unavailable' };
      return {
        ok: true,
        address: {
          ...address,
          ...(metadata.bodyLanguage === undefined ? {} : { bodyLanguage: metadata.bodyLanguage }),
        },
      };
    },
    async resolveExact(actor, address, deadline): Promise<HostedReadingResume> {
      if (!hostedChapterShape(address)) return hostedReadingUnavailable(address.occurrenceId);
      return resolve(deps, actor as Actor, address, deadline);
    },
    async readMetadata(actor, address, deadline): Promise<HostedReadingMetadata> {
      if (!hostedChapterShape(address)) return hostedReadingUnavailable(address.occurrenceId);
      return resolveMetadata(deps, actor as Actor, address, deadline);
    },
  };
  return port;
}
