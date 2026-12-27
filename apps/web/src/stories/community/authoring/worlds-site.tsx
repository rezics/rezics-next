import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { localizeUrl } from '../../../paraglide/runtime.js';
import { productLink } from '../../../product-entry-navigation';
import { PatternStory } from '../../page';

// Simulate the canonical document and the same router rewrite used by a dedicated Worlds site.
function Website({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [ready, show] = useState(false);
  useLayoutEffect(() => {
    const site = {
      entry: { mode: 'site', product: 'worlds', origin: router.origin },
      website: 'https://main.example.test',
    } as const;
    const canonical = document.createElement('link');
    canonical.rel = 'canonical';
    canonical.href = new URL(router.state.location.pathname, site.website).href;
    document.head.prepend(canonical);
    const rewrite = router.options.rewrite ?? {};
    router.update({ rewrite: { ...rewrite, output: ({ url }) => productLink(localizeUrl(url), site) } });
    show(true);
    return () => {
      canonical.remove();
      router.update({ rewrite });
    };
  }, [router]);
  return ready ? children : null;
}

export function WorldsSite({ children, ...props }: ComponentProps<typeof PatternStory>) {
  return (
    <PatternStory {...props}>
      <Website>{children}</Website>
    </PatternStory>
  );
}
