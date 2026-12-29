import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { fullDateTime } from '@rezics/ui/relative-time';
import { previewStudioExtension } from './draft-preview';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import { sameBookDocument, type StudioRevision } from './contract';
import { sameHostedTarget, type HostedOwnedBook } from './hosted-contract';
import type { EditableHostedChapter, HostedDraftPointVisit } from './hosted-draft-points';
import { HostedSourceConsentVisit } from './hosted-source-consent';
import { hostedSourceConsentTransport } from './hosted-source-consent-actions';
import { HostedSourceConsentView, usePointDeparture } from './hosted-source-consent-view';
import { createPostDocumentPort } from './post-document-port';

/** Inspect the observed Post pin without changing the writer's draft operation or selecting a release. */
export function HostedDraftPointConsent({
  chapter,
  outline,
  owner,
  source,
  csrfToken,
  locale,
  onBack,
}: {
  chapter: EditableHostedChapter;
  outline: HostedDraftPointVisit;
  owner: HostedOwnedBook;
  source: HistoricalReaderSource;
  csrfToken: string;
  locale: Locale;
  onBack(): void;
}) {
  const [read, setRead] = useState<
    { version: StudioRevision; consent: HostedSourceConsentVisit } | 'failed' | null
  >(null);
  const back = useRef<HTMLButtonElement>(null);
  const { requestNavigation } = usePointDeparture(read && read !== 'failed' ? read.consent : null, locale);
  const options = { locale };
  useEffect(() => {
    back.current?.focus();
    const { occurrenceId, target } = chapter.item;
    const state = outline.snapshot();
    if (!('postId' in target) || state.kind !== 'active') return;
    const request = new AbortController();
    const catalogueId = owner.item.catalogueId;
    const current = () => {
      if (request.signal.aborted || !outline.isCurrent()) return false;
      const observed = outline.chapterForEditor(occurrenceId);
      return (
        outline.snapshot() === state &&
        state.outlineAddress.catalogueId === catalogueId &&
        observed?.revisionId === chapter.revisionId &&
        sameHostedTarget(observed.item.target, target)
      );
    };
    const documents = createPostDocumentPort({
      projectId: catalogueId,
      accountId: owner.viewer.accountId,
      source,
      csrfToken,
      locale,
      isCurrent: current,
      admitsPost: (postId) => postId === target.postId,
    });
    let consent: HostedSourceConsentVisit | undefined;
    const dispose = () => {
      request.abort();
      consent?.dispose();
    };
    const invalidate = () => {
      dispose();
      setRead('failed');
    };
    const stopVisit = outline.subscribe(invalidate);
    const stopPage = state.outline.subscribe(invalidate);
    void documents
      .revision({ projectId: catalogueId, document: target }, request.signal)
      .then((result) => {
        if (!current()) return;
        if (!result.ok || !sameBookDocument(result.value.exact, target)) return setRead('failed');
        consent = new HostedSourceConsentVisit({
          source,
          viewer: owner.viewer,
          csrfToken,
          isCurrent: current,
          native: hostedSourceConsentTransport,
        });
        consent.select({ catalogueId, target });
        setRead({ version: result.value, consent });
      })
      .catch(() => {
        if (current()) setRead('failed');
      });
    return () => {
      stopVisit();
      stopPage();
      dispose();
    };
  }, [chapter, outline, owner, source, csrfToken, locale]);

  return (
    <section className="studio-workspace studio-stack mx-auto w-full max-w-4xl px-4 py-8 wrap-anywhere">
      <div className="studio-action-row">
        <Button className="ui-control" ref={back} type="button" variant="outline" onClick={() => requestNavigation(onBack)}>
          {m.studio_point_back_draft({}, options)}
        </Button>
      </div>
      <h1>{chapter.item.title}</h1>
      {!read ? (
        <p role="status">{m.studio_draft_point_loading({}, options)}</p>
      ) : read === 'failed' ? (
        <p role="alert">{m.studio_book_chapter_unavailable({}, options)}</p>
      ) : (
        <>
          <time dateTime={read.version.savedAt}>{fullDateTime(read.version.savedAt, locale)}</time>
          <DocumentBody
            renderExtension={previewStudioExtension}
            document={read.version.body}
            locale={locale}
            visitKey={read.version.exact.revisionId}
          />
          <HostedSourceConsentView
            visit={read.consent}
            bookTitle={owner.item.title ?? m.threads_untitled({}, options)}
            locale={locale}
          />
        </>
      )}
    </section>
  );
}
