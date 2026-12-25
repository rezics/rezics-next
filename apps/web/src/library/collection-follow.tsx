import { Button } from '@rezics/ui/shadcn/button';
import { LockKeyholeIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { useSession } from '../session';
import { AccountActionDialog } from '../session/account-action-dialog';
import { FollowTargetControl } from './follow-target-control';

export function CollectionFollow({
  id,
  title,
  following,
  returnTo,
}: {
  id: string;
  title: string;
  following: boolean | null | undefined;
  returnTo: string;
}) {
  const session = useSession();
  if (session.state === 'signed-out')
    return (
      <AccountActionDialog
        returnTo={returnTo}
        action={{ label: m.library_follow(), target: title }}
        trigger={
          <Button type="button" variant="outline" className="ui-control">
            <LockKeyholeIcon aria-hidden />
            {m.library_follow()}
          </Button>
        }
      />
    );
  return <FollowTargetControl targetId={id} panelTarget={title} {...(following === undefined ? {} : { following })} />;
}
