import { useRef, useState, type ReactNode } from 'react';
import { BellIcon, PlusIcon, UserPlusIcon } from 'lucide-react';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import type { FollowActionPresentation } from '../library/follow-control';
import { m } from '../paraglide/messages.js';
import { AccountActionDialog } from '../session/account-action-dialog';
import type { CommunityVisitApplication } from './contract/visit';

export type SpaceFollowSession = 'unknown' | 'unavailable' | 'signed-out' | 'signed-in';

const emptyFollow = { following: false, entry: null };

export function SpaceHomeActions({
  targetId,
  Follow,
  returnTo,
  locale,
  session,
  membership,
  moreActions,
  discussionHref,
  discussionWatch,
}: {
  targetId: string;
  Follow: CommunityVisitApplication['Follow'];
  returnTo: string;
  locale: string;
  session: SpaceFollowSession;
  membership?: ReactNode;
  moreActions: (follow: MenuEntry | null) => ReactNode;
  discussionHref?: string | undefined;
  discussionWatch?: ReactNode;
}) {
  const [accountOpen, setAccountOpen] = useState(false);
  const more = useRef<HTMLDivElement>(null);

  function controls({ following, entry }: FollowActionPresentation) {
    const followEntry = !following && entry ? { ...entry, icon: <UserPlusIcon /> } : null;
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2" data-slot="community-home-actions">
        {discussionHref ? (
          session === 'signed-out' ? (
            <AccountActionDialog
              returnTo={discussionHref}
              trigger={
                <Button variant="outline" className="pointer-coarse:min-h-11">
                  <PlusIcon aria-hidden="true" />
                  {m.board_start_thread()}
                </Button>
              }
            />
          ) : (
            <Button
              nativeButton={false}
              variant="outline"
              className="pointer-coarse:min-h-11"
              render={<a href={discussionHref} />}
            >
              <PlusIcon aria-hidden="true" />
              {m.board_start_thread()}
            </Button>
          )
        ) : null}
        {following ? (
          <SpaceFollowNotifications locale={locale} entry={entry} discussionWatch={discussionWatch} />
        ) : null}
        {membership}
        <div ref={more}>{moreActions(followEntry)}</div>
      </div>
    );
  }

  return (
    <>
      {session === 'signed-in' ? (
        <Follow targetId={targetId} renderAction={controls} />
      ) : (
        controls(
          session === 'signed-out'
            ? {
                following: false,
                entry: { type: 'item', label: m.library_follow(), onSelect: () => setAccountOpen(true) },
              }
            : emptyFollow,
        )
      )}
      {session === 'signed-out' ? (
        <AccountActionDialog
          returnTo={returnTo}
          open={accountOpen}
          onOpenChange={setAccountOpen}
          finalFocus={() => more.current?.querySelector('button') ?? null}
        />
      ) : null}
      {session === 'unavailable' ? (
        <Button type="button" variant="outline" onClick={() => window.location.reload()}>
          {m.shell_client_reload()}
        </Button>
      ) : null}
    </>
  );
}

function SpaceFollowNotifications({
  discussionWatch,
  locale,
  entry,
}: {
  discussionWatch?: ReactNode;
  locale: string;
  entry: MenuEntry | null;
}) {
  const [open, setOpen] = useState(false);
  const bell = useRef<HTMLButtonElement>(null);
  const entries: MenuEntry[] = [
    discussionWatch
      ? { type: 'item', label: m.space_follow_discussion_notifications(), onSelect: () => setOpen(true) }
      : { type: 'link', label: m.settings_notifications_heading(), href: `/${locale}/settings#notifications` },
    { type: 'link', label: m.shell_manage_following(), href: `/${locale}/library/following?kind=space` },
  ];
  if (entry) entries.push(entry);
  return (
    <>
      <Menu
        title={m.space_follow_notifications()}
        entries={entries}
        closeOnNavigation
        trigger={
          <Button
            ref={bell}
            type="button"
            variant="outline"
            size="icon"
            className="pointer-coarse:size-11"
            aria-label={m.space_follow_notifications()}
          >
            <BellIcon aria-hidden="true" />
          </Button>
        }
      />
      {discussionWatch ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent finalFocus={() => bell.current}>
            <DialogTitle>{m.space_follow_discussion_notifications()}</DialogTitle>
            {discussionWatch}
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
