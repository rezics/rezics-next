import { MessageCircle } from 'lucide-react';
import { EmptyState } from '@rezics/ui/empty-state';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';

export function MessagingStatus({ state, retry }: { state: 'pending' | 'denied' | 'unavailable'; retry?: () => void }) {
  if (state === 'pending') {
    return (
      <p role="status" className="py-5 text-sm text-muted-foreground">
        {m.messaging_page_loading()}
      </p>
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
        <Button type="button" variant="outline" onClick={retry}>
          {m.messaging_page_retry()}
        </Button>
      ) : null}
    </div>
  );
}
