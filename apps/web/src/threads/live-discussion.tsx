import { ArrowUpRightIcon } from 'lucide-react';
import { useContext, useEffect, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { WritingPresence } from '../presence/indicators';
import { ConversationPostVisible } from './conversation-visibility';

/** The continuous reader keeps several pages mounted. Only ask about rows near the viewport. */
export function PostPresence({
  threadId,
  postId,
  opening,
  row,
}: {
  threadId: string;
  postId: string;
  opening: boolean;
  row: RefObject<HTMLLIElement | null>;
}) {
  const expanded = useContext(ConversationPostVisible);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = row.current;
    if (!element || !expanded || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => setVisible(entries.some((entry) => entry.isIntersecting)), {
      rootMargin: '120px 0px',
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded, row]);
  if (!expanded || !visible) return null;
  return (
    <>
      <WritingPresence topic={{ kind: 'post.editing', threadId, postId }} />
      {!opening && <WritingPresence topic={{ kind: 'thread.replying', threadId, parentId: postId }} />}
    </>
  );
}

/** Keep the visit, selected parent, draft and undo history in this tab. */
export function NewReply({ href, current }: { href: string; current: () => boolean }) {
  return (
    <div role="status">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title={m.guide_new_tab()}
        onClick={(event) => {
          if (!current()) event.preventDefault();
        }}
        className="ui-touch-target inline-flex min-h-9 items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      >
        {m.presence_new_reply()}
        <ArrowUpRightIcon aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />
        <span className="sr-only">{m.guide_new_tab()}</span>
      </a>
    </div>
  );
}
