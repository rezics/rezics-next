import { Button } from '@rezics/ui/shadcn/button';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useCallback, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { useInboxShell } from './adapters/shell';
import { inboxPostOrigin, subscribeInboxReturn } from './inbox-return';

/** A thread URL can be shared. Only the originating tab and history entry own this control. */
export function useInboxPostReturn() {
  const router = useRouter();
  const location = useLocation();
  const client = useQueryClient();
  const shell = useInboxShell();
  const subscribe = useCallback(
    (notify: () => void) => {
      const stop = subscribeInboxReturn(router, notify);
      const stopSession = shell.subscribeSessionQuery(client, notify);
      return () => {
        stop();
        stopSession();
      };
    },
    [router, client, shell],
  );
  const origin = useSyncExternalStore(
    subscribe,
    () => inboxPostOrigin(router, location),
    () => null,
  );
  if (!origin) return null;
  return (
    <Button
      type="button"
      variant="link"
      className="ui-control h-auto max-w-full px-0 whitespace-normal wrap-anywhere"
      onClick={() => {
        if (inboxPostOrigin(router, router.state.location) === origin) router.history.back();
      }}
    >
      <ArrowLeft aria-hidden="true" className="shrink-0 rtl:rotate-180" />
      {origin === 'detail' ? m.inbox_notice_back_to_detail() : m.inbox_notice_back()}
    </Button>
  );
}
