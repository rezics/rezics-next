const locales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'] as const;

export const toolbar = {
  globalTypes: {
    theme: {
      description: 'Color theme',
      toolbar: { title: 'Theme', icon: 'contrast' as const, items: ['light', 'dark'] },
    },
    locale: { description: 'Locale', toolbar: { title: 'Locale', items: [...locales] } },
  },
  initialGlobals: { theme: 'light', locale: 'en' },
};

export const viewport = {
  options: {
    panel320: { name: 'Narrow panel 320', styles: { width: '320px', height: '844px' }, type: 'mobile' },
    phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' }, type: 'mobile' },
    panel480: { name: 'Wide panel 480', styles: { width: '480px', height: '900px' }, type: 'mobile' },
    desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' }, type: 'desktop' },
    desktop1440: { name: 'Desktop 1440', styles: { width: '1440px', height: '900px' }, type: 'desktop' },
  },
} as const;
