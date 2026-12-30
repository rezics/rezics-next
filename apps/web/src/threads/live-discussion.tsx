import { useContext, useEffect, useState, type RefObject } from 'react';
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
