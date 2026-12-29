import { useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { X } from 'lucide-react';
import * as v from 'valibot';
import { hostedBookHref, hostedBookVisitSchema, pinnedBookSelection } from '../books/reader/address';
import { createNativeHostedBookSource } from '../books/reader/native-source';
import { readHostedBookVisit } from '../books/reader/native-visit';
import { BOOK_ANCESTOR_LIMIT, BOOK_CONTENTS_LIMIT, sameSelection, type BookChapterPage } from '../books/reader/source';
import { isRecord } from '../features/pages/shared';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime';
import { PostReadingBody } from '../threads/post-reading-body';
import { threadLocation } from '../threads/thread-href';
import { rememberListOrigin } from './reading-origin';
import { isZoneSubjectId } from './destinations';

/** The enclosing list supplies only currently disclosed rows and owns the scoped Work return. */
type BookTargetProps = {
  locale: Locale;
  workId: string;
  workTitle: string;
  workHref: string;
  title: string;
  children?: ReactNode;
};

export type BookReviewTargetProps = Omit<BookTargetProps, 'title'> & {
  threadId: string;
  title?: string;
  author?: string;
  excerpt?: string;
};
type ChapterSource = { targetDocumentId: string } | { targetPostId: string };

function chapterSource(input: Record<string, unknown>): ChapterSource | undefined {
  if ('targetDocumentId' in input) {
    if (
      'targetPostId' in input ||
      typeof input.targetDocumentId !== 'string' ||
      input.targetDocumentId === input.catalogueId
    )
      return;
    return { targetDocumentId: input.targetDocumentId };
  }
  if (typeof input.targetPostId === 'string') return { targetPostId: input.targetPostId };
}

export type BookChapterDestination = Readonly<
  ChapterSource & {
    workId: string;
    title: string;
    editionId?: string | null;
    catalogueId: string;
    releaseRevisionId: string;
    occurrenceId: string;
    language: string | null;
    targetRevisionId: string;
    targetSha256: string;
  }
>;

type ChapterReader = NonNullable<ReturnType<typeof bookChapterReader>>;
type ChapterPlacement = {
  workTitle: string;
  onWithdraw?: () => void;
} & ({ onCover: true } | { onCover?: false; workHref: string; children?: ReactNode });

export type BookChapterTargetProps = ChapterPlacement &
  ({ target: BookChapterDestination; locale: Locale } | { reader: ChapterReader });

const linkClass =
  'ui-control inline-flex min-w-0 items-center rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';

function TargetLinks({
  workTitle,
  workHref,
  title,
  href,
  children,
  targetKey,
  opener,
}: BookTargetProps & { href: string; targetKey: string; opener?: RefObject<HTMLAnchorElement | null> }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <div className="flex flex-col items-start">
        <a ref={opener} href={href} className={linkClass + ' font-medium'} data-book-target={targetKey}>
          <bdi>{title}</bdi>
        </a>
        <a href={workHref} className={linkClass + ' text-sm text-muted-foreground'}>
          <bdi>{workTitle}</bdi>
        </a>
      </div>
      {children}
    </div>
  );
}

export function BookReviewTarget({ threadId, author, excerpt, title, children, ...work }: BookReviewTargetProps) {
  if (!isZoneSubjectId(work.workId) || !isZoneSubjectId(threadId)) return null;
  return (
    <TargetLinks
      {...work}
      targetKey={JSON.stringify([work.workId, threadId])}
      title={title?.trim() || author || m.conversation_review({}, { locale: work.locale })}
      href={threadLocation(work.locale, { id: threadId })}
    >
      {excerpt && (
        <p dir="auto" className="text-sm">
          {excerpt}
        </p>
      )}
      {children}
    </TargetLinks>
  );
}

type Sample = 'loading' | 'unavailable' | 'withdrawn' | { page: BookChapterPage; signal: AbortSignal };

type ChapterRowProps = ChapterPlacement & ChapterReader;

