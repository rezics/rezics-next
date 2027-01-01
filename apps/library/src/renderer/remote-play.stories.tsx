import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { description, paint, sail } from './stories/remote-play/board';
import { localPreview, type Role } from './remote-play/pair';
import { RemotePlaySettings, usePair } from './remote-play/settings';
import { PlayPair, type Move, type DemoPanel } from './stories/remote-play/pair';

function RemotePlay({ role }: { role: Role }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [board, setBoard] = useState({ x: 1, y: 2, score: 0 });
  const {
    host,
    idle,
    live,
    video,
    panel: status,
    pair,
    exchange,
    start,
    stop,
  } = usePair(
    role,
    (element, update) => new PlayPair(role, element, update, canvas.current!, move),
    'Invite one guest to play the demo.',
  );
  const panel = status as DemoPanel;
  const showBoard = host;
  const showMoves = showBoard || (live && panel.control);
  useEffect(() => {
    if (!showBoard) return;
    const draw = () => {
      paint(board, canvas.current!);
      pair.current?.mark(canvas.current!);
    };
    draw();
    const timer = window.setInterval(draw, 180);
    return () => clearInterval(timer);
  }, [board, showBoard]);
  function move(direction: Move) {
    setBoard((before) => sail(before, direction));
  }

  return (
    <main className="mx-auto grid max-w-6xl gap-5 p-4 text-sm sm:p-8">
      <header className="space-y-2">
        <p className="font-medium text-muted-foreground">REZICS Library · Local experiment</p>
        <h1>{host ? 'Host a game' : 'Join a game'}</h1>
      </header>
      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.8fr)_minmax(20rem,1fr)]">
        <section className="grid min-w-0 gap-3" aria-label="Play area">
          <canvas
            hidden={!showBoard}
            ref={canvas}
            width={800}
            height={440}
            className="aspect-[20/11] w-full rounded-xl"
            aria-label={description(board)}
          />
          <video
            hidden={showBoard || (!host && !live)}
            ref={video}
            muted
            playsInline
            autoPlay
            controls={!host}
            className="aspect-[20/11] w-full rounded-xl bg-black"
            aria-label={host ? 'Your selected surface' : 'Host stream'}
          />
          {!host && !live && (
            <div className="grid aspect-[20/11] place-content-center rounded-xl bg-muted p-6 text-center text-muted-foreground">
              Waiting for the host to approve your reply
            </div>
          )}
          {showMoves && (
            <>
              <p>Guide the boat to the golden beacon.</p>
              <div className="flex flex-wrap gap-2">
                {(['Left', 'Up', 'Down', 'Right'] as const).map((direction) => (
                  <Button
                    key={direction}
                    className="min-h-11"
                    variant="outline"
                    onClick={() => (host ? move(direction) : pair.current?.send(direction))}
                  >
                    {direction}
                  </Button>
                ))}
              </div>
            </>
          )}
          {showBoard && (
            <span className="sr-only" role="status">
              {description(board)}
            </span>
          )}
          {live && !host && (
            <>
              <h2>Receiver timing</h2>
              <dl className="flex flex-wrap gap-5">
                {(
                  [
                    ['Audio buffer', panel.stats?.audio],
                    ['Video buffer', panel.stats?.video],
                    ['Round trip', panel.stats?.roundTrip],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd className="text-lg font-semibold tabular-nums">{value === undefined ? '—' : value + ' ms'}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-muted-foreground">
                Average receive buffer delay per audio sample and video frame. Network round trip is separate. A dash
                means no measurement yet.
              </p>
            </>
          )}
        </section>
        <section className="grid min-w-0 gap-4">
          <div className="space-y-1">
            <h2>{live ? 'Session' : 'Pair devices'}</h2>
            <p role="status">{panel.message}</p>
          </div>
          {!localPreview() ? (
            <p>Open the local Library preview on each device.</p>
          ) : (
            <>
              {idle && (
                <p className="text-muted-foreground">
                  One guest on the same network. Pair within two minutes. Sessions end after ten minutes. Exchange codes
                  privately, as they include connection details.
                </p>
              )}
              {idle && host && (
                <>
                  <Button className="min-h-11" onClick={() => void start()}>
                    Invite to Beacon run
                  </Button>
                  <p className="text-muted-foreground">
                    Share the board and a timing click. You decide when to allow guest moves and timing probes.
                  </p>
                </>
              )}
              {exchange}
              {live && host && (
                <Button className="min-h-11" onClick={() => pair.current?.control(!panel.control)}>
                  {panel.control ? 'Revoke guest moves' : 'Allow guest moves'}
                </Button>
              )}
              {live && !host && (
                <>
                  <p>Use the player controls to hear the demo. The host can grant or revoke guest moves.</p>
                  {panel.control && (
                    <>
                      <Button
                        variant="outline"
                        className="min-h-11"
                        disabled={panel.timing === 'running'}
                        onClick={() => void pair.current?.measure()}
                      >
                        Measure response
                      </Button>
                      <p className="text-muted-foreground">
                        Sends a pulse to the board. Measures until this browser detects the returned click and white
                        marker.
                      </p>
                      <p role="status">
                        {panel.timing === 'running'
                          ? 'Measuring…'
                          : panel.timing === 'failed'
                            ? 'Wait for playback and try again.'
                            : panel.timing
                              ? [
                                  'Audio ' +
                                    (panel.timing.sound === undefined ? 'unavailable' : panel.timing.sound + ' ms'),
                                  'Video ' +
                                    (panel.timing.picture === undefined ? 'unavailable' : panel.timing.picture + ' ms'),
                                ].join(' · ')
                              : null}
                      </p>
                    </>
                  )}
                </>
              )}
              {stop}
            </>
          )}
        </section>
      </div>
    </main>
  );
}

const meta = {
  title: 'Library/Remote play experiment',
  id: 'library-remote-play',
  component: RemotePlay,
  render: ({ role }) => <RemotePlay key={role} role={role} />,
} satisfies Meta<typeof RemotePlay>;
export default meta;
export const Host: StoryObj<typeof meta> = { args: { role: 'host' } };
export const Guest: StoryObj<typeof meta> = { args: { role: 'guest' } };
export const WindowSharing: StoryObj<typeof meta> = {
  args: { role: 'host' },
  render: () => (
    <div className="mx-auto max-w-4xl p-4">
      <RemotePlaySettings />
    </div>
  ),
};
