import { catalogueLinks } from '../../../scripts/storybook/overview-links';
import { LocaleProvider } from '@rezics/ui/locale';
import type { Preview } from '@storybook/react-vite';
import { configure, sb } from 'storybook/test';
import { visitorToolbar, viewport } from '../../../scripts/storybook/toolbar';
import { initializeDocumentLocale } from '../src/locale-observation';
import { isLocale } from '../src/paraglide/runtime.js';
import './preview.css';

sb.mock(import('../src/turnstile.ts'), { spy: true });
configure({ asyncUtilTimeout: 15_000 });

const preview: Preview = {
  beforeAll: catalogueLinks,
  ...visitorToolbar,
  parameters: {
    layout: 'fullscreen',
    backgrounds: { disable: true },
    a11y: { test: 'error' },
    docs: { codePanel: false, source: { type: 'code' } },
    viewport,
  },
  decorators: [
    (Story, { globals }) => {
      const locale = isLocale(globals.locale) ? globals.locale : 'en';
      initializeDocumentLocale(locale);
      const dark = globals.theme === 'dark';
      document.documentElement.classList.toggle('dark', dark);
      document.documentElement.classList.toggle('light', !dark);
      return (
        <LocaleProvider locale={locale}>
          <Story />
        </LocaleProvider>
      );
    },
  ],
};
export default preview;
