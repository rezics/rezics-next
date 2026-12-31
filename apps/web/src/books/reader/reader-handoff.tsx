import { QueryClientContext } from '@tanstack/react-query';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { MessageSquareText } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { HandoffExchange } from '../../ai/handoff';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { AuthoringDepartureBoundary } from '../../threads/authoring-departure';
import type { HostedBookViewer } from './native-read';
import { checkReaderSelection, type ReaderAccess } from './native-reader-selection';
import type { PassageBookmarkChapter } from './passage-bookmarks';
import { ReaderReview } from './reader-review';
import { captureReaderSelection, type ReaderAnswer, type ReaderSelection } from './reader-selection';
import type { BookChapterPage } from './source';

export type CheckReading = (chapter: PassageBookmarkChapter, signal: AbortSignal) => Promise<ReaderAccess>;
type Props = {
  page: BookChapterPage;
  current: () => boolean;
  article: RefObject<HTMLElement | null>;
  locale: Locale;
  viewer: HostedBookViewer;
  href: string;
  check?: CheckReading | undefined;
};

type Request = {
  selection: ReaderSelection;
  check: (signal: AbortSignal) => Promise<ReaderAccess>;
  viewer: string | null;
  page: BookChapterPage;
  href: string;
  retire: () => void;
};

/** A renewed session, even for the same subject, must retire an outstanding request. */
export function ReaderHandoff({ page, current, article, locale, viewer, href, check }: Props) {
  const session = readerSessionSource(useContext(QueryClientContext));
  const generation = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const [request, start] = useState<Request | 'missing' | 'withheld'>();
  const button = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<ReaderSelection | undefined>(undefined);
  const dismiss = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    start(undefined);
    returnTo.current = undefined;
    dismiss.current = null;
  }, [generation, current, locale]);

  function open() {
    const owner = article.current;
    if (!owner) return;
    const admitted = () => {
      const account = session.read();
      return (
        current() &&
        article.current === owner &&
        session.snapshot() === generation &&
        (viewer.kind === 'session'
          ? account?.state === 'signed-in' && account.subject === viewer.subject
          : account?.state === 'signed-out')
      );
    };
    if (!admitted()) return start('withheld');
    const selection = captureReaderSelection(page, owner, admitted);
    if (!selection) return start('missing');
    returnTo.current = selection;
    start({
      selection,
      viewer: viewer.kind === 'session' ? viewer.subject : null,
      page,
      href,
      retire() {
        if (returnTo.current !== selection) return;
        returnTo.current = undefined;
        start('withheld');
      },
      async check(signal) {
        if (signal.aborted || !selection.range()) return 'withheld';
        const { chapter } = selection;
        const result = await (
          check
            ? check(chapter, signal)
            : checkReaderSelection({
                data: { chapter, structureRevisionId: page.address.publication.structureRevisionId, viewer, locale },
                signal,
              })
        ).catch(() => 'unavailable' as const);
        return signal.aborted || !selection.range() ? 'withheld' : result;
      },
    });
  }

  function close() {
    start(undefined);
  }

  function restore(selection: ReaderSelection) {
    if (returnTo.current !== selection) return;
    returnTo.current = undefined;
    const { block } = selection;
    const document = block.ownerDocument;
    if (
      document.activeElement !== document.body &&
      document.activeElement !== block &&
      document.activeElement !== button.current
    )
      return;
    const range = selection.range();
    if (!range) return;
    if (!block.hasAttribute('tabindex')) {
      block.tabIndex = -1;
      block.addEventListener('blur', () => block.removeAttribute('tabindex'), { once: true });
    }
    block.focus({ preventScroll: true });
    const target = document.getSelection();
    target?.removeAllRanges();
    target?.addRange(range);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ui-control-sm"
        data-reading-pending={!!request}
        aria-haspopup="dialog"
        aria-expanded={!!request}
        ref={button}
        onMouseDown={(event) => event.preventDefault()}
        onClick={open}
      >
        <MessageSquareText aria-hidden />
        {m.ai_handoff_passage_ask()}
      </Button>
      <ResponsiveDialog
        open={!!request}
        onOpenChange={(value) => {
          if (!value) (dismiss.current ?? close)();
        }}
        onOpenChangeComplete={(value) => {
          // Wait for the dialog to release focus and remove the inert background.
          const selection = returnTo.current;
          if (!value && selection) requestAnimationFrame(() => restore(selection));
        }}
        title={m.ai_handoff_reader_title()}
        description={<bdi className="wrap-anywhere">{page.title}</bdi>}
        closeLabel={m.editor_workbench_close()}
        className="sm:max-w-xl"
        finalFocus={() => (returnTo.current ? false : (button.current ?? false))}
      >
        {request === 'withheld' ? (
          <p role="alert" tabIndex={-1} ref={(notice) => notice?.focus()}>
            {m.ai_handoff_passage_changed()}
          </p>
        ) : request === 'missing' ? (
          <p role="alert">{m.ai_handoff_reader_unavailable()}</p>
        ) : (
          request && <RequestView request={request} dismiss={dismiss} close={close} />
        )}
      </ResponsiveDialog>
    </>
  );
}

