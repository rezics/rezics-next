import { catalogueLinks } from '../../../scripts/storybook/overview-links';
import type { Preview } from '@storybook/react-vite';
import { useLayoutEffect, type ReactNode } from 'react';
import { LocaleProvider } from '@rezics/ui/locale';
import '../src/styles.css';
import './preview.css';

function Canvas({ dark, locale, children }: { dark: boolean; locale: string; children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const lang = root.lang;
    root.lang = 'en';
    root.classList.toggle('dark', dark);
    root.classList.toggle('light', !dark);
    return () => {
      root.lang = lang;
      root.classList.remove('dark', 'light');
      root.removeAttribute('data-vault-covered');
    };
  }, [dark]);
  return (
    <LocaleProvider locale={locale}>
      <p className="vault-preview-notice" role="note">
        Demo only · Never enter real passwords or keys
      </p>
      {children}
    </LocaleProvider>
  );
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
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '860px' } },
      },
    },
  },
  decorators: [
    (Story, { globals, id }) => (
      <Canvas key={id} dark={globals.theme === 'dark'} locale={String(globals.locale ?? 'en')}>
        <Story />
      </Canvas>
    ),
  ],
};

export default preview;
