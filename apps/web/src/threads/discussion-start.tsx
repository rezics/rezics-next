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
  placeTitle,
  returnTo,
  current,
}: {
  placeId: string;
  placeTitle?: string;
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
  const className = 'ui-control';
  return session.state === 'signed-out' ? (
    <AccountActionDialog
      action={{ label: m.board_start_thread(), target: placeTitle ?? m.board_directory_discussion() }}
      returnTo={`/${getLocale()}/discussions/new/${placeId}?returnTo=${encodeURIComponent(returnTo)}`}
      trigger={
        <Button type="button" className={className} onClickCapture={guard}>
          {label}
        </Button>
      }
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