async function readSample({ input, locale, selection }: ChapterReader, signal: AbortSignal): Promise<Sample> {
  const visit = await readHostedBookVisit({ data: input, signal });
  if (visit.state === 'unavailable') return 'unavailable';
  if (
    signal.aborted ||
    visit.state !== 'ready' ||
    visit.subjectId !== input.search.subject ||
    visit.address.kind !== 'chapter' ||
    visit.address.publication.id !== input.catalogueId ||
    visit.address.publication.releaseRevisionId !== input.search.release ||
    visit.admission.currentReleaseRevisionId !== input.search.release ||
    !sameSelection(visit.address.selection, selection)
  )
    return 'withdrawn';

  const address = visit.address;
  // A single activation owns this admission. The native source checks the viewer and both releases again.
  const source = createNativeHostedBookSource(
    { getSnapshot: () => visit.admission, subscribe: () => () => {} },
    locale,
  );
  const result = await source.read(
    { address, locale, limit: BOOK_CONTENTS_LIMIT, ancestorLimit: BOOK_ANCESTOR_LIMIT },
    signal,
  );
  if (result.state === 'unavailable') return 'unavailable';
  if (
    result.state !== 'ready' ||
    result.page.kind !== 'chapter' ||
    result.page.language !== (address.selection.bodyLanguage ?? null)
  )
    return 'withdrawn';
  return { page: result.page, signal };
}

/** All chapter entries pin the same public reader selection without fetching its body. */
export function bookChapterReader(target: unknown, locale: Locale) {
  if (!isRecord(target)) return null;
  const {
    workId,
    title,
    catalogueId,
    editionId,
    releaseRevisionId,
    occurrenceId,
    language,
    targetRevisionId,
    targetSha256,
  } = target;
  const source = chapterSource(target);
  if (
    !source ||
    typeof workId !== 'string' ||
    !isZoneSubjectId(workId) ||
    editionId === workId ||
    typeof title !== 'string' ||
    !title.trim() ||
    language === undefined
  )
    return null;
  const input = v.safeParse(hostedBookVisitSchema, {
    catalogueId,
    locale,
    search: {
      view: 'chapter',
      release: releaseRevisionId,
      subject: editionId ?? workId,
      occurrence: occurrenceId,
      ...(language === null ? {} : { bodyLanguage: language }),
      ...('targetDocumentId' in source ? { bodyDocument: source.targetDocumentId } : { bodyPost: source.targetPostId }),
      bodyRevision: targetRevisionId,
      bodySha256: targetSha256,
    },
  });
  if (!input.success) return null;
  const selection = pinnedBookSelection(input.output.search);
  if (!selection) return null;
  return {
    workId,
    title,
    locale,
    href: hostedBookHref(input.output.catalogueId, locale, input.output.search),
    input: input.output,
    selection,
    targetKey: JSON.stringify([
      workId,
      editionId,
      catalogueId,
      occurrenceId,
      releaseRevisionId,
      language,
      targetRevisionId,
    ]),
  };
}

export function BookChapterTarget(props: BookChapterTargetProps) {
  const reader = 'reader' in props ? props.reader : bookChapterReader(props.target, props.locale);
  if (!reader) return null;
  return <ChapterRow key={JSON.stringify([reader.workId, reader.href])} {...props} {...reader} />;
}

