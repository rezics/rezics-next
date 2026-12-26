import { bylineIdentity } from './byline';
import { replyParentExcerpt } from './reply-parent-read';
import type { RefObject } from 'react';
import { XIcon } from 'lucide-react';
import type { ReplyQuoteReceiver } from './reply-quote-blocks';
import { Button } from '@rezics/ui/shadcn/button';
import type { PageAuthors } from '../identity/read';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { CreatedPost, WriteFailure } from './actions';
import { PostComposer } from './composer';
import { ReplyContext, type ReplyParents } from './reply-context';
import type { ReplyCommand } from './reply-context-intent';
import type { SlowModeVisitOwner } from './slow-mode/contract';

export function ThreadReplyComposer({
  parentId,
  threadTitle,
  docked = false,
  parents,
  authors,
  pending,
  onCancel,
  credentialMode,
  canSubmit = true,
  ...composer
}: {
  parentId: string | null;
  threadTitle?: string | null | undefined;
  docked?: boolean;
  parents: ReplyParents;
  authors?: PageAuthors;
  pending: boolean;
  onCancel: () => void;
  onCollapse?: (hasDraft: boolean) => void;
  initialKey: string;
  initialBody?: import('@rezics/document').DocumentSnapshot;
  canSubmit?: boolean;
  publishingSupported?: boolean;
  suspendedReply?: boolean;
  canStart?: boolean;
  quoteReplyRef?: RefObject<ReplyQuoteReceiver | null>;
  slowModeAdvice?: import('./thread-page').ThreadPageObservation['slowMode'] | undefined;
  slowModeSource?: SlowModeVisitOwner;
  slowModeSelection?: SlowModeVisitOwner;
  containerId: string;
  boardId?: string;
  credentialMode: string;
  focusRequest: number;
  onPendingChange: (pending: boolean) => void;
  onSubmit: (input: ReplyCommand) => Promise<{ ok: true; value: CreatedPost } | WriteFailure>;
  onSuccess: (post: CreatedPost) => void;
}) {
  // Reuse only the visible parent projection. A missing or withdrawn parent contributes no author or text.
  const parent = parentId ? parents.get(parentId) : undefined;
  const available =
    parent && parent.id === parentId && parent.availability === 'available' && parent.body && authors
      ? parent
      : undefined;
  const author = available?.authorId ? bylineIdentity(authors?.[available.authorId], authors) : undefined;
  const destination = [
    threadTitle,
    parentId &&
      (available
        ? m.conversation_reply()
        : parent?.availability === 'erased'
          ? m.thread_reply_parent_deleted()
          : m.thread_reply_parent_unavailable()),
    author?.name,
    author?.sharedName && author.secondaryHandle,
    available?.publishedByDelegate && m.publishing_byline(),
    available?.body && replyParentExcerpt(available.body),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <PostComposer<CreatedPost>
      destination={destination || m.threads_untitled()}
      {...composer}
      docked={docked}
      canSubmit={canSubmit}
      replyTargetId={parentId}
      slowModeScopeKey={JSON.stringify([
        composer.boardId,
        composer.containerId,
        parentId,
        composer.focusRequest,
        getLocale(),
        credentialMode,
      ])}
      slowModeCredentialMode={credentialMode}
      replyContext={
        parentId === null || !canSubmit ? null : (
          <div
            className="mb-1 flex min-w-0 items-start max-md:items-center gap-2 [overflow-wrap:anywhere] [&_[data-slot=reply-context]]:mb-0 [&_[data-slot=reply-context]]:space-y-0"
            role="status"
            aria-atomic="true"
          >
            <div className="min-w-0 flex-1">
              <ReplyContext
                parentId={parentId}
                parents={parents}
                {...(authors ? { authors } : {})}
                composerTarget
                docked={docked}
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target"
              title={m.thread_reply_cancel_target()}
              disabled={pending}
              onClick={onCancel}
            >
              <XIcon aria-hidden="true" />
              <span className="sr-only">{m.thread_reply_cancel_target()}</span>
            </Button>
          </div>
        )
      }
    />
  );
}
