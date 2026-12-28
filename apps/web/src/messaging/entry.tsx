import { Link } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { MessageCircle, UserPlus } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { useSession } from '../session/query';
import { messagingId } from './address';
import { useMessagingAdmission } from './admission';

export function ProfileMessagingActions({ accountId }: { accountId: string }) {
  const session = useSession();
  if (session.state !== 'signed-in' || session.subject === accountId || !messagingId(accountId)) return null;
  return <ProfileMessagingLinks accountId={accountId} />;
}

function ProfileMessagingLinks({ accountId }: { accountId: string }) {
  const admission = useMessagingAdmission();
  if (admission !== 'available') return null;
  const className = buttonVariants({
    variant: 'outline',
    size: 'sm',
    className: 'ui-control-sm',
  });
  return (
    <>
      <Link to="/messages" search={{ to: accountId }} preload={false} className={className}>
        <MessageCircle aria-hidden="true" />
        {m.messaging_profile_message()}
      </Link>
      <Link to="/messages" search={{ invite: accountId }} preload={false} className={className}>
        <UserPlus aria-hidden="true" />
        {m.messaging_profile_invite()}
      </Link>
    </>
  );
}
