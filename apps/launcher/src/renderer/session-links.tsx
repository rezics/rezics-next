import type { DestinationId, Session } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { CircleAlert, RotateCcw } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { useAction } from './actions';

const linkNames: Record<DestinationId, string> = {
  info: 'Game info',
  guide: 'Guide search',
  community: 'Community',
  atlas: 'Atlas',
};

export function LinkFailure({ destination }: { destination: DestinationId }) {
  return (
    <span className="session-link-failure" role="status">
      <CircleAlert aria-hidden="true" />
      {linkNames[destination]} didn’t open.
    </span>
  );
}

export function SessionLinks({
  api,
  session,
  failed,
  offline,
  railOpen,
}: {
  api: Pick<DesktopApi, 'openDestination'>;
  session: Session;
  failed: DestinationId | undefined;
  offline: boolean;
  railOpen: boolean;
}) {
  const action = useAction();
  const links = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (failed) links.current?.scrollIntoView({ block: 'nearest' });
  }, [failed, railOpen]);

  if (!failed && (offline || !session.destinations.length)) return null;
  return (
    <div className="session-links" ref={links}>
      {failed && (
        <div id="game-link-failure" tabIndex={-1}>
          <LinkFailure destination={failed} />
          <p>{offline ? 'Go online to see game links.' : 'Choose a current link below.'}</p>
        </div>
      )}
      {!offline &&
        session.destinations.map((target) => (
          <Button
            key={target.id}
            variant={target.id === failed ? 'secondary' : 'ghost'}
            aria-disabled={action.pending}
            onClick={() => void action.run(() => api.openDestination(session.sessionId, target.id))}
          >
            {target.id === failed && <RotateCcw aria-hidden="true" />}
            {target.label}
          </Button>
        ))}
    </div>
  );
}
