import { lazy, Suspense } from 'react';
import { locales } from '../paraglide/runtime.js';
import type { PurchaseChannel } from '../subject/purchase-channel';

const SubjectBuyButton = lazy(async () => ({
  default: (await import('./subject-buy-button')).SubjectBuyButton,
}));

/** Catalogue links survive closed Commerce without loading the native discovery reader. */
export function ExternalSubjectChannels({
  channels,
  locale,
}: {
  channels: readonly PurchaseChannel[] | undefined;
  locale: string;
}) {
  const language = locales.find((value) => value === locale);
  if (!language || !channels?.length) return null;
  return (
    <Suspense fallback={null}>
      <SubjectBuyButton locale={language} offers={[]} channels={channels} />
    </Suspense>
  );
}
