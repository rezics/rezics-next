import { createContext, useContext, useLayoutEffect, type ComponentType, type ReactNode } from 'react';
import { ApplicationShell, Route } from '../src/routes/__root';

/** A fixture can supply page content at selected paths inside the application router and shell. */
export const StoryPagePresentation = createContext<ComponentType<{ children: ReactNode }> | null>(null);

function StorybookDocument({ children }: { children: ReactNode }) {
  const Presentation = useContext(StoryPagePresentation);
  useLayoutEffect(() => {
    // Prepared loading examples use a pattern shell, outside the application router.
    document.documentElement.dataset.storyRoute = '';
    const moveSkipLink = () => {
      const skipLink = document.querySelector('[data-slot="skip-nav-link"]');
      const header = document.querySelector('header');
      if (skipLink && header && !header.contains(skipLink)) header.appendChild(skipLink);
    };
    moveSkipLink();
    const observer = new MutationObserver(moveSkipLink);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      delete document.documentElement.dataset.storyRoute;
    };
  }, []);

  return <ApplicationShell>{Presentation ? <Presentation>{children}</Presentation> : children}</ApplicationShell>;
}

// Storybook owns the iframe document; keep the real route and shell providers.
Object.assign(Route.options, { shellComponent: StorybookDocument });
