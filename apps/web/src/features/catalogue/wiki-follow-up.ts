import { isLocale, type Locale } from '../../paraglide/runtime.js';

const labels = {
  en: { compare: 'Compare the proposal and its sources', cited: 'Open cited post version' },
  de: { compare: 'Vorschlag und Quellen vergleichen', cited: 'Zitierte Beitragsversion öffnen' },
  es: { compare: 'Comparar la propuesta y sus fuentes', cited: 'Abrir la versión citada del mensaje' },
  fr: { compare: 'Comparer la proposition et ses sources', cited: 'Ouvrir la version citée du message' },
  ja: { compare: '提案とその出典を比較', cited: '引用された版の投稿を開く' },
  ko: { compare: '제안과 출처 비교', cited: '인용된 게시물 버전 열기' },
  'zh-Hans': { compare: '对比提案及其来源', cited: '打开引用的帖子版本' },
  'zh-Hant': { compare: '比較提案及其來源', cited: '開啟引用的貼文版本' },
} satisfies Record<Locale, { compare: string; cited: string }>;

export function wikiFollowUp(locale: string) {
  return labels[isLocale(locale) ? locale : 'en'];
}
