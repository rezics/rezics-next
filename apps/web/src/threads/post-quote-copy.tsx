import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { exactRevisionHref, isExactRevisionCitation } from './exact-revision-href';
import {
  capturePostQuote,
  type PostQuote,
  quoteIsCurrent,
  selectedPostQuote,
  subscribePostSelection,
} from './post-quote-selection';
import type { ReplyQuoteReceiver } from './reply-quote-blocks';
import { copyPostReferenceDestination } from './post-reference-copy';

type Props = {
  postId: string;
  revisionId: string;
  frame: RefObject<HTMLElement | null>;
  isCurrent: () => boolean;
  onQuoteReply?: ReplyQuoteReceiver | undefined;
};

export function PostQuoteCopy(props: Props) {
  return <QuoteAction key={`${props.postId}:${props.revisionId}`} {...props} />;
}

function QuoteAction({ postId, revisionId, frame, isCurrent, onQuoteReply }: Props) {
  const [state, setState] = useState<
    'hidden' | 'ready' | 'pending' | 'copied' | 'reply-unavailable' | { quote: PostQuote; href: string }
  >('hidden');
  const field = useRef<HTMLTextAreaElement>(null);
  const manual = typeof state === 'object' ? state : null;
  const current = useRef(isCurrent);
  const attempt = useRef(0);
  useLayoutEffect(() => {
    current.current = isCurrent;
    return () => {
      // A replacement revision can reuse the same frame ref before passive cleanup.
      current.current = () => false;
    };
  }, [isCurrent]);

  useEffect(() => {
    const element = frame.current;
    if (!element || !isExactRevisionCitation(exactRevisionHref({ postId, revisionId }, getLocale()), '')) return;
    const unsubscribe = subscribePostSelection(element, (selected) => {
      // The control owns its selection until blur. Never treat that selection as a new quote.
      if (field.current && element.ownerDocument.activeElement === field.current) return;
      attempt.current++;
      const ready = selected && current.current() && selectedPostQuote(element, postId) !== null;
      setState(ready ? 'ready' : 'hidden');
    });
    return () => {
      attempt.current++;
      unsubscribe();
    };
  }, [frame, postId, revisionId]);

  function sourceHref(quote: PostQuote) {
    const pin =
      quote.range.startContainer.parentElement?.closest<HTMLElement>('[data-translation-revision]')?.dataset
        .translationRevision;
    return exactRevisionHref({ postId, revisionId: pin ?? revisionId }, getLocale()) + (pin ? '#translation' : '');
  }

  function capture() {
    const element = frame.current;
    if (state === 'pending') return;
    if (!element || !current.current()) {
      setState('hidden');
      return;
    }
    const quote = capturePostQuote(element, postId);
    const origin = element.ownerDocument.location.origin;
    const href = quote ? origin + sourceHref(quote) : '';
    if (!quote || !isExactRevisionCitation(href, origin)) {
      setState('hidden');
      return;
    }
    return { element, quote, href };
  }

  function quoteInReply() {
    if (!onQuoteReply || manual) return;
    const selection = capture();
    if (!selection) return;
    const { quote, href } = selection;
    // The range belongs to this frame. Only plain text and its exact source leave it.
    const added = /^https?:\/\//.test(href) && onQuoteReply({ text: quote.text, href });
    setState(added ? 'hidden' : 'reply-unavailable');
  }

  async function copy() {
    const selection = capture();
    if (!selection) return;
    const { element, quote, href } = selection;
    const ticket = ++attempt.current;
    setState('pending');
    let copied = false;
    try {
      const clipboard = element.ownerDocument.defaultView?.navigator.clipboard;
      copied = (await copyPostReferenceDestination(`${quote.text}\n\n${href}`, clipboard)) === 'success';
    } catch {
      // Some browsers deny access to the clipboard property itself.
    }
    if (ticket !== attempt.current || frame.current !== element || !current.current()) return;
    if (!quoteIsCurrent(element, postId, quote, true)) return setState('hidden');
    setState(copied ? 'copied' : { quote, href });
  }

  function canRecover(requireSelection: boolean) {
    const element = frame.current;
    return (
      manual &&
      element &&
      current.current() &&
      manual.href === element.ownerDocument.location.origin + sourceHref(manual.quote) &&
      quoteIsCurrent(element, postId, manual.quote, requireSelection)
    );
  }

  useLayoutEffect(() => {
    const input = field.current;
    if (manual && (!input || !canRecover(input.ownerDocument.activeElement !== input))) setState('hidden');
  });

  if (state === 'hidden') return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      {onQuoteReply && !manual && state !== 'pending' ? (
        <Button
          type="button"
          variant="default"
          size="sm"
          className="ui-control-sm"
          onMouseDown={(event) => event.preventDefault()}
          onClick={quoteInReply}
        >
          {m.post_quote_reply()}
        </Button>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ui-control-sm"
        disabled={state === 'pending'}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => void copy()}
      >
        {m.post_quote_copy()}
      </Button>
      <span role="status">
        {state === 'pending' ? m.post_quote_copy_pending() : null}
        {state === 'copied' ? m.post_quote_copied() : null}
        {onQuoteReply && state === 'reply-unavailable' ? m.post_quote_reply_unavailable() : null}
        {manual ? m.post_quote_copy_failed() : null}
      </span>
      {manual ? (
        <div className="grid min-w-0 basis-full gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="ui-control-sm justify-self-start"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              const input = field.current;
              if (!input || !canRecover(input.ownerDocument.activeElement !== input)) return setState('hidden');
              input.focus();
              input.select();
            }}
          >
            {m.post_quote_select()}
          </Button>
          <Textarea
            ref={field}
            aria-label={m.post_quote_manual()}
            readOnly
            spellCheck={false}
            dir="auto"
            className="max-h-48 overflow-y-auto"
            value={`${manual.quote.text}\n\n${manual.href}`}
            onFocus={(event) => {
              if (!canRecover(false)) return setState('hidden');
              event.currentTarget.select();
            }}
            onCopy={(event) => {
              if (canRecover(false)) return;
              event.preventDefault();
              setState('hidden');
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') event.currentTarget.blur();
            }}
            onBlur={() => setState('hidden')}
          />
        </div>
      ) : null}
    </div>
  );
}
