import { Button } from '@rezics/ui/shadcn/button';
import { AccountActionDialog } from '../session/account-action-dialog';
import { m } from '../paraglide/messages.js';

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
