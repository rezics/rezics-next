import { bylineIdentity } from './byline';
import { replyParentExcerpt } from './reply-parent-excerpt';
import type { RefObject } from 'react';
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
  interactivePilot,
  threadTitle,
  docked = false,
  parents,
  authors,
  pending,
  onReplyToThread,
  credentialMode,
  canSubmit = true,
  ...composer
}: {
  parentId: string | null;
  interactivePilot?: boolean;
  threadTitle?: string | null | undefined;
  docked?: boolean;
  parents: ReplyParents;
  authors?: PageAuthors;
  pending: boolean;
  onReplyToThread: () => void;
  onCollapse?: (hasDraft: boolean) => void;
  initialKey: string;
  initialBody?: import('@rezics/document').DocumentSnapshot;
  canSubmit?: boolean;
  publishingSupported?: boolean;
  suspendedReply?: boolean;
  accountPreferencesActive?: boolean;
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
  const target =
    parentId === null ? (
      <p className="line-clamp-2 text-sm">
        <span className="text-muted-foreground">{m.thread_reply_to_discussion()}</span>
        {' · '}
        <bdi className="font-medium">{threadTitle || m.threads_untitled()}</bdi>
      </p>
    ) : (
      <ReplyContext
        parentId={parentId}
        parents={parents}
        {...(authors ? { authors } : {})}
        composerTarget
        docked={docked}
      />
    );
  const action = parentId !== null && (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="ui-control max-w-[42%] shrink px-2 leading-snug"
      disabled={pending}
      onClick={onReplyToThread}
    >
      {m.thread_reply_cancel_target()}
    </Button>
  );
  return (
    <PostComposer<CreatedPost>
      destination={destination || m.threads_untitled()}
      {...composer}
      interactive={interactivePilot ? {} : undefined}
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
      replyDelivery={canSubmit ? { target, action } : undefined}
    />
  );
}
