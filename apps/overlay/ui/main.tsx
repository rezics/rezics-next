import {
  atlasChangeNotice,
  defaultOverlayShortcut,
  gameDestinationKey,
  overlayShortcutLabels,
  type DestinationId,
  type GameDestination,
  type OverlayShortcut,
  type Session,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { navigateController, type ControllerAction } from '@rezics/ui/hooks/controller-navigation';
import { Kbd } from '@rezics/ui/shadcn/kbd';
import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './overlay.css';

type OverlaySession = Pick<Session, 'sessionId' | 'title' | 'startedAt' | 'destinations' | 'panels'>;
type OverlayState = {
  mode: 'hidden' | 'hud' | 'interactive';
  session: OverlaySession | null;
  shortcut?: OverlayShortcut;
  controller?: 'south' | 'east' | 'south-large' | 'east-large' | null;
  interactionId: number | null;
};
type Command =
  | { type: 'ready' }
  | ({ sessionId: string; interactionId: number } & (
      | { type: 'hide' | 'hud' }
      | { type: 'open-destination'; destination: DestinationId; selection?: number }
    ));

declare global {
  interface Window {
    ipc?: { postMessage(value: string): void };
  }
}

function post(command: Command) {
  window.ipc?.postMessage(JSON.stringify(command));
}

function Overlay() {
  const [view, setView] = useState<OverlayState>({ mode: 'hidden', session: null, interactionId: null });
  const { mode, session, interactionId, shortcut = defaultOverlayShortcut } = view;
  const heading = useRef<HTMLHeadingElement>(null);
  const focusBeforeUpdate = useRef<Element | null>(null);
  const [selectionLost, setSelectionLost] = useState<{ atlas: string } | 'panel'>();
  const interactive = mode === 'interactive';
  const sessionId = session?.sessionId;

  useEffect(() => {
    const receive = (event: Event) => {
      focusBeforeUpdate.current = document.hasFocus() ? document.activeElement : null;
      setView((event as CustomEvent<OverlayState>).detail);
    };
    window.addEventListener('rezics-overlay-state', receive);
    post({ type: 'ready' });
    return () => window.removeEventListener('rezics-overlay-state', receive);
  }, []);

  useLayoutEffect(() => {
    setSelectionLost(undefined);
    heading.current?.focus();
  }, [interactive, sessionId, interactionId]);

  useLayoutEffect(() => {
    const previous = focusBeforeUpdate.current;
    focusBeforeUpdate.current = null;
    // A live update can remove the focused link. Never promote a different action under Enter.
    if (
      heading.current &&
      previous &&
      !previous.isConnected &&
      document.hasFocus() &&
      document.activeElement === document.body
    ) {
      setSelectionLost(
        previous.getAttribute('data-destination') === 'atlas' ? { atlas: previous.textContent?.trim() ?? '' } : 'panel',
      );
      heading.current.focus();
    }
  }, [view]);

  useEffect(() => {
    if (!interactive || !sessionId || interactionId == null) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
      event.preventDefault();
      post({ type: 'hide', sessionId, interactionId });
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [interactive, sessionId, interactionId]);

  const controller = view.controller;
  const primary = controller?.startsWith('east') ? 'east' : 'south';
  useEffect(() => {
    if (!controller || !interactive || !sessionId || interactionId == null) return;
    const handle = (event: Event) => {
      const { detail } = event as CustomEvent<{ interactionId: number; action: ControllerAction }>;
      if (detail.interactionId !== interactionId) return;
      navigateController(detail.action, { primary, back: () => post({ type: 'hide', sessionId, interactionId }) });
    };
    window.addEventListener('rezics-controller', handle);
    return () => window.removeEventListener('rezics-controller', handle);
  }, [controller, primary, interactive, sessionId, interactionId]);

  if (!session || mode === 'hidden') return null;

  if (!interactive) {
    return (
      <aside className="hud">
        <span>{session.title}</span>
        <Kbd>{controller ? 'View + Menu' : overlayShortcutLabels[shortcut]}</Kbd>
      </aside>
    );
  }

  if (interactionId == null) return null;
  const panel = { sessionId: session.sessionId, interactionId };
  const open = (link: GameDestination) =>
    post({ type: 'open-destination', ...panel, destination: link.id, selection: link.selection });

  function wrapTab(event: ReactKeyboardEvent<HTMLElement>) {
    if (
      event.key !== 'Tab' ||
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;

    // WebView2 can leave focus on the document when tabbing past either edge.
    const stops = event.currentTarget.querySelectorAll<HTMLElement>('button:enabled, [tabindex="0"]');
    const first = stops[0];
    const last = stops[stops.length - 1];
    const atEdge = event.shiftKey ? event.target === heading.current || event.target === first : event.target === last;
    if (!atEdge) return;
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }

  return (
    <main className="panel" data-controller={controller} aria-labelledby="game-title" onKeyDown={wrapTab}>
      <header className="panel-header">
        <h1
          id="game-title"
          title={session.title}
          ref={heading}
          tabIndex={-1}
          onBlur={() => setSelectionLost(undefined)}
        >
          {session.title}
        </h1>
        {controller && (
          <p className="pad-tips">
            D-pad Move · {primary === 'south' ? 'A Select · B Back' : 'B Select · A Back'} · LB/RB Scroll
          </p>
        )}
        <div className="panel-actions">
          <Button size="lg" className="ui-control-lg" onClick={() => post({ type: 'hide', ...panel })}>
            Return to game <Kbd>Esc</Kbd>
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="ui-control-lg"
            aria-describedby="pin-help"
            onClick={() => post({ type: 'hud', ...panel })}
          >
            Pin compact view
          </Button>
        </div>
        <p id="pin-help">
          Clicks pass through the pinned view. <br />
          <span hidden={!!selectionLost}>
            Reopen with <Kbd>{overlayShortcutLabels[shortcut]}</Kbd>
            {controller && ' or hold View + Menu'}
          </span>
          <span role="status">
            {selectionLost === 'panel'
              ? 'Panel updated. Press Tab to choose again.'
              : selectionLost && atlasChangeNotice(selectionLost.atlas, session.destinations)}
          </span>
        </p>
      </header>

      {(session.destinations.length > 0 || !!session.panels?.length) && (
        <div className="panel-scroll" data-controller-scroll="" role="region" aria-label="Overlay content" tabIndex={0}>
          {session.destinations.length > 0 && (
            <nav aria-label="Open in browser" className="game-links">
              <h2>Open in browser</h2>
              {session.destinations.map((link) => (
                <Button
                  key={gameDestinationKey(link)}
                  data-destination={link.id}
                  variant="secondary"
                  size="lg"
                  className="ui-control-lg"
                  onClick={() => open(link)}
                >
                  {link.label}
                </Button>
              ))}
            </nav>
          )}

          {session.panels?.map((panel) => {
            const link = session.destinations.find(({ id }) => id === panel.destination);
            return (
              <section key={panel.id} className="extension">
                <h2>{panel.title}</h2>
                <p>{panel.text}</p>
                {link && (
                  <Button
                    key={link.id}
                    variant="link"
                    size="lg"
                    className="ui-control-lg"
                    aria-description="Opens in browser"
                    onClick={() => open(link)}
                  >
                    {link.label} <span aria-hidden="true">↗</span>
                  </Button>
                )}
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Overlay />);
