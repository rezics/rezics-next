import { ContentActionLayout } from '@rezics/ui/content-actions';
import { QueryClientContext } from '@tanstack/react-query';
import { NotebookPen } from 'lucide-react';
import { useContext, useSyncExternalStore } from 'react';
import { usePrivateNoteEntry } from '../../knowledge/note-entry';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { ResourceMoreActions } from '../../report/content-actions';
import type { VerificationConfig } from '../../report/contract/contribution-actions';
import { exactChapter, hostedBookHref, hostedBookSearch, hostedOpeningHref } from './address';
import type { HostedBookViewer } from './native-read';
import type { BookChapterPage } from './source';

type ReadingActions = {
  viewer: HostedBookViewer;
  verification: VerificationConfig | undefined;
  isCurrent: () => boolean;
  locale: Locale;
};

function useActionOwner({ viewer, isCurrent }: ReadingActions) {
  const session = readerSessionSource(useContext(QueryClientContext));
  const generation = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const browser = session.read();
  if (
    !isCurrent() ||
    (viewer.kind === 'anonymous'
      ? browser?.state !== 'signed-out'
      : browser?.state !== 'signed-in' || browser.subject !== viewer.subject || !browser.csrfToken)
  )
    return null;
  return { generation, sourceIsCurrent: () => session.snapshot() === generation && isCurrent() };
}

/** A shared introduction tracks the current publication. A report names exactly what was displayed. */
export function OpeningActions(props: ReadingActions & { catalogueId: string; revisionId: string; sha256: string }) {
  const owner = useActionOwner(props);
  if (!owner) return null;
  const { catalogueId, revisionId, sha256, verification, locale } = props;
  return (
    <ResourceMoreActions
      key={owner.generation}
      target={{ kind: 'manuscript', id: catalogueId }}
      revisionId={revisionId}
      manuscript={{ catalogueId, sha256 }}
      canonicalHref={hostedOpeningHref(catalogueId, locale)}
      shareTitle={m.arc_reader_book_opening({}, { locale })}
      verification={verification}
      labels={{
        moreActions: m.arc_protect_opening_actions({}, { locale }),
        report: m.arc_protect_report_opening({}, { locale }),
      }}
      sourceIsCurrent={owner.sourceIsCurrent}
    />
  );
}

/** A chapter link preserves the served text, leaving the reader's preferences and return trail private. */
export function ChapterActions(props: ReadingActions & { page: BookChapterPage }) {
  const owner = useActionOwner(props);
  const canWriteNote = usePrivateNoteEntry();
  if (!owner) return null;
  const { page, locale, verification } = props;
  const { publication, selection } = page.address;
  const { body, occurrenceId, bodyLanguage } = selection;
  if (
    !publication.releaseRevisionId ||
    page.language !== (bodyLanguage ?? null) ||
    ('documentId' in body && ('postId' in body || body.documentId === publication.id))
  )
    return null;
  const pin = exactChapter(hostedBookSearch(page.address));
  if (!pin) return null;
  const canonicalHref = hostedBookHref(publication.id, locale, pin.search);
  // The subject in a reader URL is a navigation hint. Let the writer choose the topic of the note.
  const share = {
    canonicalHref,
    favoriteMode: 'collection' as const,
    extraEntries:
      props.viewer.kind === 'session' && canWriteNote
        ? [
            {
              type: 'link' as const,
              label: m.book_reader_chapter_note({}, { locale }),
              icon: <NotebookPen aria-hidden />,
              href: `/${locale}/knowledge/new?${new URLSearchParams({ chapter: canonicalHref })}`,
            },
          ]
        : [],
    shareTitle: m.book_reader_chapter({}, { locale }),
    sourceIsCurrent: owner.sourceIsCurrent,
  };
  // Native Post reporting belongs to the original conversation, which has independent access.
  const actions =
    'postId' in body ? (
      <ResourceMoreActions
        key={owner.generation}
        target={{ kind: 'post', id: body.postId }}
        revisionId={body.revisionId}
        canStartReport={false}
        {...share}
      />
    ) : (
      <ResourceMoreActions
        key={owner.generation}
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
        labels={{ moreActions: m.report_more({}, { locale }), report: m.report_chapter_title({}, { locale }) }}
        {...share}
      />
    );
  return <ContentActionLayout value="inline">{actions}</ContentActionLayout>;
}
