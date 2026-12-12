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
  parents,
  authors,
  pending,
  onCancel,
  credentialMode,
  canSubmit = true,
  ...composer
}: {
  parentId: string | null;
  parents: ReplyParents;
  authors?: PageAuthors;
  pending: boolean;
  onCancel: () => void;
  initialKey: string;
  initialBody?: import('@rezics/document').DocumentSnapshot;
  canSubmit?: boolean;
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
  return (
    <PostComposer<CreatedPost>
      {...composer}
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
            className="mb-4 flex min-w-0 flex-wrap items-center gap-2 rounded-xl bg-muted/40 p-3 sm:p-4 [overflow-wrap:anywhere]"
            role="status"
            aria-atomic="true"
          >
            <div className="min-w-0 flex-1 basis-48">
              <ReplyContext
                parentId={parentId}
                parents={parents}
                {...(authors ? { authors } : {})}
                composerTarget
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-auto min-h-11 sm:min-h-8 max-w-full shrink text-left leading-snug whitespace-normal [overflow-wrap:anywhere]"
              disabled={pending}
              onClick={onCancel}
            >
              {m.thread_reply_cancel_target()}
            </Button>
          </div>
        )
      }
    />
  );
}
