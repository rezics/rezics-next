import type { PageAuthor } from '../identity/read';
import { isMentionHandle } from '../kernel/mention-handles';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export function postAuthorName(author?: PageAuthor) {
  if (!author || author.state === 'deleted') return null;
  return author.displayName || (isMentionHandle(author.handle) ? '@' + author.handle : null);
}

// A position on a sorted page can change between saving and returning. Use the same
// Post byline on both visits without ever reading text from the body or its parent.
export function savedPostByline(post: { createdAt: string; isReply: boolean }, author: string | null, locale: string) {
  const created = new Date(post.createdAt);
  const time =
    created.toLocaleString(locale, {
      dateStyle: 'medium',
      timeStyle: created.getUTCSeconds() ? 'medium' : 'short',
      timeZone: 'UTC',
      hourCycle: 'h23',
    }) + '\u00a0UTC';
  const kind = post.isReply ? m.own_drafts_reply() : m.own_drafts_post();
  const title = [author, kind].filter(Boolean).join(' · ');
  return { title, time: m.rwcreatedate_posted({ time }) };
}

export function savedPostSource(thread: string, post: { createdAt: string; isReply: boolean }, author: string | null) {
  const { title, time } = savedPostByline(post, author, getLocale());
  return [title, time, thread].join(' · ');
}
