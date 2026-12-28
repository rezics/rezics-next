import type { PageAuthor } from '../identity/read';
import { isMentionHandle } from '../kernel/mention-handles';

type BoardBylineAuthor = Readonly<{
  state: 'available';
  id: string;
  kind: 'actor' | 'organization';
  handle: string | null;
  displayName: string | null;
  automated: boolean;
}>;
export type BylineAuthor = PageAuthor | BoardBylineAuthor;

export function publicIdentity(author: BylineAuthor | undefined) {
  if (!author || author.state === 'deleted') return;
  const handle = isMentionHandle(author.handle) ? author.handle : null;
  const name = author.displayName?.trim() || (handle && `@${handle}`);
  if (!name) return;
  return { name, handle };
}
