import type { Locale } from '../paraglide/runtime';

// A publication can be unavailable before the reader or its Contents have loaded.
export const playbackRetry = {
  en: 'Try again',
  'zh-Hans': '重试',
  'zh-Hant': '重試',
  ja: '再試行',
  ko: '다시 시도',
  de: 'Erneut versuchen',
  fr: 'Réessayer',
  es: 'Reintentar',
} satisfies Record<Locale, string>;

export const playbackUnavailable = {
  en: 'Unable to open this step.',
  'zh-Hans': '暂时无法打开这一步。',
  'zh-Hant': '暫時無法開啟這一步。',
  ja: 'この場面を開けません。',
  ko: '이 단계를 열 수 없습니다.',
  de: 'Dieser Schritt lässt sich nicht öffnen.',
  fr: 'Impossible d’ouvrir cette étape.',
  es: 'No se puede abrir este paso.',
} satisfies Record<Locale, string>;