function ChapterRow(props: ChapterRowProps) {
  const { locale, title, workTitle, href } = props;
  const options = { locale };
  const session = readerSessionSource(useContext(QueryClientContext));
  const trigger = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLAnchorElement>(null);
  const fallback = useRef<HTMLParagraphElement>(null);
  const request = useRef<AbortController | null>(null);
  const [sample, setSample] = useState<Sample | null>(null);
  const [open, setOpen] = useState(false);
  const reading = sample && typeof sample !== 'string' ? sample : null;
  const page = reading?.page;
  const withdrawn = sample === 'withdrawn';

  function dismiss() {
    request.current?.abort();
    request.current = null;
    setSample((previous) => (previous === 'withdrawn' ? previous : null));
    setOpen(false);
  }

  useLayoutEffect(() => {
    const unsubscribe = session.subscribe(dismiss);
    window.addEventListener('pagehide', dismiss);
    return () => {
      request.current?.abort();
      unsubscribe();
      window.removeEventListener('pagehide', dismiss);
    };
  }, [session]);

  async function preview() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setOpen(true);
    setSample('loading');
    const result = await readSample(props, controller.signal).catch(() => 'unavailable' as const);
    if (controller.signal.aborted) return;
    setSample(result);
    if (result === 'withdrawn') props.onWithdraw?.();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? void preview() : dismiss())}>
      {withdrawn ? (
        <p ref={fallback} tabIndex={-1} role="status">
          {m.book_reader_changed({}, options)}
        </p>
      ) : (
        <div
          className={
            props.onCover
              ? 'mt-1 flex min-w-0 flex-col items-center gap-1'
              : 'flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1'
          }
        >
          {props.onCover ? (
            <a
              ref={opener}
              href={href}
              data-book-target={props.targetKey}
              className={linkClass + ' flex-col justify-center gap-0.5 text-primary'}
            >
              <span className="text-xs font-medium">{m.book_reader_open_chapter({}, options)}</span>
              <bdi className="line-clamp-2 max-w-full">{title}</bdi>
            </a>
          ) : (
            <TargetLinks {...props} opener={opener} />
          )}
          <DialogTrigger ref={trigger} render={<Button type="button" variant="outline" className="ui-control" />}>
            {m.authored_preview_step({}, options)}
            <span className="sr-only"> {props.onCover ? workTitle + ' — ' + title : title}</span>
          </DialogTrigger>
        </div>
      )}
      <DialogContent
        finalFocus={() => trigger.current ?? fallback.current}
        showCloseButton={false}
        className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] gap-3 p-4 sm:max-w-2xl sm:p-6"
      >
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <DialogTitle className="line-clamp-3 leading-snug">
              {withdrawn ? m.book_reader_title({}, options) : <bdi>{title}</bdi>}
            </DialogTitle>
            <DialogDescription className="line-clamp-2">
              {withdrawn ? m.book_reader_changed({}, options) : <bdi>{workTitle}</bdi>}
            </DialogDescription>
          </div>
          <DialogClose
            render={<Button type="button" variant="ghost" size="icon" className="ui-touch-target shrink-0" />}
          >
            <X aria-hidden="true" />
            <span className="sr-only">{m.condition_preset_close({}, options)}</span>
          </DialogClose>
        </div>
        {sample === 'loading' && <p role="status">{m.book_reader_loading({}, options)}</p>}
        {sample === 'unavailable' && (
          <div>
            <p role="status">{m.book_reader_unavailable({}, options)}</p>
            <Button className="ui-control" type="button" variant="outline" onClick={preview}>
              {m.book_reader_retry({}, options)}
            </Button>
          </div>
        )}
        {page && (
          <article
            lang={page.language ?? ''}
            dir={page.direction}
            aria-label={page.title}
            tabIndex={0}
            className="min-w-0 overflow-y-auto overscroll-contain px-1 text-base focus-visible:outline-2 focus-visible:outline-ring"
          >
            <PostReadingBody
              linkedVideos
              {...page.body}
              documentLanguage={page.language}
              documentDirection={page.direction}
              readerIdentity={reading}
              isReaderCurrent={() => reading?.signal.aborted === false}
              wideVisitKey={href}
              locale={locale}
              returnFromFootnotes
            />
          </article>
        )}
        {page && (
          <a
            href={href}
            className={linkClass + ' w-fit max-w-full text-sm font-medium underline'}
            onClick={(event) => rememberListOrigin(event, { opener: opener.current })}
          >
            {m.book_reader_open_chapter({}, options)}
            <span className="sr-only"> {title}</span>
          </a>
        )}
      </DialogContent>
    </Dialog>
  );
}
