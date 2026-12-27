import { Button } from '@rezics/ui/shadcn/button';
import { AccountActionDialog } from '../session/account-action-dialog';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ConversationInspection } from './conversation-presentation';

type WatchActionProps = { scope: 'thread' | 'publication'; secondary?: boolean } & (
  | { watching: boolean; begin: () => void }
  | { returnTo: string; target: string; current?: (() => boolean) | undefined }
);

export function WatchAction(props: WatchActionProps) {
  const thread = props.scope === 'thread';
  const stopping = 'watching' in props && props.watching;
  const button = (
    <Button
      type="button"
      size="sm"
      variant={thread || props.secondary ? 'outline' : 'default'}
      className="ui-control-sm shrink text-start leading-snug"
      onClickCapture={(event) => {
        if ('returnTo' in props && props.current?.() === false) event.preventDefault();
      }}
      onClick={'begin' in props ? props.begin : undefined}
    >
      {thread
        ? stopping
          ? m.thread_watch_stop()
          : m.thread_watch_watch()
        : stopping
          ? m.board_watch_stop()
          : m.board_watch_start()}
    </Button>
  );
  return 'returnTo' in props ? (
    <AccountActionDialog
      action={{ label: thread ? m.thread_watch_watch() : m.board_watch_start(), target: props.target }}
      returnTo={props.returnTo}
      trigger={button}
    />
  ) : (
    button
  );
}

export function WatchGuidance({ scope }: { scope: 'thread' | 'publication' }) {
  const settings = `/${getLocale()}/settings`;
  return (
    <ConversationInspection label={m.conversation_watch_help()}>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {scope === 'thread' ? m.thread_watch_guidance() : m.board_watch_guidance()}
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <a className="underline" href={`${settings}#watches`}>
          {m.settings_notifications_watches_destination()}
        </a>
        <a className="underline" href={`${settings}#notifications`}>
          {m.thread_watch_preferences()}
        </a>
      </div>
    </ConversationInspection>
  );
}

export function WatchRequest({ action }: { action: string }) {
  return (
    <dl className="flex min-w-0 flex-wrap gap-x-2 wrap-anywhere">
      <dt className="text-muted-foreground">{m.thread_watch_requested()}</dt>
      <dd className="font-medium">{action}</dd>
    </dl>
  );
}
