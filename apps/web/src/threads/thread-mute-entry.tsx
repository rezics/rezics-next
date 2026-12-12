import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation, readerSessionSource } from '../reader/lifetime/index';

type ThreadMuteProps = {
  threadId: string;
  viewerId: string;
  isCurrent: () => boolean;
};

type Choice =
  | { kind: 'checking' | 'rechecking' | 'updating' | 'unavailable' | 'uncertain' }
  | { kind: 'current'; muted: boolean };

function status(choice: Choice) {
  switch (choice.kind) {
    case 'checking':
    case 'rechecking':
      return m.inbox_conversation_mute_loading();
    case 'updating':
      return m.rwmutevisit_updating();
    case 'unavailable':
      return m.inbox_conversation_mute_unavailable();
    case 'uncertain':
      return m.thread_mute_uncertain();
    case 'current':
      return choice.muted ? m.rwmutevisit_muted() : m.rwmutevisit_unmuted();
  }
}

export function ThreadMuteEntry({ threadId, viewerId, isCurrent }: ThreadMuteProps) {
  const client = useQueryClient();
  const readers = browserObservation(client);
  const reader = useSyncExternalStore(readers.subscribe, readers.getSnapshot, readers.getServerSnapshot);
  const sessions = readerSessionSource(client);
  const session = sessions.read();
  if (
    reader.state !== 'signed-in' ||
    reader.observation.subject !== viewerId ||
    session?.state !== 'signed-in' ||
    session.subject !== viewerId ||
    !session.csrfToken ||
    !isCurrent()
  )
    return null;

  const csrfToken = session.csrfToken;
  return (
    <MuteControl
      key={JSON.stringify([threadId, viewerId, reader.observation.id])}
      threadId={threadId}
      viewerId={viewerId}
      csrfToken={csrfToken}
      readers={readers}
      isCurrent={() => readers.getSnapshot() === reader && sessions.read()?.csrfToken === csrfToken && isCurrent()}
    />
  );
}

const actionClass = 'h-auto min-h-10 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11';

function MuteControl({
  threadId,
  viewerId,
  csrfToken,
  readers,
  isCurrent,
}: ThreadMuteProps & { csrfToken: string; readers: ReturnType<typeof browserObservation> }) {
  const panelId = useId();
  const statusId = useId();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Choice>({ kind: 'checking' });
  const active = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const confirmed = useRef<Choice | null>(null);
  const checkButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    mounted.current = true;
    // The same signed-in reader can change this discussion in Settings while this document is away.
    const retire = () => {
      confirmed.current = null;
      active.current?.abort();
      active.current = null;
      setOpen(false);
      setChoice((previous) =>
        previous.kind === 'updating' || previous.kind === 'uncertain' || previous.kind === 'rechecking'
          ? { kind: 'uncertain' }
          : { kind: 'checking' },
      );
    };
    const hide = () => {
      if (document.visibilityState === 'hidden') retire();
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) retire();
    };
    const stop = readers.subscribeRetirement(retire);
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', retire);
    window.addEventListener('pageshow', restore);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', retire);
      window.removeEventListener('pageshow', restore);
      mounted.current = false;
      active.current?.abort();
      active.current = null;
    };
  }, [readers]);

  // Only a deliberate action on a confirmed observation supplies a write operand.
  async function request(muted?: boolean) {
    if (!mounted.current || active.current || document.visibilityState === 'hidden' || !isCurrent()) return;
    if (muted !== undefined && (choice.kind !== 'current' || confirmed.current !== choice)) return;
    confirmed.current = null;
    const controller = new AbortController();
    active.current = controller;
    const admitted = () => active.current === controller && !controller.signal.aborted && isCurrent();
    const uncertain = muted !== undefined || choice.kind === 'uncertain';
    let next: Choice = { kind: uncertain ? 'uncertain' : 'unavailable' };
    setChoice({ kind: muted !== undefined ? 'updating' : uncertain ? 'rechecking' : 'checking' });
    try {
      const { requestConversationMute } = await import('../inbox/conversation-mute-transport');
      if (!admitted()) return;
      const result = await requestConversationMute({
        data: { viewerId, threadId, ...(muted === undefined ? {} : { muted }) },
        headers: { 'X-CSRF-Token': csrfToken },
        signal: controller.signal,
      });
      if (result.kind === 'current' && typeof result.muted === 'boolean' && (muted === undefined || result.muted === muted))
        next = result;
    } catch {
      // A lost response never authorizes a retry or an inverse change.
    } finally {
      if (admitted()) {
        if (next.kind === 'current') confirmed.current = next;
        setChoice(next);
      }
      if (active.current === controller) active.current = null;
    }
  }

  const busy = choice.kind === 'checking' || choice.kind === 'rechecking' || choice.kind === 'updating';
  return (
    <div className="min-w-0 max-w-full space-y-2 text-sm wrap-anywhere">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={actionClass}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          if (!mounted.current || document.visibilityState === 'hidden' || !isCurrent()) return;
          setOpen(!open);
          if (!open && choice.kind !== 'uncertain') void request();
        }}
      >
        {m.inbox_conversation_mute_options()}
      </Button>
      {open ? (
        <div id={panelId} className="max-w-prose space-y-2">
          <p className="text-muted-foreground">{m.thread_mute_help()}</p>
          <p role="status" id={statusId} aria-atomic="true" className="font-medium">
            {status(choice)}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {choice.kind === 'current' ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={actionClass}
                aria-describedby={statusId}
                onClick={(event) => {
                  if (event.currentTarget === document.activeElement) checkButton.current?.focus();
                  void request(!choice.muted);
                }}
              >
                {choice.muted ? m.inbox_conversation_unmute() : m.inbox_conversation_mute()}
              </Button>
            ) : null}
            <Button
              type="button"
              ref={checkButton}
              variant={choice.kind === 'current' ? 'ghost' : 'outline'}
              size="sm"
              className={actionClass}
              aria-describedby={statusId}
              aria-disabled={busy}
              onClick={() => {
                if (!busy) void request();
              }}
            >
              {m.thread_mute_check()}
            </Button>
            <a href={`/${getLocale()}/settings#watches`} className="underline underline-offset-4">
              {m.settings_muted_discussions_heading()}
            </a>
          </div>
        </div>
      ) : null}
    </div>
  );
}
