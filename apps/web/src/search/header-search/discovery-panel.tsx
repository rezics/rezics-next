import { createIsomorphicFn } from '@tanstack/react-start';
import { useEffect, useState, type ComponentProps } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { RecentPanel } from '../recent-panel';

type DiscoveryModule = Pick<typeof import('../recent-panel'), 'RecentPanel'>;
let loadedDiscovery: DiscoveryModule | undefined;

/** The input owns focus throughout. Show discovery as soon as its first-interaction download finishes. */
function BrowserDiscoveryPanel(props: ComponentProps<typeof RecentPanel>) {
  const [result, setResult] = useState<DiscoveryModule | { error: unknown } | undefined>(() => loadedDiscovery);
  useEffect(() => {
    if (result) return;
    let current = true;
    void import('../recent-panel').then(
      (module) => {
        loadedDiscovery = module;
        if (current) setResult(module);
      },
      (error: unknown) => {
        if (current) setResult({ error });
      },
    );
    return () => {
      current = false;
    };
  }, [result]);
  if (result && 'error' in result) throw result.error;
  if (result) return <result.RecentPanel {...props} />;
  return (
    <p role="status" className="px-4 py-5 text-sm text-muted-foreground">
      {m.header_search_loading({}, { locale: (props.language ?? 'en') as Locale })}
    </p>
  );
}

export const HeaderDiscoveryPanel = createIsomorphicFn()
  .server(() => RecentPanel)
  .client(() => BrowserDiscoveryPanel)();
