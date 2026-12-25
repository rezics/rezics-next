import { FollowSignIn } from '../../library/follow-sign-in';
import { lazy, Suspense, useSyncExternalStore } from 'react';
import { useSession } from '../../session/query';
import { useLocation, useRouter } from '@tanstack/react-router';

const FollowTargetControl = lazy(async () => {
  const producer = await import('../../library/follow-target-control');
  return { default: producer.FollowTargetControl };
});
const subscribe = () => () => {};

/** Relationship state starts after hydration; Commerce keeps the actual control, queries and writes. */
type AccountFollowProps = { panelTarget?: string; targetId: string; accountId: string; returnTo: string };

export function AccountFollow(props: AccountFollowProps) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return hydrated ? <CurrentAccountFollow {...props} /> : null;
}

function CurrentAccountFollow({ panelTarget, targetId, accountId, returnTo }: AccountFollowProps) {
  const session = useSession();
  const router = useRouter({ warn: false });
  if (session.state === 'signed-out')
    return router ? <RoutedFollowPrompt returnTo={returnTo} /> : <FollowSignIn returnTo={returnTo} />;
  if (session.state !== 'signed-in' || session.subject === accountId) return null;
  return (
    <Suspense fallback={null}>
      <FollowTargetControl targetId={targetId} {...(panelTarget ? { panelTarget } : {})} />
    </Suspense>
  );
}

function RoutedFollowPrompt({ returnTo }: { returnTo: string }) {
  const address = useLocation({ select: (location) => location.publicHref });
  const current = address.split(/[?#]/, 1)[0];
  return <FollowSignIn returnTo={current === returnTo || current?.startsWith(returnTo + '/') ? address : returnTo} />;
}
