import { useEffect, useState, type RefObject } from 'react';
import { AddQuote } from '../../features/catalogue/quotation/add-quote';
import { selectedQuotation } from '../../knowledge/quotation-location';
import type { Locale } from '../../paraglide/runtime.js';
import { exactChapter, hostedBookHref, hostedBookSearch } from './address';
import { ChapterChangeAction } from './chapter-change-action';
import type { BookReaderNavigation } from './reader-state';
import { isVisibleChapterBlock } from './chapter-find-text';
import type { HostedBookViewer } from './native-read';
import { ReaderHandoff, type CheckReading } from './reader-handoff';
import type { BookChapterPage } from './source';

export function ChapterQuote({
  page,
  current,
  article,
  locale,
  viewer,
  check,
  navigate,
}: {
  viewer: HostedBookViewer;
  check?: CheckReading;
  navigate?: BookReaderNavigation;
  page: BookChapterPage;
  current: () => boolean;
  article: RefObject<HTMLElement | null>;
  locale: Locale;
}) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const owner = article.current;
    if (!owner) return;
    const change = () => {
      const selection = owner.ownerDocument.getSelection();
      setAvailable(
        !!selection && !selection.isCollapsed && owner.contains(selection.anchorNode) && current() && !!capture(owner),
      );
    };
    owner.ownerDocument.addEventListener('selectionchange', change);
    return () => owner.ownerDocument.removeEventListener('selectionchange', change);
  }, [article, current]);
  const { publication, selection } = page.address;
  const pin = exactChapter(hostedBookSearch(page.address));
  if (!pin || page.language !== (selection.bodyLanguage ?? null) || !current()) return null;
  const href = hostedBookHref(publication.id, locale, pin.search);
  return (
    <div
      className={
        available
          ? 'fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+4.5rem)] z-30 mx-auto flex w-fit max-w-[calc(100%_-_1rem)] flex-wrap justify-center gap-1 rounded-2xl bg-background p-1 shadow-lg'
          : 'hidden'
      }
    >
      <ReaderHandoff
        page={page}
        current={current}
        article={article}
        locale={locale}
        href={href}
        viewer={viewer}
        check={check}
      />
      {navigate && (
        <ChapterChangeAction
          page={page}
          locale={locale}
          current={current}
          viewer={viewer}
          article={article}
          navigate={navigate}
        />
      )}
      <AddQuote
        locale={locale}
        title={page.title}
        returnTo={href}
        selection={() => {
          const owner = article.current;
          const text = owner && current() ? capture(owner) : null;
          if (!text || !owner) return null;
          // A reader URL supplies navigation hints. The contributor chooses the cited work explicitly.
          return {
            language: page.language ?? locale,
            text,
            section: page.title,
            edition: page.publicationTitle,
            url: new URL(href, owner.ownerDocument.location.origin).href,
          };
        }}
      />
    </div>
  );
}

function capture(owner: HTMLElement) {
  return selectedQuotation(owner, (element) => isVisibleChapterBlock(owner, element));
}
