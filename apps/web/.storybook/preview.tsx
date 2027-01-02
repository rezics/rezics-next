import { catalogueLinks } from '../../../scripts/storybook/overview-links';
import { visitorToolbar, viewport } from '../../../scripts/storybook/toolbar';
import { defaultStoryAdmissions } from './admissions';
import { LocaleProvider } from '@rezics/ui/locale';
import type { Preview } from '@storybook/react-vite';
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { configure } from 'storybook/test';
import { isLocale, overwriteGetLocale, overwriteSetLocale, setLocale, type Locale } from '../src/paraglide/runtime.js';
import './preview.css';
import { setFakeAdmitted } from '../src/kernel/fake-admissions';
import { connectedStoryProviders } from '../src/stories/support/connected-story';
import { storyVisitor, StoryVisitorContext, type StoryVisitor } from '../src/stories/support/visitor';
import { setStoryRequestContext } from './react-start';
import { keepStoryVisit } from '../src/stories/support/preview-navigation';
import { pageRenderBinding } from '../src/features/catalogue/page-render-binding';
import { installSemanticRenderPort } from '../src/features/pages/subject-page-application';
import { setStoryReportPreview } from './cloudflare-workers';

configure({ asyncUtilTimeout: 15_000 });
installSemanticRenderPort(pageRenderBinding);

// Previews can share an origin while exercising different languages. Keep each renderer independent.
let previewLocale: Locale = 'en';
overwriteGetLocale(() => previewLocale);
overwriteSetLocale((next) => {
  previewLocale = next;
  document.documentElement.lang = next;
});

function setPreviewLocale(locale: unknown) {
  const selected = isLocale(locale) ? locale : 'en';
  setLocale(selected, { reload: false });
  return selected;
}

function PreviewVisit({ visitor, children }: { visitor: StoryVisitor; children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    // Set a fresh baseline before any connected component reads. Routed fixtures supply their own entry.
    setStoryRequestContext({ visitor, url: '/' });
    setReady(true);
  }, [visitor]);
  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.hydrated = '';
    return () => {
      delete document.documentElement.dataset.hydrated;
    };
  }, [ready]);

  return ready ? <StoryVisitorContext.Provider value={visitor}>{children}</StoryVisitorContext.Provider> : null;
}

const preview: Preview = {
  beforeAll() {
    const releaseLinks = catalogueLinks();
    const releaseVisit = keepStoryVisit();
    return () => {
      releaseVisit?.();
      releaseLinks();
    };
  },
  ...visitorToolbar,
  // Story loaders can build localized return URLs before any decorator renders.
  loaders: [
    ({ globals }) => {
      setPreviewLocale(globals.locale);
      return {};
    },
  ],
  parameters: {
    a11y: { test: 'error' },
    backgrounds: { disable: true },
    docs: {
      codePanel: false,
      source: { type: 'code' },
    },
    viewport,
  },
  decorators: [
    ...connectedStoryProviders.decorators,
    (Story, context) => {
      setStoryReportPreview(context.parameters.reportPreview === true);
      setFakeAdmitted(context.parameters.admitted ?? defaultStoryAdmissions);
      const theme = context.globals.theme === 'dark' ? 'dark' : 'light';
      const locale = setPreviewLocale(context.globals.locale);
      const visitor = storyVisitor(context.globals);
      document.documentElement.classList.remove('light', 'dark');
      document.documentElement.classList.add(theme);
      document.cookie = `rezics_theme=${theme}; Path=/; SameSite=Lax`;
      return (
        <PreviewVisit key={context.id + visitor} visitor={visitor}>
          <LocaleProvider locale={locale}>
            <Story />
          </LocaleProvider>
        </PreviewVisit>
      );
    },
  ],
};
export default preview;
