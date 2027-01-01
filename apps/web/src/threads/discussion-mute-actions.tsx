import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useId, useMemo, useRef, type MouseEventHandler } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export type MuteChoice =
  | { kind: 'checking' | 'rechecking' | 'updating' | 'unavailable' | 'uncertain' }
  | { kind: 'waiting'; retryAt?: number }
  | { kind: 'current'; muted: boolean };

function status(choice: MuteChoice) {
  switch (choice.kind) {
    case 'checking':
    case 'waiting':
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

export function mutedDiscussionsHref() {
  return `/${getLocale()}/settings#muted-discussions`;
}

export function DiscussionMuteActions({
  choice,
  visible = true,
  request,
  onSettingsClick,
}: {
  choice: MuteChoice;
  visible?: boolean;
  request: (muted?: boolean) => void;
  onSettingsClick?: MouseEventHandler<HTMLAnchorElement> | undefined;
}) {
  const statusId = useId();
  const checkButton = useRef<HTMLButtonElement>(null);
  // An interrupted write can offer exactly one read. A failed check leaves a deliberate retry.
  const delay = useMemo(
    () => (choice.kind === 'waiting' && visible ? Math.max(0, (choice.retryAt ?? 0) - Date.now()) : null),
    [choice, visible],
  );
  useVisibleRead(choice, delay, () => request());
  const busy =
    choice.kind === 'waiting' ||
    choice.kind === 'checking' ||
    choice.kind === 'rechecking' ||
    choice.kind === 'updating';
  return (
    <>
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
            className="ui-control-sm"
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
          className="ui-control-sm"
          aria-describedby={statusId}
          aria-disabled={busy}
          onClick={() => {
            if (!busy) void request();
          }}
        >
          {m.thread_mute_check()}
        </Button>
        <a
          data-inbox-muted-discussions=""
          href={mutedDiscussionsHref()}
          onClick={onSettingsClick}
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          {m.settings_muted_discussions_heading()}
        </a>
      </div>
    </>
  );
}
