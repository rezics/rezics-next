import { catalogueLinks } from '../../../scripts/storybook/overview-links';
import type { Preview } from '@storybook/react-vite';
import { useLayoutEffect, type ReactNode } from 'react';
import { LocaleProvider } from '@rezics/ui/locale';
import '../src/renderer/styles.css';
import '../src/renderer/library/library.css';
import '../src/renderer/appearance.css';
import './preview.css';

function Canvas({ theme, locale, children }: { theme: string; locale: string; children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = root.lang;
    root.lang = locale;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme === 'light');
    return () => {
      root.lang = previous;
      root.classList.remove('dark', 'light');
    };
  }, [theme, locale]);
  return <LocaleProvider locale={locale}>{children}</LocaleProvider>;
}

const preview: Preview = {
  beforeAll: catalogueLinks,
  globalTypes: {
    theme: { description: 'Color theme', toolbar: { title: 'Theme', icon: 'contrast', items: ['light', 'dark'] } },
    locale: {
      description: 'Shared UI locale',
      toolbar: { title: 'Locale', items: ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'] },
    },
  },
  initialGlobals: { theme: 'light', locale: 'en' },
  parameters: {
    layout: 'fullscreen',
    backgrounds: { disable: true },
    a11y: { test: 'error' },
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop680: { name: 'Desktop minimum 680', styles: { width: '680px', height: '520px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '860px' } },
      },
    },
  },
  decorators: [
    function LauncherPreview(Story, { globals }) {
      const theme = globals.theme === 'dark' ? 'dark' : 'light';
      const locale = String(globals.locale ?? 'en');
      return (
        <Canvas theme={theme} locale={locale}>
          <Story />
        </Canvas>
      );
    },
  ],
};

export default preview;
