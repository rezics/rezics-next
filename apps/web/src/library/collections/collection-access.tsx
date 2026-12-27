import { PendingPage } from '../../shell/pending';
import { RouteState } from '../../shell/route-state';
import { m } from '../../paraglide/messages.js';

/** Public concealment stays usable while the browser checks the reader's private access. */
export function CollectionAccessState({ state }: { state: 'loading' | 'not-found' | 'unavailable' }) {
  if (state === 'loading') return <PendingPage />;
  if (state === 'not-found') return <RouteState kind="missing" />;
  return <RouteState heading={m.error_heading()} message={m.error_message()} />;
}
