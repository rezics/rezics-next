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
import type {
  HostedReadingAddress,
  HostedReadingMetadata,
  HostedReadingPort,
  HostedReadingResume,
  HostedReadingValidation,
} from '../../library/contract/index.ts';
import { hostedReadingSelectionShape, hostedReadingUnavailable } from '../hosted-reading-shape.ts';

export {
  hostedReadingPositionIsBounded,
  hostedReadingSelectionShape,
  hostedReadingUnavailable,
} from '../hosted-reading-shape.ts';

function unavailable(occurrenceId: string, kind: HostedReadingResume['kind'] = 'unknown'): HostedReadingResume {
  return hostedReadingUnavailable(occurrenceId, kind);
}

async function resolve(
  deps: HostedDependencies,
  actor: Actor,
  address: HostedReadingAddress,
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
    if (result.value.revisionId !== address.publicationRevisionId) return unavailable(address.occurrenceId);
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
          occurrence.availability !== 'available' ||
          occurrence.kind !== 'chapter' ||
          !(await hasHostedReadingSubjectAssociation(deps, context.actor, subjectId, catalogueId, deadline))
        )
          return null;
        // An exact occurrence in a former publication can remain readable after withdrawal.
        const current = await readHostedCatalogue(deps, catalogueId, { kind: 'publication' }, context);
        if (current.value.revisionId !== value.revisionId) return null;
        return {
          availability: 'available',
          publicationRevisionId: value.revisionId,
          structureRevisionId: value.sourceRevisionId,
          occurrenceId: occurrence.occurrenceId,
          parentId: occurrence.parentId,
          position: occurrence.position,
          kind: 'chapter',
          title: occurrence.title,
          ...(occurrence.selectedLanguage == null ? {} : { bodyLanguage: occurrence.selectedLanguage }),
          target: occurrence.target,
        };
      } catch (error) {
        if (error instanceof ContentNotFoundError || error instanceof InvalidHostedStructureError) return null;
        throw error;
      }
    },
    async validateSelection(actor, selection, deadline): Promise<HostedReadingValidation> {
      if (!hostedReadingSelectionShape(selection)) return { ok: false, reason: 'invalid_selection' };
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
      return {
        ok: true,
        address: {
          catalogueId: selection.catalogueId,
          publicationRevisionId: selection.publicationRevisionId,
          occurrenceId: selection.occurrenceId,
          targetPostId: resume.target.postId,
          targetRevisionId: resume.target.revisionId,
          targetSha256: resume.target.sha256,
          ...(selection.bodyLanguage === undefined ? {} : { bodyLanguage: selection.bodyLanguage }),
          documentPosition: selection.documentPosition,
        },
      };
    },
    async validateMetadataSelection(actor, selection, deadline) {
      if (!hostedReadingSelectionShape(selection)) return { ok: false, reason: 'invalid_selection' };
      const { subjectId, ...address } = selection;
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
      if (!hostedReadingSelectionShape(address)) return unavailable(address.occurrenceId);
      return resolve(deps, actor as Actor, address, deadline);
    },
    async readMetadata(actor, address, deadline): Promise<HostedReadingMetadata> {
      if (!hostedReadingSelectionShape(address)) return hostedReadingUnavailable(address.occurrenceId);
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
        if (result.value.revisionId !== address.publicationRevisionId)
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
