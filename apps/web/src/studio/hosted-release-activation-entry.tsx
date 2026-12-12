import { useEffect, useMemo, useState } from 'react';
import type { Locale } from '../paraglide/runtime.js';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import type { HostedOwnedBook } from './hosted-contract';
import type { ReleaseProgress } from './hosted-release-preparation-contract';
import type { HostedReleaseActivationTransport } from './hosted-release-activation-contract';
import { HostedReleaseActivationVisit, preparedActivationReview } from './hosted-release-activation';
import { HostedReleaseActivationView } from './hosted-release-activation-view';
import { activationCopy } from './hosted-release-activation-copy';
import { releaseCopy } from './hosted-release-preparation-copy';
import { sealedStageLocator } from './hosted-release-preparation-locator';

export type HostedReleaseActivationBinding = {
  source: HistoricalReaderSource;
  csrfToken: string;
  native: HostedReleaseActivationTransport;
};
type Props = HostedReleaseActivationBinding & {
  owner: HostedOwnedBook;
  prepared: ReleaseProgress;
  locale: Locale;
};

/** Every private operand replacement hides the old visit synchronously, before effect cleanup fences late replies. */
export function HostedReleaseActivationEntry(props: Props) {
  const { owner, prepared, locale, source, csrfToken, native } = props;
  const [mounted, setMounted] = useState<{ props: Props; visit: HostedReleaseActivationVisit } | null>(null);
  const review = useMemo(() => preparedActivationReview(owner, prepared), [owner, prepared]);
  useEffect(() => {
    if (!review) return;
    const visit = new HostedReleaseActivationVisit({ owner, review, locale, source, csrfToken, native });
    const locator = sealedStageLocator(owner);
    // A historical stage can still recover a receipt. Never suggest it as a new release of a changed Book.
    if (visit.isCurrent()) {
      if (
        owner.item.headRevisionId === review.expectedHeadRevisionId &&
        owner.item.publicationId === review.expectedPublicationId
      )
        locator.remember(review.stageId);
      else locator.forget(review.stageId);
    }
    const stop = visit.subscribe(() => {
      const state = visit.snapshot();
      if (state.kind === 'active' && state.receipt && visit.isCurrent()) {
        locator.forget(review.stageId);
        stop();
      }
    });
    setMounted({ props, visit });
    return () => {
      stop();
      visit.dispose();
    };
  }, [owner, prepared, review, locale, source, csrfToken, native]);
  if (!review) return <p role="alert">{releaseCopy[locale].unavailable}</p>;
  if (
    mounted &&
    mounted.props.owner === owner &&
    mounted.props.prepared === prepared &&
    mounted.props.locale === locale &&
    mounted.props.source === source &&
    mounted.props.csrfToken === csrfToken &&
    mounted.props.native === native
  )
    return <HostedReleaseActivationView visit={mounted.visit} locale={locale} />;
  return <p role="status">{activationCopy[locale].review}</p>;
}
