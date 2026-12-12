import { useLayoutEffect, useState } from 'react';
import type { RouterHistory } from '@tanstack/react-router';
import { replaceStudioStage } from '../shell/reading-history';
import type { Locale } from '../paraglide/runtime.js';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import { sameHostedViewer, type HostedOutlineWindowNative, type HostedOwnedBook } from './hosted-contract';
import { HostedReleasePreparationVisit, type ReleaseTransport } from './hosted-release-preparation';
import { releaseCopy } from './hosted-release-preparation-copy';
import { sealedStageLocator } from './hosted-release-preparation-locator';
import { HostedReleasePreparationView } from './hosted-release-preparation-view';
import type { HostedReleaseActivationTransport } from './hosted-release-activation-contract';

type Props = {
  owner: HostedOwnedBook;
  source: HistoricalReaderSource | null;
  accountId: string | null | undefined;
  csrfToken: string | null;
  locale: Locale;
  stageId: string | null;
  history: RouterHistory;
  native: ReleaseTransport;
  selectionNative?: HostedOutlineWindowNative;
  activation?: HostedReleaseActivationTransport;
};

function sameAdmission(left: Props, right: Props) {
  return (
    left.owner.item.catalogueId === right.owner.item.catalogueId &&
    sameHostedViewer(left.owner.viewer, right.owner.viewer) &&
    left.source === right.source &&
    left.accountId === right.accountId &&
    left.csrfToken === right.csrfToken &&
    left.locale === right.locale &&
    left.history === right.history &&
    left.native === right.native &&
    left.selectionNative === right.selectionNative
  );
}

type Mounted = {
  admission: Props;
  visit: HostedReleasePreparationVisit;
  resumeStageId: string | null;
  writtenStage?: string | null;
};

export function HostedReleasePreparationEntry(props: Props) {
  const { stageId, locale, source, csrfToken } = props;
  const [route, setRoute] = useState({ stageId, admission: props });
  const [mounted, setMounted] = useState<Mounted | null>(null);
  const { admission } = route;
  const sameIdentity = sameAdmission(admission, props);
  if (!sameIdentity || stageId !== route.stageId) {
    // The router may echo the write before or after the command settles.
    const ownLocator = mounted?.admission === admission && mounted.writtenStage === stageId;
    setRoute({ stageId, admission: sameIdentity && ownLocator ? admission : props });
  }

  useLayoutEffect(() => {
    const { owner, source, accountId, csrfToken, locale, native, selectionNative, stageId, history } = admission;
    if (!source || !accountId || !csrfToken || owner.viewer.accountId !== accountId) {
      setMounted(null);
      return;
    }
    const admittedAddress = history.location.href;
    let address = admittedAddress;
    const entryKey = history.location.state.__TSR_key;
    const atAddress = () => history.location.href === address && history.location.state.__TSR_key === entryKey;
    const visit = new HostedReleasePreparationVisit({
      owner,
      source,
      csrfToken,
      locale,
      native,
      ...(selectionNative ? { selectionNative } : {}),
      stageId,
      locate: (next) => {
        // A navigation can change the address before React commits the destination.
        if (!atAddress()) {
          visit.dispose();
          return;
        }
        const url = new URL(address, window.location.origin);
        if (url.searchParams.get('stageId') === next) return;
        binding.writtenStage = next;
        address = replaceStudioStage(window, next);
      },
    });
    const locator = sealedStageLocator(owner);
    const binding: Mounted = {
      admission,
      visit,
      resumeStageId: admission.activation && !stageId && visit.isCurrent() ? locator.read() : null,
    };
    const unsubscribe = history.subscribe(() => {
      if (atAddress()) return;
      delete binding.writtenStage;
      visit.dispose();
      // A same-key replacement can restore the route's original search. The
      // route did not observe our local write, so force a fresh admission then.
      if (history.location.state.__TSR_key === entryKey && history.location.href === admittedAddress) {
        setRoute({ stageId, admission: { ...admission } });
      }
    });
    setMounted(binding);
    if (stageId) {
      const stop = visit.subscribe(() => {
        const state = visit.snapshot();
        if (state.kind !== 'active' || state.stageId !== stageId || !visit.isCurrent()) return;
        if (state.phase === 'expired' || state.phase === 'cancelled' || state.phase === 'failed') {
          locator.forget(stageId);
          stop();
        }
      });
      void visit.readProgress();
    }
    // A restored document must enter through the signed-in route and owner loader again.
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pagehide', visit.dispose);
    window.addEventListener('pageshow', restore);
    return () => {
      unsubscribe();
      window.removeEventListener('pagehide', visit.dispose);
      window.removeEventListener('pageshow', restore);
      visit.dispose();
    };
  }, [admission]);

  if (mounted?.admission === admission)
    return (
      <HostedReleasePreparationView
        visit={mounted.visit}
        resumeStageId={mounted.resumeStageId}
        locale={locale}
        {...(props.activation && source && csrfToken
          ? { activation: { native: props.activation, source, csrfToken } }
          : {})}
      />
    );
  return <p role="status">{releaseCopy[locale].review}</p>;
}
