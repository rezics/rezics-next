import { catalogueLinks } from '../../../scripts/storybook/overview-links';
import { toolbar, viewport } from '../../../scripts/storybook/toolbar';
import { PERSONAL_QUESTION_OPERATION_MARKERS } from '@rezics/operations/protocol';
import { LocaleProvider } from '@rezics/ui/locale';
import type { Preview } from '@storybook/react-vite';
import { useEffect, type ReactNode } from 'react';
import { configure } from 'storybook/test';
import { isLocale, overwriteGetLocale, overwriteSetLocale, setLocale, type Locale } from '../src/paraglide/runtime.js';
import './preview.css';
import { setFakeAdmitted } from '../src/kernel/fake-admissions';
import { connectedStoryProviders } from '../src/stories/support/connected-story';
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
  beforeAll: catalogueLinks,
  ...toolbar,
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
      setFakeAdmitted(
        context.parameters.admitted ?? [
          'selling',
          'purchases',
          'agent_verification',
          'personal_library',
          ...PERSONAL_QUESTION_OPERATION_MARKERS,
          'library_entry.restore',
          'reading_progress',
          'library_continue.list',
          'library_record.followed',
          'collections',
        ],
      );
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
