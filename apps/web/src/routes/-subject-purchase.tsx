import { lazy, Suspense } from 'react';
import type { SubjectPurchaseContext, SubjectPurchaseRegions } from '../features/pages/subject-slots';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { useSession } from '../session/query';

const SubjectBuyButton = lazy(async () => ({
  default: (await import('../checkout/subject-buy-button')).SubjectBuyButton,
}));
const SubjectOffersRegion = lazy(async () => ({
  default: (await import('../checkout/subject-purchase')).SubjectOffersRegion,
}));
const SubjectOwnedBenefitsRegion = lazy(async () => ({
  default: (await import('../checkout/subject-purchase')).SubjectOwnedBenefitsRegion,
}));

/** Catalogue links survive closed Commerce without loading the native discovery reader. */
export function ExternalSubjectChannels({ channels, locale }: SubjectPurchaseContext) {
  const language = locales.find((value) => value === locale);
  if (!language || !channels?.length) return null;
  return (
    <Suspense fallback={null}>
      <SubjectBuyButton locale={language} offers={[]} channels={channels} />
    </Suspense>
  );
}

/** The existing slot uses the installed session producer; checkout receives only its current snapshot. */
export function CurrentSubjectOffersRegion(context: SubjectPurchaseContext) {
  const session = useSession();
  const locale = locales.find((value) => value === context.locale);
  return (
    <Suspense
      fallback={
        locale ? (
          <p role="status" className="mt-6 text-sm text-muted-foreground">
            {m.subject_purchase_pending({}, { locale })}
          </p>
        ) : null
      }
    >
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
