import type { DestinationId, Session } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { CircleAlert, RotateCcw } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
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
    <span className="session-link-failure">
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
  const [atlasChanged, setAtlasChanged] = useState(false);
  const hasAtlas = !offline && session.destinations.some(({ id }) => id === 'atlas');
  const preserveFocus = useCallback((button: HTMLElement | null) => {
    if (!button) return;
    return () => {
      // A removed or replaced choice must never move Enter to another destination.
      if (document.hasFocus() && document.activeElement === button) {
        links.current?.focus({ preventScroll: true });
        setAtlasChanged(button.dataset.destination === 'atlas');
      }
    };
  }, []);
  const available = session.destinations.some(({ id }) => id === failed);
  useLayoutEffect(() => {
    if (atlasChanged && !hasAtlas) setAtlasChanged(false);
    if (failed || atlasChanged) links.current?.scrollIntoView({ block: 'nearest' });
    else if (links.current?.contains(document.activeElement))
      document.activeElement?.scrollIntoView({ block: 'nearest' });
  }, [failed, railOpen, offline, atlasChanged, hasAtlas]);

  if (!failed && (offline || !session.destinations.length)) return null;
  return (
    <div
      className="session-links"
      ref={links}
      role="group"
      aria-label="Game links"
      tabIndex={-1}
      onBlur={() => setAtlasChanged(false)}
    >
      {failed && (
        <div id="game-link-failure" role="alert" tabIndex={-1}>
          <LinkFailure destination={failed} />
          <p>
            {offline
              ? 'Use online mode for game links.'
              : available
                ? 'Retry or choose another link.'
                : session.destinations.length
                  ? 'Choose another link.'
                  : 'No game links are available.'}
          </p>
        </div>
      )}
      <p role="status" className={atlasChanged && hasAtlas ? 'session-link-update' : 'sr-only'}>
        {atlasChanged && hasAtlas && 'Atlas revision changed. Press Tab to choose again.'}
      </p>
      {!offline &&
        session.destinations.map((target) => (
          <Button
            key={target.id === 'atlas' ? `atlas:${target.label}` : target.id}
            data-destination={target.id}
            ref={preserveFocus}
            variant={target.id === failed ? 'secondary' : 'ghost'}
            disabled={action.pending}
            focusableWhenDisabled
            onClick={() => void action.run(() => api.openDestination(session.sessionId, target.id))}
          >
            {target.id === failed && <RotateCcw aria-hidden="true" />}
            {target.label}
          </Button>
        ))}
    </div>
  );
}
