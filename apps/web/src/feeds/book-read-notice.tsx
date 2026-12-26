import { Button } from '@rezics/ui/shadcn/button';
import { useId } from 'react';
import { useRetryWait } from '../kernel/use-retry-wait';
import { m } from '../paraglide/messages.js';
import type { BookReadFailure } from './topics';

type Surface = 'discovery' | 'topic' | 'zone-list';

function message(state: BookReadFailure['state'], surface: Surface) {
  switch (state) {
    case 'preparing':
      return surface === 'zone-list' ? m.zone_preparing_heading() : m.feeds_topic_preparing();
    case 'denied':
      return surface === 'discovery' ? m.discovery_denied() : m.public_account_denied();
    case 'unsupported':
      return m.discovery_unsupported();
    case 'limited':
      return m.books_discovery_limited();
    case 'restart':
      return surface === 'discovery' ? m.discovery_restart() : m.feeds_changed();
    case 'unavailable':
      if (surface === 'discovery') return m.search_reader_results_unavailable();
      return surface === 'zone-list' ? m.feeds_zone_unavailable() : m.feeds_topic_unavailable();
  }
}

/** A deadline enables manual recovery. No polling or background requests. */
export function BookReadNotice({
  failure,
  surface,
  label,
  busy,
  retry,
}: {
  failure: BookReadFailure;
  surface: Surface;
  label?: string | undefined;
  busy: boolean;
  retry: (keyboard: boolean) => void;
}) {
  const id = useId();
  const { state, retryAt } = failure;
  const waiting = useRetryWait(retryAt);
  const restart = surface === 'discovery' ? m.discovery_restart_action : m.home_feed_restart;
  return (
    <div role="status" className="flex min-w-0 items-center gap-3 text-sm text-muted-foreground">
      <div id={id} className="min-w-0 wrap-anywhere">
        {label && <bdi className="block font-medium text-foreground">{label}</bdi>}
        {busy ? m.candidate_loading() : message(state, surface)}
        {waiting && !busy && <> {m.search_recovery_wait()}</>}
      </div>
      {!busy && state !== 'denied' && state !== 'unsupported' && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ui-touch-target"
          aria-describedby={id}
          disabled={waiting}
          onClick={(event) => {
            if (retryAt && retryAt > Date.now()) return;
            retry(!event.detail);
          }}
        >
          {state === 'restart' ? restart() : m.search_facet_retry()}
        </Button>
      )}
    </div>
  );
}
