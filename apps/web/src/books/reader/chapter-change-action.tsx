import { QueryClientContext } from '@tanstack/react-query';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { History } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { quotationSha256 } from '../../knowledge/quotation-location';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { ChapterChangeReview, type ReviewRequest } from './chapter-change-review';
import { reviewChapterChange, type ChangeBoundary } from './native-chapter-change';
import type { HostedBookViewer } from './native-read';
import { passageBookmarkChapterOf, samePassageChapter, type PassageBookmarkChapter } from './passage-bookmarks';
import { captureReaderSelection, restoreReaderSelection, type ReaderSelection } from './reader-selection';
import type { BookReaderNavigation } from './reader-state';
import type { BookChapterPage } from './source';

type Props = {
  page: BookChapterPage;
  locale: Locale;
  viewer: HostedBookViewer;
  navigate: BookReaderNavigation;
  current: () => boolean;
} & (
  | { article: RefObject<HTMLElement | null> }
  | { chapter: PassageBookmarkChapter; boundary: Exclude<ChangeBoundary, { kind: 'selection' }> }
);

// Hide the affordance for unrelated chapters and other selections of the same occurrence.
export function ChapterChangeAction(props: Props) {
  const { page } = props;
  const mounted = passageBookmarkChapterOf(page);
  const chapter = 'chapter' in props ? props.chapter : mounted;
  const release = page.currentReleaseRevisionId;
  if (
    !release ||
    !mounted ||
    !chapter ||
    chapter.publicationRevisionId === release ||
    chapter.catalogueId !== mounted.catalogueId ||
    chapter.occurrenceId !== mounted.occurrenceId ||
    (mounted.publicationRevisionId !== release && !samePassageChapter(mounted, chapter))
  )
    return null;
  return (
    <ReviewButton
      {...props}
      earlier={chapter}
      release={release}
      key={JSON.stringify([chapter, 'boundary' in props ? props.boundary : 'selection', release])}
    />
  );
}

function ReviewButton(props: Props & { earlier: PassageBookmarkChapter; release: string }) {
  const { page, locale, viewer, navigate, current, earlier, release } = props;
  const session = readerSessionSource(useContext(QueryClientContext));
  const generation = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const button = useRef<HTMLButtonElement>(null);
  const selection = useRef<ReaderSelection | undefined>(undefined);
  const [review, setReview] = useState<ReviewRequest | 'missing' | 'changed'>();
  const [mounted, mount] = useState(false);
  const close = () => setReview(undefined);
  useLayoutEffect(() => {
    setReview(undefined);
    selection.current = undefined;
  }, [generation, current, locale, page]);

  function start() {
    const active = () => {
      const account = session.read();
      return (
        current() &&
        session.snapshot() === generation &&
        (viewer.kind === 'session'
          ? account?.state === 'signed-in' && account.subject === viewer.subject
          : account?.state === 'signed-out')
      );
    };
    mount(true);
    if (!active()) return setReview('changed');
    const owner = 'article' in props && props.article.current;
    const quote = owner ? captureReaderSelection(page, owner, active) : undefined;
    selection.current = quote;
    if ('article' in props && !quote) return setReview('missing');
    const valid = () => {
      if (active() && (!quote || (owner && 'article' in props && props.article.current === owner && quote.range())))
        return true;
      selection.current = undefined;
      setReview('changed');
      return false;
    };
    const boundary =
      'boundary' in props ? Promise.resolve(props.boundary) : selectionBoundary(quote!).catch(() => undefined);
    setReview({
      locale,
      earlierOpen: page.address.publication.releaseRevisionId === earlier.publicationRevisionId,
      active: valid,
      async read(index, signal) {
        const limit = await boundary;
        if (signal.aborted || !limit || !valid()) return { state: 'changed' };
        const result = await reviewChapterChange({
          data: {
            viewer,
            locale,
            chapter: earlier,
            boundary: limit,
            index,
            expected: { release, structure: page.currentStructureRevisionId },
          },
          signal,
        });
        if (
          !signal.aborted &&
          selection.current === quote &&
          (result.state === 'changed' || result.state === 'withheld')
        )
          selection.current = undefined;
        return result;
      },
      open(target) {
        if (!valid()) return;
        selection.current = undefined;
        close();
        // The comparison requested the saved language. Keep the reader's independent preference for later visits.
        const { publication, selection: chapter } = target;
        const { languagePreference } = page.address;
        navigate(
          { kind: 'chapter', publication, selection: chapter, ...(languagePreference ? { languagePreference } : {}) },
          null,
          { kind: 'heading' },
        );
      },
    });
  }
  const quote = 'article' in props;
  const title = quote
    ? m.ai_handoff_reader_change_selection()
    : props.boundary.kind === 'checkpoint'
      ? m.ai_handoff_reader_change_place()
      : m.ai_handoff_reader_change_bookmark();
  return (
    <>
      <Button
        type="button"
        variant={quote ? 'outline' : 'ghost'}
        size="sm"
        ref={button}
        aria-label={title}
        aria-haspopup="dialog"
        aria-expanded={!!review}
        data-reading-pending={!!review}
        className={
          quote
            ? 'ui-control-sm'
            : 'ui-control-sm col-span-full min-h-11 w-fit max-w-full justify-start px-2 text-start whitespace-normal'
        }
        onMouseDown={quote ? (event) => event.preventDefault() : undefined}
        onClick={start}
      >
        {quote ? (
          <>
            <span className="sm:hidden">{m.library_passage_parallel_add()}</span>
            <span className="max-sm:hidden">{title}</span>
          </>
        ) : (
          <>
            <History aria-hidden />
            {title}
          </>
        )}
      </Button>
      {mounted && (
        <ResponsiveDialog
          open={!!review}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          title={title}
          description={<bdi>{page.title}</bdi>}
          closeLabel={m.editor_workbench_close()}
          className="sm:max-w-2xl"
          finalFocus={() => (selection.current ? false : (button.current ?? false))}
          onOpenChangeComplete={(open) => {
            if (open) return;
            mount(false);
            const original = selection.current;
            if (original)
              requestAnimationFrame(() => {
                if (original !== selection.current) return;
                selection.current = undefined;
                restoreReaderSelection(original, button.current);
              });
          }}
        >
          {review === 'changed' ? (
            <p role="alert">{m.ai_handoff_reader_change_changed()}</p>
          ) : review === 'missing' ? (
            <p role="alert">{m.ai_handoff_reader_unavailable()}</p>
          ) : (
            review && <ChapterChangeReview request={review} close={close} />
          )}
        </ResponsiveDialog>
      )}
    </>
  );
}

async function selectionBoundary({ block, context }: ReaderSelection): Promise<ChangeBoundary | undefined> {
  const blockId = block.dataset.blockId;
  if (!blockId) return;
  const sha256 = await quotationSha256(context.text);
  return {
    kind: 'selection',
    blockId,
    quotation: { offset: context.position.offset, length: context.text.length, sha256 },
  };
}
