import { de } from './words/de';
import { en } from './words/en';
import { es } from './words/es';
import { fr } from './words/fr';
import { ja } from './words/ja';
import { ko } from './words/ko';
import { zhHans } from './words/zh-Hans';
import { zhHant } from './words/zh-Hant';

// The native menus use the product names in Web's shell/product-navigation.ts.
export type NativeWords = typeof en;
export const nativeWords = {
  en,
  'zh-Hans': zhHans,
  'zh-Hant': zhHant,
  ja,
  ko,
  de,
  fr,
  es,
} satisfies Record<string, NativeWords>;
export type DesktopLanguage = keyof typeof nativeWords;

export function interfaceLanguage(locale: string | undefined, fallback: DesktopLanguage = 'en'): DesktopLanguage {
  return locale && Object.hasOwn(nativeWords, locale) ? (locale as DesktopLanguage) : fallback;
}

// Only system preferences accept regional variants. Web routes require the exact interface tag.
export function systemLanguage(preference: string): DesktopLanguage {
  try {
    const locale = new Intl.Locale(preference);
    if (locale.language === 'zh') return locale.maximize().script === 'Hant' ? 'zh-Hant' : 'zh-Hans';
    return interfaceLanguage(locale.language);
  } catch {
    return 'en';
  }
}
