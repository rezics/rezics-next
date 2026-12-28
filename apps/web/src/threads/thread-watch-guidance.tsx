import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ConversationInspection } from './conversation-presentation';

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
