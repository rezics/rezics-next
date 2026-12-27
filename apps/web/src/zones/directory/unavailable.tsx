import { useLocation } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { RouteState } from '../../shell/route-state';

export function SiteZoneUnavailable() {
  const href = useLocation({ select: (location) => location.publicHref });
  return (
    <RouteState
      kind="unavailable"
      heading={m.zone_unavailable_heading()}
      message={m.zone_unavailable_message()}
      retryHref={href}
    />
  );
}
