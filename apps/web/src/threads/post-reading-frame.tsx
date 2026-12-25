import type { ReactNode, Ref } from 'react';
import { ContentItemFrame } from '@rezics/ui/content-item';
import { useConversationRowControls } from './conversation-visibility';
import './post-reading.css';

/** Reading anatomy only. Actions, reply context and editors retain their own authority and lifetime. */
export function PostReadingFrame({
  anchorId,
  itemRef,
  byline,
  actions,
  context,
  children,
}: {
  anchorId: string;
  itemRef?: Ref<HTMLLIElement>;
  byline: ReactNode;
  actions: ReactNode;
  context?: ReactNode;
  children: ReactNode;
}) {
  const controls = useConversationRowControls();
  return (
    <li
      id={anchorId}
      ref={itemRef}
      tabIndex={-1}
      data-slot="post-reading-frame"
      className="post-reading-frame min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+4rem)] rounded-xl target:ring-2 target:ring-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <ContentItemFrame as="article" data-slot="content-item-frame" className="min-w-0 rounded-lg pb-3">
        <header
          data-slot="post-reading-identity"
          className="post-reading-header mb-3 flex min-w-0 flex-wrap items-center gap-x-2 [overflow-wrap:anywhere]"
        >
          {byline}
          {controls}
        </header>
        {context ? (
          <div data-slot="post-reading-context" className="mb-1 min-w-0 empty:hidden [overflow-wrap:anywhere]">
            {context}
          </div>
        ) : null}
        {children}
        <div
          data-slot="post-conversation-actions"
          className="mt-3 min-w-0 max-w-full [overflow-wrap:anywhere] [&_[data-slot=feed-action-bar]]:flex-wrap [&_[data-slot=feed-action-bar]]:justify-start [&_[data-slot=feed-action-bar]_button]:whitespace-normal [&_[data-slot=feed-action-bar]_button]:[overflow-wrap:anywhere] [&_[data-slot=feed-action-bar]_a]:whitespace-normal [&_[data-slot=feed-action-bar]_a]:[overflow-wrap:anywhere]"
        >
          {actions}
        </div>
      </ContentItemFrame>
    </li>
  );
}
