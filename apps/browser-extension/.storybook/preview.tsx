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
  return <LocaleProvider locale={locale}>{children}</LocaleProvider>;
}

const preview: Preview = {
  beforeAll: catalogueLinks,
  ...toolbar,
  async beforeEach({ title }) {
    if (title.startsWith('Connect/')) {
      const { prepareAttachment } = await import('../src/stories/conversations/records');
      await prepareAttachment();
    }
  },
  parameters: {
    layout: 'fullscreen',
    backgrounds: { disable: true },
    a11y: { test: 'error' },
    docs: { codePanel: false, source: { type: 'code' } },
    viewport,
  },
  decorators: [
    (Story, { globals, id, title }) => (
      <Canvas key={id} dark={globals.theme === 'dark'} locale={String(globals.locale ?? 'en')}>
        <PreviewActions workspace={title.startsWith('Workspace/')}>
          <Story />
        </PreviewActions>
      </Canvas>
    ),
  ],
};

export default preview;
