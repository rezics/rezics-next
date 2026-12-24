import { useId, useLayoutEffect, useRef } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import type { AccountRenameNavigation } from './account-rename-actions';
import type { AccountRenameFailure } from './account-rename-data';

export function AccountRenameLink({
  className,
  context,
  identityId,
  loading = false,
  failure,
  waiting,
  isCurrent,
  reload,
}: {
  className: string;
  context?: AccountRenameNavigation | null;
  identityId: string;
  loading?: boolean;
  failure?: AccountRenameFailure | undefined;
  waiting: boolean;
  isCurrent: () => boolean;
  reload?: (() => void) | undefined;
}) {
  const id = useId();
  const identity = loading ? null : (context ?? null);
  const href = !failure && identity?.available ? (identity.href ?? null) : null;
  const first = identity?.handle === null && !!href;
  const heading = first ? m.settings_account_first_handle() : m.settings_account_rename_heading();
  const retry = useRef<HTMLButtonElement>(null);
  const destination = useRef<HTMLAnchorElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const keyboardReload = useRef(false);
  useLayoutEffect(() => {
    if (loading || !keyboardReload.current) return;
    keyboardReload.current = false;
    if (!isCurrent()) return;
    const active = document.activeElement;
    if (active !== document.body && active !== retry.current) return;
    const next = destination.current ?? (waiting ? status.current : retry.current);
    if (!next?.closest('[hidden], [inert]')) next?.focus();
  }, [loading, href, waiting, isCurrent]);
  const action = 'ui-control w-full min-w-0 text-center';
  return (
    <div className={className} aria-busy={loading || undefined} aria-labelledby={`${id}-heading`}>
      <div className="min-w-0 space-y-1.5">
        <h3 id={`${id}-heading`} className="font-semibold">
          {heading}
        </h3>
        <div className="space-y-1.5 text-sm text-muted-foreground">
          {href ? (
            <>
              <p id={`${id}-policy`}>{first ? m.settings_account_rename_handleless() : m.rwsafetymenu_forward()}</p>
              <p id={`${id}-confirmation`}>{m.rwsafetymenu_confirm()}</p>
            </>
          ) : (
            <p
              ref={status}
              id={`${id}-status`}
              role={loading || failure || reload ? 'status' : undefined}
              tabIndex={-1}
              aria-describedby={waiting ? `${id}-wait` : undefined}
            >
              {loading
                ? m.rwsafetymenu_loading()
                : failure?.kind === 'denied'
                  ? m.settings_account_rename_denied()
                  : failure?.kind === 'failed'
                    ? m.settings_account_rename_failed()
                    : m.settings_account_rename_unavailable()}
            </p>
          )}
          {waiting ? (
            <p id={`${id}-wait`} role="status">
              {m.settings_retry_wait()}
            </p>
          ) : null}
        </div>
      </div>
      <div className="min-w-0 space-y-1.5">
        {href ? (
          <a
            ref={destination}
            href={href}
            referrerPolicy="no-referrer"
            aria-describedby={`${identityId} ${id}-policy ${id}-confirmation`}
            className={cn(buttonVariants({ variant: 'outline' }), action)}
          >
            {first ? m.settings_account_first_handle_continue() : m.settings_account_rename_continue()}
          </a>
        ) : null}
        {reload ? (
          <Button
            ref={retry}
            type="button"
            variant={href ? 'ghost' : 'outline'}
            className={action}
            disabled={loading || waiting}
            aria-describedby={waiting ? `${id}-status ${id}-wait` : href ? undefined : `${id}-status`}
            onClick={(event) => {
              if (!isCurrent()) return;
              keyboardReload.current = event.detail === 0;
              reload();
            }}
            aria-label={href ? m.settings_account_rename_refresh() : `${m.settings_reload()}: ${heading}`}
          >
            {href ? m.settings_account_rename_refresh() : m.settings_reload()}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
