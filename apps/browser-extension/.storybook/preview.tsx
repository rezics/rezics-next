import { catalogueLinks } from '../../../scripts/storybook/overview-links';
import { LocaleProvider } from '@rezics/ui/locale';
import type { Preview } from '@storybook/react-vite';
import { useLayoutEffect, type ReactNode } from 'react';
import { toolbar, viewport } from '../../../scripts/storybook/toolbar';
import { PreviewActions } from '../src/stories/record';
import '@fontsource-variable/manrope';
import '../../browser-scripts/src/fonts.css';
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
    };
  }, [dark]);
  return (
    <LocaleProvider locale={locale}>
      <PreviewActions>{children}</PreviewActions>
    </LocaleProvider>
  );
}

const preview: Preview = {
  beforeAll: catalogueLinks,
  ...toolbar,
  parameters: {
    layout: 'fullscreen',
    backgrounds: { disable: true },
    a11y: { test: 'error' },
    docs: { codePanel: false, source: { type: 'code' } },
    viewport: {
      options: {
        ...viewport.options,
        phone390: { ...viewport.options.phone390, name: 'Side panel 390' },
        desktop1280: { ...viewport.options.desktop1280, name: 'Workspace 1280' },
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
