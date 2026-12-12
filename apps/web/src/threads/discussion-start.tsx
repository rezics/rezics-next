import { Link } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { PlusIcon } from 'lucide-react';
import type { MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { AccountActionDialog } from '../session/account-action-dialog';
import { useSession } from '../session/query';

/** Opens the destination check. Only the signed-in route can admit the editor. */
export function StartDiscussion({
  placeId,
  returnTo,
  current,
}: {
  placeId: string;
  returnTo: string;
  current?: () => boolean;
}) {
  function guard(event: MouseEvent) {
    if (current && !current()) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  const session = useSession();
  const label = (
    <>
      <PlusIcon aria-hidden="true" />
      {m.board_start_thread()}
    </>
  );
  const className = 'h-auto min-h-10 max-w-full whitespace-normal pointer-coarse:min-h-11';
  return session.state === 'signed-out' ? (
    <AccountActionDialog
      returnTo={`/${getLocale()}/discussions/new/${placeId}?returnTo=${encodeURIComponent(returnTo)}`}
      trigger={<Button type="button" className={className} onClickCapture={guard}>{label}</Button>}
    />
  ) : (
    <Link
      to="/discussions/new/$placeId"
      params={{ placeId }}
      preload={false}
      onClick={guard}
      onAuxClick={guard}
      onContextMenu={guard}
      search={{ returnTo }}
      className={buttonVariants({ className })}
    >
      {label}
    </Link>
  );
}
