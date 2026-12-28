// Connect follows the browser's language for the reading inbox and Fic. Web paths use only known locale segments.
const browser = new Intl.Locale(globalThis.navigator?.language || 'en');
const requested = browser.language === 'zh' ? 'zh-' + browser.maximize().script : browser.language;
const supported = ['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'de', 'fr', 'es'] as const;
export type ReadingLocale = (typeof supported)[number];
export const readingLocale = supported.find((language) => language === requested) ?? 'en';
