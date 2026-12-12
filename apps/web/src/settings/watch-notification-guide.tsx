import type { MouseEventHandler } from 'react';
import { m } from '../paraglide/messages.js';

/** Explains the categories without inventing preference keys, defaults or an enabled toggle. */
export function WatchNotificationGuide({
  onOpenWatches,
}: {
  onOpenWatches?: MouseEventHandler<HTMLAnchorElement> | undefined;
}) {
  return (
    <aside className="space-y-2 text-sm text-muted-foreground" aria-label={m.settings_watch_notifications_heading()}>
      <h3 className="font-medium text-foreground">{m.settings_watch_notifications_heading()}</h3>
      <p>{m.inbox_thread_activity_text()}</p>
      <p>{m.inbox_publication_activity_text()}</p>
      <p>{m.settings_watch_notifications_support()}</p>
      <p>
        <a href="#watches" onClick={onOpenWatches} className="text-foreground underline-offset-4 hover:underline">
          {m.settings_notifications_watches_destination()}
        </a>
      </p>
    </aside>
  );
}
