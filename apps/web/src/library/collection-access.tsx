import { PendingPage } from '../shell/pending';
import { ErrorPage } from '../shell/shell';
import { RouteState } from '../shell/route-state';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';

export function CollectionNotFound() {
  return (
    <RouteState
      kind="missing"
      recovery={
        <a href={`/${getLocale()}/collections`} className="ui-control inline-flex items-center text-primary underline">
          {m.collection_discovery_heading()}
        </a>
      }
    />
  );
}

/** Public concealment stays usable while the browser checks the reader's private access. */
export function CollectionAccessState({ state }: { state: 'loading' | 'not-found' | 'unavailable' }) {
  if (state === 'loading') return <PendingPage />;
  return state === 'not-found' ? <CollectionNotFound /> : <ErrorPage />;
}
