import { Popover as Primitive } from '@base-ui/react/popover';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { Popover, PopoverDescription, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { BellIcon } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { RealmDiscussionWatch } from '../community/realm-community/publication-controls';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation, readerSessionSource, useReaderVisit } from '../reader/lifetime/index';
import { publicationReturnForPlace } from './publication-return';

type DiscussionWatchProps = { placeId: string; placeTitle: string; returnTo: string };

/** The listing admits its place. Only the watch response admits an action. */
export function DiscussionWatchEntry({ placeId, placeTitle, returnTo }: DiscussionWatchProps) {
  const client = useQueryClient();
  const readers = browserObservation(client);
  const reader = useSyncExternalStore(readers.subscribe, readers.getSnapshot, readers.getServerSnapshot);
  const entry = useLocation({ select: (location) => location.state.__TSR_key });
  const locale = getLocale();
  const key = JSON.stringify([placeId, returnTo, entry, reader.state === 'signed-in' ? reader.observation.id : null]);
  const visit = useReaderVisit(key, locale, getLocale);
  const session = readerSessionSource(client).read();
  if (!visit.isCurrent() || !publicationReturnForPlace(returnTo, placeId, locale) || !session) return null;
  if (
    reader.state === 'signed-in'
      ? session.state !== 'signed-in' || session.subject !== reader.observation.subject || !session.csrfToken
      : reader.state !== 'signed-out' || session.state !== 'signed-out'
  )
    return null;

  return (
    <WatchPopover
      key={key}
      title={m.realm_follow_discussion_notifications()}
      description={placeId === PAGE_GLOBAL_CONTEXT ? m.thread_place_watch_global() : m.thread_place_watch_realm()}
      current={() => readers.getSnapshot() === reader && visit.isCurrent()}
    >
      <RealmDiscussionWatch
        placeId={placeId}
        placeTitle={placeTitle}
        returnTo={returnTo}
        session={session}
        authority={{ key, isCurrent: () => readers.getSnapshot() === reader && visit.isCurrent() }}
      />
    </WatchPopover>
  );
}

/** Read on first inspection. Keep one uncertain command through dismissal for this visit only. */
export function WatchPopover({
  title,
  description,
  current,
  children,
}: {
  title: string;
  description?: string;
  current: () => boolean;
  children: ReactNode;
}) {
  const [visited, setVisited] = useState(false);
  return (
    <Popover
      onOpenChange={(open, event) => {
        if (!open) return;
        if (!current()) return event.cancel();
        setVisited(true);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="ui-touch-target"
            size="icon"
            aria-label={title}
            title={title}
          />
        }
      >
        <BellIcon aria-hidden="true" />
      </PopoverTrigger>
      {visited && (
        <Primitive.Portal keepMounted>
          <Primitive.Positioner align="end" sideOffset={4} className="isolate z-50">
            <Primitive.Popup className="flex max-h-[var(--available-height)] w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 overflow-y-auto rounded-2xl bg-popover p-4 text-sm text-popover-foreground shadow-2xl ring-1 ring-foreground/5 outline-hidden wrap-anywhere">
              <PopoverTitle>{title}</PopoverTitle>
              {description ? <PopoverDescription>{description}</PopoverDescription> : null}
              {children}
            </Primitive.Popup>
          </Primitive.Positioner>
        </Primitive.Portal>
      )}
    </Popover>
  );
}
