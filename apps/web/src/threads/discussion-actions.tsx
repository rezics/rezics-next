import { Popover as Primitive } from '@base-ui/react/popover';
import { Button } from '@rezics/ui/shadcn/button';
import { Popover, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { EllipsisIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { DiscussionQuestionEntry } from './discussion-question-entry';
import { StartDiscussion } from './discussion-start';
import { DiscussionWatchEntry } from './discussion-watch-entry';

type Props = {
  placeId: string;
  placeTitle: string;
  returnTo: string;
  current?: () => boolean;
  ready: boolean;
  children?: ReactNode;
};

export function DiscussionActions({ ready, children, ...place }: Props) {
  const label = m.board_directory_discussion() + ' · ' + m.thread_content_more_actions();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <StartDiscussion {...place} />
      {ready ? <DiscussionWatchEntry {...place} /> : null}
      {ready ? (
        <Popover key={place.returnTo}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="ui-touch-target"
                aria-label={label}
                title={label}
              />
            }
          >
            <EllipsisIcon aria-hidden="true" />
          </PopoverTrigger>
          <Primitive.Portal keepMounted>
            <Primitive.Positioner align="end" sideOffset={4} className="isolate z-50">
              <Primitive.Popup
                aria-label={label}
                onKeyDown={(event) => {
                  // Responsive dialog content bubbles through this component from another portal.
                  // Leave Escape to the active dialog and keep its return control visible.
                  if (event.key === 'Escape' && !event.currentTarget.contains(event.target as Node))
                    event.preventBaseUIHandler();
                }}
                className="ui-menu-list grid max-h-[var(--available-height)] w-max max-w-[calc(100vw-2rem)] gap-1 overflow-y-auto rounded-2xl bg-popover p-1 text-popover-foreground shadow-xl ring-1 ring-foreground/10 [&>button]:h-auto [&>button]:justify-start [&>button]:whitespace-normal [&>button]:border-transparent [&>button]:bg-transparent [&>button]:text-start [&>button]:shadow-none [&>button:hover]:bg-accent"
              >
                <DiscussionQuestionEntry {...place} />
                {children}
              </Primitive.Popup>
            </Primitive.Positioner>
          </Primitive.Portal>
        </Popover>
      ) : (
        children
      )}
    </div>
  );
}
