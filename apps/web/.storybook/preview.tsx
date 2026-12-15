import { LocaleProvider } from '@rezics/ui/locale';
import type { Preview } from '@storybook/react-vite';
import { useEffect, type ReactNode } from 'react';
import { configure, sb } from 'storybook/test';
import { isLocale, overwriteGetLocale, overwriteSetLocale, setLocale, type Locale } from '../src/paraglide/runtime.js';
import './preview.css';
import { setFakeAdmitted } from '../src/kernel/fake-admissions';
import { connectedStoryProviders } from '../src/stories/support/connected-story';
import { pageRenderBinding } from '../src/features/catalogue/page-render-binding';
import { installSemanticRenderPort } from '../src/features/pages/subject-page-application';
import { setStoryReportPreview } from './cloudflare-workers';

// Signup replaces its widget configuration only while its synthetic fixture is active.
sb.mock(import('../../auth/src/turnstile.ts'), { spy: true });

configure({ asyncUtilTimeout: 15_000 });
installSemanticRenderPort(pageRenderBinding);

const locales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'] as const;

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
  globalTypes: {
    theme: { description: 'Color theme', toolbar: { title: 'Theme', icon: 'contrast', items: ['light', 'dark'] } },
    locale: { description: 'Locale', toolbar: { title: 'Locale', items: [...locales] } },
  },
  initialGlobals: { theme: 'light', locale: 'en' },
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
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' }, type: 'desktop' },
        desktop1440: { name: 'Desktop 1440', styles: { width: '1440px', height: '900px' }, type: 'desktop' },
      },
    },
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
          'library_entry.restore',
          'reading_progress',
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
