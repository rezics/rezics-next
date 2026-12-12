import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useId, useLayoutEffect, useRef } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import type { AccountRenameNavigation } from './account-rename-actions';
import type { AccountRenameFailure } from './account-rename-data';

export function AccountRenameLink({
  className,
  context,
  loading = false,
  failure,
  waiting,
  isCurrent,
  reload,
}: {
  className: string;
  context?: AccountRenameNavigation | null;
  loading?: boolean;
  failure?: AccountRenameFailure | undefined;
  waiting: boolean;
  isCurrent: () => boolean;
  reload?: (() => void) | undefined;
}) {
  const id = useId();
  const identity = loading ? null : (context ?? null);
  const href = !failure && identity?.available ? (identity.href ?? null) : null;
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
  const action = 'h-auto min-h-11 w-full min-w-0 max-w-full whitespace-normal text-center [overflow-wrap:anywhere]';
  return (
    <div className={className} aria-busy={loading || undefined} aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`} className="font-semibold">
        {m.settings_account_rename_heading()}
      </h3>
      {identity ? (
        <p
          id={`${id}-identity`}
          dir="auto"
          className="w-full min-w-0 whitespace-normal text-base leading-relaxed font-medium [overflow-wrap:anywhere]"
        >
          {identity.handle ? `@${identity.handle}` : m.settings_account_rename_handleless()}
        </p>
      ) : null}
      <div className="col-start-1 min-w-0 space-y-1.5 text-sm text-muted-foreground">
        {href ? (
          <>
            <p id={`${id}-policy`}>{m.rwsafetymenu_forward()}</p>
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
      <div className="min-w-0 space-y-1.5">
        {href ? (
          <a
            ref={destination}
            href={href}
            referrerPolicy="no-referrer"
            aria-describedby={`${id}-identity ${id}-policy ${id}-confirmation`}
            className={cn(buttonVariants({ variant: 'outline' }), action)}
          >
            {m.settings_account_rename_continue()}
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
            aria-label={`${m.settings_reload()}: ${m.settings_account_rename_heading()}`}
          >
            {m.settings_reload()}
          </Button>
        ) : null}
        {identity ? (
          <details className="min-w-0 max-w-full text-sm text-muted-foreground">
            <NativeDisclosureSummary className="min-h-11 max-w-full cursor-pointer content-center rounded-sm whitespace-normal [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring">
              {m.settings_account_reference_details()}
            </NativeDisclosureSummary>
            <p className="max-w-full py-2 [overflow-wrap:anywhere]">
              {m.settings_account_rename_identity({ account: identity.accountId })}
            </p>
          </details>
        ) : null}
      </div>
    </div>
  );
}
