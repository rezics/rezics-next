import { lazy, Suspense, useSyncExternalStore } from 'react';
import { useSession } from '../../session/query';
import { useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { AccountActionDialog } from '../../session/account-action-dialog';
import { m } from '../../paraglide/messages.js';

const FollowTargetControl = lazy(async () => {
  const producer = await import('../../library/follow-target-control');
  return { default: producer.FollowTargetControl };
});
const subscribe = () => () => {};

/** Relationship state starts after hydration; Commerce keeps the actual control, queries and writes. */
type AccountFollowProps = { targetId: string; accountId: string; returnTo: string };

export function AccountFollow(props: AccountFollowProps) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return hydrated ? <CurrentAccountFollow {...props} /> : null;
}

function CurrentAccountFollow({ targetId, accountId, returnTo }: AccountFollowProps) {
  const session = useSession();
  const router = useRouter({ warn: false });
  if (session.state === 'signed-out') {
    const address = router?.state.location.publicHref;
    const current = address?.split(/[?#]/, 1)[0];
    return (
      <AccountActionDialog
        returnTo={address && (current === returnTo || current?.startsWith(returnTo + '/')) ? address : returnTo}
        trigger={
          <Button
            variant="outline"
            size="sm"
            className="h-auto min-h-8 max-w-full whitespace-normal pointer-coarse:min-h-11"
          >
            {m.library_follow()}
          </Button>
        }
      />
    );
  }
  if (session.state !== 'signed-in' || session.subject === accountId) return null;
  return (
    <Suspense fallback={null}>
      <FollowTargetControl targetId={targetId} />
    </Suspense>
  );
}
