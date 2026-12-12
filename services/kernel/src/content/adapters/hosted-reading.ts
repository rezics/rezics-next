import { canonicalLanguageKey } from '@rezics/definitions/language';
import type { Actor } from '../../request/access.ts';
import { ContentNotFoundError } from '../reads.ts';
import { InvalidHostedStructureError } from '../hosted-chapters-model.ts';
import {
  readHostedCatalogue,
  resolveHostedOccurrence,
  resolveHostedOccurrenceMetadata,
} from '../hosted-chapters-reads.ts';
import type { HostedDependencies } from '../hosted-chapters-model.ts';
import { hasHostedReadingSubjectAssociation } from '../hosted-reading-association.ts';
import {
  hostedChapterAddress,
  type HostedChapterAddress,
  type HostedReadingMetadata,
  type HostedReadingPort,
  type HostedReadingResume,
  type HostedReadingValidation,
} from '../../library/contract/hosted-reading.ts';
import { hostedReadingUnavailable } from '../hosted-reading-shape.ts';

export {
  hostedReadingPositionIsBounded,
  hostedReadingSelectionShape,
  hostedReadingUnavailable,
} from '../hosted-reading-shape.ts';

function hostedChapterShape(address: HostedChapterAddress): boolean {
  return (
    typeof address.catalogueId === 'string' &&
    typeof address.publicationRevisionId === 'string' &&
    typeof address.occurrenceId === 'string' &&
    typeof address.targetPostId === 'string' &&
    typeof address.targetRevisionId === 'string' &&
    (address.bodyLanguage === undefined ||
      (typeof address.bodyLanguage === 'string' && canonicalLanguageKey(address.bodyLanguage) === address.bodyLanguage)) &&
    typeof address.targetSha256 === 'string' &&
    /^[0-9a-f]{64}$/.test(address.targetSha256)
  );
}

function unavailable(occurrenceId: string, kind: HostedReadingResume['kind'] = 'unknown'): HostedReadingResume {
  return hostedReadingUnavailable(occurrenceId, kind);
}

async function resolve(
  deps: HostedDependencies,
  actor: Actor,
  address: HostedChapterAddress,
  deadline: number,
): Promise<HostedReadingResume> {
  try {
    const result = await resolveHostedOccurrence(
      deps,
      address.catalogueId,
      address.occurrenceId,
      {
        revisionId: address.publicationRevisionId,
        kind: 'publication',
        targetPostId: address.targetPostId,
        targetRevisionId: address.targetRevisionId,
        targetSha256: address.targetSha256,
        ...(address.bodyLanguage === undefined ? {} : { language: address.bodyLanguage }),
      },
      { actor, deadline },
    );
    const occurrence = result.value.occurrence;
    if (result.value.revisionId !== address.publicationRevisionId || occurrence.occurrenceId !== address.occurrenceId)
      return unavailable(address.occurrenceId);
    if (occurrence.availability !== 'available' || occurrence.kind !== 'chapter' || !result.value.document)
      return unavailable(address.occurrenceId, occurrence.kind);
    if (
      (address.bodyLanguage !== undefined && occurrence.selectedLanguage !== address.bodyLanguage) ||
      occurrence.target.postId !== address.targetPostId ||
      occurrence.target.revisionId !== address.targetRevisionId ||
      occurrence.target.sha256 !== address.targetSha256 ||
      result.value.document.sha256 !== address.targetSha256
    )
      return unavailable(address.occurrenceId, 'chapter');
    return {
      availability: 'available',
      occurrenceId: occurrence.occurrenceId,
      parentId: occurrence.parentId,
      position: occurrence.position,
      kind: 'chapter',
      title: occurrence.title,
      ...(occurrence.selectedLanguage == null ? {} : { bodyLanguage: occurrence.selectedLanguage }),
      target: occurrence.target,
      document: result.value.document,
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError || error instanceof InvalidHostedStructureError)
      return unavailable(address.occurrenceId);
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
          !value.sourceRevisionId ||
          occurrence.occurrenceId !== occurrenceId ||
          occurrence.availability !== 'available' ||
          occurrence.kind !== 'chapter' ||
          !(await hasHostedReadingSubjectAssociation(deps, context.actor, subjectId, catalogueId, deadline))
        )
          return null;
        // An exact occurrence in a former publication can remain readable after withdrawal.
        const current = await readHostedCatalogue(deps, catalogueId, { kind: 'publication' }, context);
        if (current.value.revisionId !== value.revisionId) return null;
        return {
          occurrenceId,
          releaseRevisionId: value.revisionId,
          title: occurrence.title,
          language: occurrence.selectedLanguage ?? null,
          targetPostId: occurrence.target.postId,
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
      if (
        !(await hasHostedReadingSubjectAssociation(
          deps,
          actor as Actor,
          selection.subjectId,
          selection.catalogueId,
          deadline,
        ))
      )
        return { ok: false, reason: 'unavailable' };
      const resume = await resolve(deps, actor as Actor, selection, deadline);
      if (resume.availability !== 'available')
        return { ok: false, reason: resume.kind === 'unknown' ? 'not_found' : 'unavailable' };
      return { ok: true, address: hostedChapterAddress(selection) };
    },
    async validateMetadataSelection(actor, selection, deadline) {
      if (!hostedChapterShape(selection)) return { ok: false, reason: 'invalid_selection' };
      const { subjectId } = selection;
      const address = hostedChapterAddress(selection);
      if (!(await hasHostedReadingSubjectAssociation(deps, actor as Actor, subjectId, address.catalogueId, deadline)))
        return { ok: false, reason: 'unavailable' };
      const metadata = await port.readMetadata(actor, address, deadline);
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
      if (!hostedChapterShape(address)) return unavailable(address.occurrenceId);
      return resolve(deps, actor as Actor, address, deadline);
    },
    async readMetadata(actor, address, deadline): Promise<HostedReadingMetadata> {
      if (!hostedChapterShape(address)) return hostedReadingUnavailable(address.occurrenceId);
      try {
        const result = await resolveHostedOccurrenceMetadata(
          deps,
          address.catalogueId,
          address.occurrenceId,
          {
            revisionId: address.publicationRevisionId,
            kind: 'publication',
            targetPostId: address.targetPostId,
            targetRevisionId: address.targetRevisionId,
            targetSha256: address.targetSha256,
            ...(address.bodyLanguage === undefined ? {} : { language: address.bodyLanguage }),
          },
          { actor: actor as Actor, deadline },
        );
        const occurrence = result.value.occurrence;
        if (
          result.value.revisionId !== address.publicationRevisionId ||
          occurrence.occurrenceId !== address.occurrenceId
        )
          return hostedReadingUnavailable(address.occurrenceId);
        if (occurrence.availability !== 'available')
          return hostedReadingUnavailable(address.occurrenceId, occurrence.kind);
        if (occurrence.kind !== 'chapter') return hostedReadingUnavailable(address.occurrenceId, 'part');
        if (
          (address.bodyLanguage !== undefined && occurrence.selectedLanguage !== address.bodyLanguage) ||
          occurrence.target.postId !== address.targetPostId ||
          occurrence.target.revisionId !== address.targetRevisionId ||
          occurrence.target.sha256 !== address.targetSha256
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
          target: occurrence.target,
        };
      } catch (error) {
        if (error instanceof ContentNotFoundError || error instanceof InvalidHostedStructureError)
          return hostedReadingUnavailable(address.occurrenceId);
        throw error;
      }
    },
  };
  return port;
}
