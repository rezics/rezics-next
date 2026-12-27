import type { PublishedConversation } from '@rezics/document/conversation';
import { Button } from '@rezics/ui/shadcn/button';
import { GitFork, Link2 } from 'lucide-react';
import { useState, type ReactNode, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserPublicOrigin } from '../shell/origin';
import { forkHref, readingHref } from './addresses';
import { selectedCitation } from './citation';
import { help } from './common';

export type Source = Pick<PublishedConversation, 'id' | 'revisionId'>;

export function TurnActions({
  source,
  messageId,
  checking = false,
  bodyRef,
  children,
}: {
  source: Source;
  messageId: string;
  checking?: boolean;
  bodyRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const locale = getLocale();
  const [status, setStatus] = useState<'pending' | 'copied' | { citation: string }>();
  async function cite(button: HTMLButtonElement) {
    const href = new URL(readingHref(locale, source, messageId), browserPublicOrigin()).href;
    const body = bodyRef ? bodyRef.current : document.getElementById('body-' + messageId);
    if (!body) return;
    setStatus('pending');
    const citation = await selectedCitation(body, href).catch(() => href);
    if (!button.isConnected) return;
    try {
      await navigator.clipboard.writeText(citation);
      if (button.isConnected) setStatus('copied');
    } catch {
      if (button.isConnected) setStatus({ citation });
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-x-4 text-muted-foreground">
      {children}
      <Button
        type="button"
        variant="ghost"
        className="px-0 text-sm"
        size="sm"
        disabled={checking || status === 'pending'}
        focusableWhenDisabled={status === 'pending'}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => void cite(event.currentTarget)}
      >
        <Link2 aria-hidden="true" />
        {m.conversation_cite()}
      </Button>
      <a
        className="ui-touch-target inline-flex min-h-9 items-center gap-1.5 text-sm font-medium hover:text-foreground"
        href={forkHref(locale, source, messageId)}
      >
        <GitFork aria-hidden="true" className="size-4" />
        {m.conversation_fork()}
      </a>
      {status && (
        <p className={help + ' w-full wrap-anywhere'} role="status">
          {status === 'pending' ? (
            m.post_references_copy_pending()
          ) : status === 'copied' ? (
            m.knowledge_citation_copied()
          ) : (
            <>
              {m.knowledge_citation_copy_unavailable()}
              <span className="block whitespace-pre-wrap select-all">{status.citation}</span>
            </>
          )}
        </p>
      )}
    </div>
  );
}
