import { releaseDigest, type LibraryProfilePin } from '@rezics/definitions';
import { compileCatalogue } from '@rezics/definitions/compile';
import { fixture, multiModeProfile } from '../../../../../packages/definitions/test/support/library-profiles.ts';

// Direct storage and growth fixtures share a release that accepts all their tracking modes.
const release = await compileCatalogue(fixture(multiModeProfile()));
export const storedProfilePin: LibraryProfilePin = {
  provenance: 'profile',
  releaseDigest: releaseDigest(release),
  acceptingType: 'ex:Child',
  profileId: release.types['ex:Child']!.library!.profileId,
};
export const storedCopyAcceptance = { kind: 'physical', pin: storedProfilePin };
export const storedCopyFields = {
  kind: storedCopyAcceptance.kind,
  library_profile_pin: storedProfilePin,
  kind_profile_pin: storedProfilePin,
  status_profile_pin: storedProfilePin,
};
export const storedProfilePinSql = `'${JSON.stringify(storedProfilePin)}'::jsonb`;
