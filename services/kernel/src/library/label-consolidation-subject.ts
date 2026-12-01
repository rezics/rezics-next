import { createHmac, timingSafeEqual } from 'node:crypto';
import type { KeyRing } from '../tokens/seal.ts';
import { readLibraryProfileAnchorObservation, type LibraryProfileSourceDependencies } from './profile-source.ts';

export const LABEL_CONSOLIDATION_SUBJECT_BINDING = /^[0-9a-f]{66}$/;
export type LabelConsolidationSubjectBinding = { selection: string; subjectBinding: string | undefined };

type SubjectVersion = {
  subjectId: string;
  identityEpoch: bigint;
  acceptingType: string;
  securityRevision: string;
};

export async function readLabelConsolidationSubject(
  deps: LibraryProfileSourceDependencies,
  subjectId: string,
): Promise<SubjectVersion | null> {
  const observed = await readLibraryProfileAnchorObservation(deps, subjectId);
  if (!observed || observed.anchor.subjectId !== subjectId) return null;
  const { identityEpoch, acceptingType } = observed.anchor;
  return { subjectId, identityEpoch, acceptingType, securityRevision: observed.securityRevision };
}

function subjectMac(key: Uint8Array, accountId: string, selection: string, version: SubjectVersion) {
  return createHmac('sha256', key)
    .update(
      JSON.stringify([
        'rezics/library/label-consolidation-subject/v1',
        accountId,
        selection,
        version.subjectId,
        version.identityEpoch.toString(),
        version.acceptingType,
        version.securityRevision,
      ]),
    )
    .digest();
}

/** Only the opaque owner-bound proof leaves the authorized Subject observation. */
export function bindLabelConsolidationSubject(
  ring: KeyRing,
  accountId: string,
  selection: string,
  version: SubjectVersion,
): string {
  const kid = ring.current;
  const key = ring.keys.get(kid);
  if (!Number.isInteger(kid) || kid < 0 || kid > 255 || !key || key.byteLength < 32)
    throw new Error('A label consolidation binding requires the current token key');
  return kid.toString(16).padStart(2, '0') + subjectMac(key, accountId, selection, version).toString('hex');
}

export function matchesLabelConsolidationSubject(
  ring: KeyRing,
  accountId: string,
  { selection, subjectBinding }: LabelConsolidationSubjectBinding,
  version: SubjectVersion,
): boolean {
  if (!subjectBinding || !LABEL_CONSOLIDATION_SUBJECT_BINDING.test(subjectBinding)) return false;
  const key = ring.keys.get(Number.parseInt(subjectBinding.slice(0, 2), 16));
  return (
    key !== undefined &&
    key.byteLength >= 32 &&
    timingSafeEqual(Buffer.from(subjectBinding.slice(2), 'hex'), subjectMac(key, accountId, selection, version))
  );
}
