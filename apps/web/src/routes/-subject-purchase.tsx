import { lazy, Suspense } from 'react';
import { ExternalSubjectChannels } from '../checkout/external-subject-channels';
import type { SubjectPurchaseContext, SubjectPurchaseRegions } from '../features/pages/subject-slots';
import { useSession } from '../session/query';

const SubjectOffersRegion = lazy(async () => ({
  default: (await import('../checkout/subject-purchase')).SubjectOffersRegion,
}));
const SubjectOwnedBenefitsRegion = lazy(async () => ({
  default: (await import('../checkout/subject-purchase')).SubjectOwnedBenefitsRegion,
}));

/** The existing slot uses the installed session producer; checkout receives only its current snapshot. */
export function CurrentSubjectOffersRegion(context: SubjectPurchaseContext) {
  const session = useSession();
  return (
    <Suspense fallback={<ExternalSubjectChannels locale={context.locale} channels={context.channels} />}>
      <SubjectOffersRegion {...context} session={session} />
    </Suspense>
  );
}

function CurrentOwnedBenefitsRegion(context: SubjectPurchaseContext) {
  return (
    <Suspense fallback={null}>
      <SubjectOwnedBenefitsRegion {...context} />
    </Suspense>
  );
}

export const subjectPurchaseRegions = Object.freeze({
  publicRegion: CurrentSubjectOffersRegion,
  privateRegion: CurrentOwnedBenefitsRegion,
}) satisfies SubjectPurchaseRegions;
