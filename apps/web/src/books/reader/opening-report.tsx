import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useSyncExternalStore } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { ResourceMoreActions } from '../../report/content-actions';
import type { VerificationConfig } from '../../report/contract/contribution-actions';
import type { HostedBookViewer } from './native-read';

/** A public opening is its own document, even before the first chapter release. */
export function OpeningReport({
  catalogueId,
  revisionId,
  sha256,
  viewer,
  verification,
  isCurrent,
  locale,
}: {
  catalogueId: string;
  revisionId: string;
  sha256: string;
  viewer: HostedBookViewer;
  verification: VerificationConfig;
  isCurrent: () => boolean;
  locale: Locale;
}) {
  const session = readerSessionSource(useContext(QueryClientContext));
  const generation = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const browser = session.read();
  if (
    !verification.sitekey ||
    (viewer.kind === 'anonymous'
      ? browser?.state !== 'signed-out'
      : browser?.state !== 'signed-in' || browser.subject !== viewer.subject || !browser.csrfToken) ||
    !isCurrent()
  )
    return null;

  return (
    <ResourceMoreActions
      key={generation}
      target={{ kind: 'manuscript', id: catalogueId }}
      revisionId={revisionId}
      manuscript={{ catalogueId, sha256 }}
      verification={verification}
      showCopyLink={false}
      labels={{
        moreActions: m.arc_protect_opening_actions({}, { locale }),
        report: m.arc_protect_report_opening({}, { locale }),
      }}
      sourceIsCurrent={() => session.snapshot() === generation && isCurrent()}
    />
  );
}
