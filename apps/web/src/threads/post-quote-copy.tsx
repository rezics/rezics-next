import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { exactRevisionHref, isExactRevisionCitation } from './exact-revision-href';
import { selectedPostQuote, subscribePostSelection } from './post-quote-selection';
import { copyPostReferenceDestination } from './post-reference-copy';

type Props = {
  postId: string;
  revisionId: string;
  frame: RefObject<HTMLElement | null>;
  isCurrent: () => boolean;
};

export function PostQuoteCopy(props: Props) {
  return <QuoteAction key={`${props.postId}:${props.revisionId}`} {...props} />;
}

function QuoteAction({ postId, revisionId, frame, isCurrent }: Props) {
  const [state, setState] = useState<'hidden' | 'ready' | 'pending' | 'copied' | 'failed'>('hidden');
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
      attempt.current++;
      const ready = selected && current.current() && selectedPostQuote(element, postId) !== null;
      setState(ready ? 'ready' : 'hidden');
    });
    return () => {
      attempt.current++;
      unsubscribe();
    };
  }, [frame, postId, revisionId]);

  async function copy() {
    const element = frame.current;
    if (!element || !current.current() || state === 'pending') return;
    const text = selectedPostQuote(element, postId);
    const origin = element.ownerDocument.location.origin;
    const href = origin + exactRevisionHref({ postId, revisionId }, getLocale());
    if (!text || !isExactRevisionCitation(href, origin)) {
      setState('hidden');
      return;
    }
    const ticket = ++attempt.current;
    setState('pending');
    let copied = false;
    try {
      const clipboard = element.ownerDocument.defaultView?.navigator.clipboard;
      copied = (await copyPostReferenceDestination(`${text}\n\n${href}`, clipboard)) === 'success';
    } catch {
      // Some browsers deny access to the clipboard property itself.
    }
    if (ticket === attempt.current && frame.current === element && current.current())
      setState(copied ? 'copied' : 'failed');
  }

  if (state === 'hidden') return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-auto max-w-full whitespace-normal"
        disabled={state === 'pending'}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => void copy()}
      >
        {m.post_quote_copy()}
      </Button>
      <span role="status">
        {state === 'pending' ? m.post_quote_copy_pending() : null}
        {state === 'copied' ? m.post_quote_copied() : null}
        {state === 'failed' ? m.post_quote_copy_failed() : null}
      </span>
    </div>
  );
}
