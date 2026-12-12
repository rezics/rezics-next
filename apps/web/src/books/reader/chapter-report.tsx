import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useSyncExternalStore } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { ResourceMoreActions } from '../../report/content-actions';
import type { VerificationConfig } from '../../report/contract/contribution-actions';
import type { HostedBookViewer } from './native-read';
import type { BookChapterPage } from './source';

/** Use only the body admitted by the online reader, including the language actually served. */
export function ChapterReport({
  page,
  viewer,
  verification,
  isCurrent,
  locale,
}: {
  page: BookChapterPage;
  viewer: HostedBookViewer;
  verification: VerificationConfig;
  isCurrent: () => boolean;
  locale: Locale;
}) {
  const session = readerSessionSource(useContext(QueryClientContext));
  const generation = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const browser = session.read();
  const { publication, selection } = page.address;
  const { body, occurrenceId, bodyLanguage } = selection;
  if (
    !('documentId' in body) ||
    'postId' in body ||
    body.documentId === publication.id ||
    !publication.releaseRevisionId ||
    page.language !== (bodyLanguage ?? null) ||
    (viewer.kind === 'anonymous'
      ? browser?.state !== 'signed-out'
      : browser?.state !== 'signed-in' || browser.subject !== viewer.subject || !browser.csrfToken)
  )
    return null;
  return (
    <ResourceMoreActions
      target={{ kind: 'manuscript', id: body.documentId }}
      revisionId={body.revisionId}
      manuscript={{
        catalogueId: publication.id,
        sha256: body.sha256,
        publicationId: publication.releaseRevisionId,
        occurrenceId,
        ...(bodyLanguage !== undefined ? { language: bodyLanguage } : {}),
      }}
      verification={verification}
      showCopyLink={false}
      labels={{ moreActions: m.report_more({}, { locale }), report: m.report_chapter_title({}, { locale }) }}
      sourceIsCurrent={() => session.snapshot() === generation && isCurrent()}
    />
  );
}
