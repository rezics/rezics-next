import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useEffect, useRef, useState } from 'react';
import { WindowPair, localPreview, codeLimit, type Panel, type Role } from './pair';
import { useConnection } from '../library-mode';

function Code({ text, label }: { text: string; label: string }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [status, report] = useState('');
  return (
    <div className="grid gap-2">
      <label>
        {label}
        <Textarea
          ref={field}
          readOnly
          value={text}
          className="mt-1 max-h-24 font-mono text-xs"
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              report('Copied');
            } catch {
              field.current?.focus();
              field.current?.select();
              report('Copy the selected text manually.');
            }
          }}
        >
          Copy {label.toLowerCase()}
        </Button>
        <span role="status">{status}</span>
      </div>
    </div>
  );
}

export function usePair<T extends WindowPair>(
  role: Role,
  create: (video: HTMLVideoElement, update: (next: Panel) => void) => T,
  invitation = 'Choose a window to preview before sharing.',
) {
  const host = role === 'host';
  const video = useRef<HTMLVideoElement>(null);
  const pair = useRef<T | null>(null);
  const [panel, setPanel] = useState<Panel>({
    state: 'idle',
    message: host ? invitation : 'Ask the host for an invitation.',
  });
  const [input, edit] = useState('');
  const idle = panel.state === 'idle';
  const live = panel.state === 'live';
  useEffect(
    () => () => {
      pair.current?.close();
      pair.current = null;
    },
    [],
  );

  async function start() {
    if (pair.current || !available()) return;
    setPanel({ state: 'preparing', message: 'Preparing a direct connection…' });
    let current: T | null = null;
    try {
      current = create(video.current!, (next) => {
        if (current !== pair.current) return;
        if (next.state === 'idle') {
          pair.current = null;
          edit('');
        }
        setPanel(next);
      });
      pair.current = current;
      edit('');
      if (host) await current.host();
      else await current.join(input);
    } catch {
      if (current !== pair.current) return;
      current?.close();
      pair.current = null;
      setPanel({
        state: 'idle',
        message: host
          ? 'Could not start sharing. Check capture permissions and the local network, then try again.'
          : 'Cannot join. Ask the host for a fresh invitation and use the same network.',
      });
    }
  }

  const reply = host && panel.state === 'pairing';
  const exchange = (
    <>
      {panel.code && <Code text={panel.code} label={host ? 'Invitation' : 'Reply'} />}
      {((idle && !host) || reply) && (
        <>
          <label>
            {host ? 'Guest reply' : 'Host invitation'}
            <Textarea
              className="mt-2 max-h-28 font-mono text-xs"
              maxLength={codeLimit}
              value={input}
              onChange={(event) => edit(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <Button
            disabled={!input.trim()}
            className="min-h-11"
            onClick={() => {
              if (!host) return void start();
              const current = pair.current;
              edit('');
              void current
                ?.accept(input)
                .catch(() => current.close('This reply does not match. Invite the guest again.'));
            }}
          >
            {host ? 'Approve guest and start' : 'Create reply'}
          </Button>
        </>
      )}
    </>
  );
  const stop = !idle && (
    <Button
      variant="outline"
      className="min-h-11"
      onClick={() => {
        edit('');
        pair.current?.close(
          host
            ? 'Sharing stopped. Your game is still here.'
            : 'You left the session. Request a fresh invitation to return.',
        );
      }}
    >
      {live ? (host ? 'Stop sharing' : 'Leave session') : 'Cancel pairing'}
    </Button>
  );
  return { host, idle, live, video, panel, pair, exchange, start, stop };
}

function available() {
  return (location.href === 'rezics-library://app/' || localPreview()) && typeof RTCPeerConnection === 'function';
}

function ShareWindow({ role, back }: { role: Role; back: () => void }) {
  const { host, idle, live, video, panel, exchange, start, stop } = usePair(
    role,
    (element, update) => new WindowPair(role, element, update),
  );
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status">{panel.message}</p>
        {stop}
      </div>
      <video
        ref={video}
        hidden={host ? idle : !live}
        aria-label={host ? 'Window preview' : 'Shared game window'}
        className="max-h-[52vh] w-full rounded-lg bg-black"
        muted
        autoPlay
        playsInline
        controls={!host}
      />
      {!host && live && (
        <p className="text-muted-foreground">
          Video buffer · {panel.stats?.video === undefined ? '—' : panel.stats.video + ' ms'} · Network round trip ·{' '}
          {panel.stats?.roundTrip === undefined ? '—' : panel.stats.roundTrip + ' ms'}
        </p>
      )}
      {host && panel.code && (
        <p>
          Check the preview and the guest’s identity before approval. Everything visible in that window will be shared.
        </p>
      )}
      {exchange}
      {idle && (
        <div className="flex flex-wrap gap-2">
          {host && <Button onClick={() => void start()}>Choose game window</Button>}
          <Button variant="outline" onClick={back}>
            Back
          </Button>
        </div>
      )}
    </div>
  );
}

export function RemotePlaySettings() {
  const [role, choose] = useState<Role>();
  const connected = useConnection();
  return (
    <section className="grid min-w-0 max-w-3xl gap-3 border-y py-4 text-sm" aria-label="Remote play">
      <h2>Remote play · Watch a game</h2>
      <p>
        Share one silent game window with a guest on your local network. Only the host can play. Hiding Library or
        leaving Settings ends sharing.
      </p>
      {!connected || !available() ? (
        <p role="status">Connect to the local network and open the desktop Library to pair.</p>
      ) : !role ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => choose('host')}>
            Host a game
          </Button>
          <Button variant="outline" onClick={() => choose('guest')}>
            Watch a game
          </Button>
        </div>
      ) : (
        <>
          <p className="text-muted-foreground">
            Exchange the invitation and reply privately. They include connection details. Pair within two minutes for a
            ten-minute session.
          </p>
          <ShareWindow key={role} role={role} back={() => choose(undefined)} />
        </>
      )}
    </section>
  );
}