function RequestView({
  request,
  dismiss,
  close,
}: {
  request: Request;
  dismiss: RefObject<(() => void) | null>;
  close: () => void;
}) {
  const { selection, check, retire: changed } = request;
  const { context } = selection;
  const [access, setAccess] = useState<'ready' | 'unavailable' | 'checking'>('checking');
  const [answer, setAnswer] = useState<ReaderAnswer>();
  const [attempt, retry] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    void check(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result === 'withheld') return changed();
      setAccess(result);
    });
    return () => controller.abort();
  }, [check, changed, answer, attempt]);
  useLayoutEffect(() => {
    if (access !== 'checking' && (answer || attempt || access !== 'ready')) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [access, answer, attempt]);

  function review(value?: ReaderAnswer) {
    if (!selection.range()) return changed();
    setAccess('checking');
    setAnswer(value);
    retry(attempt + 1);
  }
  if (access === 'checking') return <p role="status">{m.ai_handoff_reader_checking()}</p>;
  if (access === 'unavailable')
    return (
      <div className="grid justify-items-start gap-2">
        <h3 ref={heading} tabIndex={-1} role="alert">
          {m.ai_handoff_reader_interrupted()}
        </h3>
        <Button variant="outline" onClick={() => review(answer)}>
          {m.book_reader_retry()}
        </Button>
      </div>
    );
  const version = shortenIdentifier(context.chapter.targetRevisionId);
  const label = m.ai_handoff_reader_position({ passage: selection.index, version });
  return (
    <div className="grid min-w-0 gap-3 text-sm wrap-anywhere">
      <div className="grid gap-1.5">
        <h3 tabIndex={-1} ref={heading} className="flex flex-wrap items-baseline gap-x-2 font-medium">
          {answer ? m.ai_handoff_reader_evidence() : m.ai_handoff_passage_selected()}
          <span className="text-xs font-normal text-muted-foreground">{label}</span>
        </h3>
        <blockquote dir="auto" className="border-s-2 ps-3 font-serif text-base leading-relaxed whitespace-pre-wrap">
          {answer ? <Evidence text={context.text} citations={answer.citations} /> : context.text}
        </blockquote>
      </div>
      {answer ? (
        <AuthoringDepartureBoundary>
          <ReaderReview
            {...request}
            answer={answer}
            label={label}
            dismiss={dismiss}
            close={close}
            changed={changed}
            again={() => review()}
          />
        </AuthoringDepartureBoundary>
      ) : (
        <>
          <p className="text-muted-foreground">{m.ai_handoff_reader_disclosure()}</p>
          <HandoffExchange
            context={context}
            current={() => {
              if (selection.range()) return true;
              changed();
              return false;
            }}
            onReview={(proposal) => {
              if (proposal.kind === 'reader') review(proposal);
            }}
          />
        </>
      )}
    </div>
  );
}

function Evidence({ text, citations }: Pick<ReaderAnswer, 'citations'> & { text: string }) {
  let end = 0;
  const parts = citations.map((citation, index) => {
    const start = end;
    end = citation.offset + citation.text.length;
    return (
      <span key={citation.offset}>
        {text.slice(start, citation.offset)}
        <mark className="bg-accent font-semibold text-accent-foreground underline decoration-2 underline-offset-4">
          {citation.text}
        </mark>
        <sup className="ms-0.5 font-sans">{index + 1}</sup>
      </span>
    );
  });
  return (
    <>
      {parts}
      {text.slice(end)}
    </>
  );
}
