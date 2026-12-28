import { uiCopyLocale } from '../i18n/copy.ts';
import { useLocale } from './locale.tsx';

const labels = {
  en: 'Close',
  'zh-Hans': '关闭',
  'zh-Hant': '關閉',
  ja: '閉じる',
  ko: '닫기',
  de: 'Schließen',
  fr: 'Fermer',
  es: 'Cerrar',
};

export function closeLabel(locale: string | undefined) {
  return labels[uiCopyLocale(locale)];
}

export function CloseLabel() {
  return closeLabel(useLocale().locale);
}
