import { MessageCircle } from 'lucide-react';
import { EmptyState } from '@rezics/ui/empty-state';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';

export function MessagingStatus({ state, retry }: { state: 'pending' | 'denied' | 'unavailable'; retry?: () => void }) {
  if (state === 'pending') {
    return (
      <div role="status" className="space-y-5 py-4">
        <span className="sr-only">{m.messaging_page_loading()}</span>
        {[0, 1, 2].map((index) => (
          <div key={index} aria-hidden className="flex items-center gap-3">
            <Skeleton className="size-9 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className={index === 1 ? 'h-3 w-2/3' : 'h-3 w-4/5'} />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div role={state === 'unavailable' ? 'alert' : 'status'}>
      <EmptyState
        title={state === 'denied' ? m.messaging_page_denied() : m.messaging_page_unavailable()}
        icon={<MessageCircle />}
        density="compact"
      />
      {retry ? (
        <Button className="ui-control" type="button" variant="outline" onClick={retry}>
          {m.messaging_page_retry()}
        </Button>
      ) : null}
    </div>
  );
}
