import { mediaToolbar } from '../../../scripts/storybook/media';
import { catalogueLinks } from '../../../scripts/storybook/overview-links';
import { toolbar, viewport } from '../../../scripts/storybook/toolbar';
import { defaultStoryAdmissions } from './admissions';
import { LocaleProvider } from '@rezics/ui/locale';
import type { Preview } from '@storybook/react-vite';
import { useEffect, type ReactNode } from 'react';
import { configure } from 'storybook/test';
import { isLocale, overwriteGetLocale, overwriteSetLocale, setLocale, type Locale } from '../src/paraglide/runtime.js';
import './preview.css';
import { setFakeAdmitted } from '../src/kernel/fake-admissions';
import { connectedStoryProviders } from '../src/stories/support/connected-story';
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

function HydrationMarker({ storyId, children }: { storyId: string; children: ReactNode }) {
  useEffect(() => {
    document.documentElement.dataset.hydrated = '';
    return () => {
      delete document.documentElement.dataset.hydrated;
    };
  }, [storyId]);

  return children;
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
  globalTypes: { ...toolbar.globalTypes, media: mediaToolbar },
  initialGlobals: { ...toolbar.initialGlobals, media: 'pinned' },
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
      document.documentElement.classList.remove('light', 'dark');
      document.documentElement.classList.add(theme);
      document.cookie = `rezics_theme=${theme}; Path=/; SameSite=Lax`;
      return (
        <HydrationMarker key={context.id} storyId={context.id}>
          <LocaleProvider locale={locale}>
            <Story />
          </LocaleProvider>
        </HydrationMarker>
      );
    },
  ],
};
export default preview;
