import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { SearchProgress, preparationDelay } from '../../search/search-window/progress';
import { useId, type MouseEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@rezics/ui/shadcn/empty';
import { m } from '../../paraglide/messages.js';
import { isCanonicalPublicHandle } from './handle';
import type { PublicReadState } from './read';

export function PublicAccountState({
  state,
  retry,
  retryAt,
  check,
  requestedHandle,
  page = false,
}: {
  state: PublicReadState | 'invalid-cursor';
  page?: boolean;
  retryAt?: number | undefined;
  check?: { owner: string; receipt: unknown; read: () => void } | undefined;
  requestedHandle?: string;
  retry?: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
}) {
  const headingId = useId();
  const waiting = useRetryWait(state === 'unavailable' ? retryAt : undefined);
  const showHandle = page && state === 'unavailable' && isCanonicalPublicHandle(requestedHandle);
  const text =
    state === 'denied'
      ? m.public_account_denied()
      : state === 'preparing'
        ? m.public_account_preparing()
        : state === 'invalid-cursor'
          ? m.public_account_cursor_expired()
          : m.public_account_unavailable();
  return (
    <Empty role={state === 'unavailable' ? 'alert' : 'status'} className="p-6 sm:p-10">
      <EmptyHeader>
        {page ? (
          <EmptyTitle>
            <h1 id={headingId} className="wrap-anywhere">
              {m.public_account_heading()}
              {showHandle && (
                <>
                  {' '}
                  · <bdi dir="ltr">@{requestedHandle}</bdi>
                </>
              )}
            </h1>
          </EmptyTitle>
        ) : null}
        <EmptyDescription>{text}</EmptyDescription>
      </EmptyHeader>
      {state === 'preparing' && check && (
        <SearchProgress
          key={check.owner}
          receipt={check.receipt}
          retryAt={retryAt}
          delay={preparationDelay}
          limit={8}
          read={check.read}
        />
      )}
      {state === 'unavailable' && retry && (
        <Button
          variant="outline"
          className="ui-control"
          aria-describedby={showHandle ? headingId : undefined}
          disabled={waiting}
          onClick={retry}
        >
          {m.public_account_retry()}
        </Button>
      )}
    </Empty>
  );
}
