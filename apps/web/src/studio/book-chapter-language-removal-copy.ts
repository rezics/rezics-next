import type { Locale } from '../paraglide/runtime.js';

const en = {
  review: 'Review language removal',
  heading: 'Remove a language from the draft?',
  confirm: 'Remove draft language',
  keep: 'Keep language',
};

export const chapterLanguageRemovalCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hant': {
    review: '檢視語言移除',
    heading: '要從草稿移除此語言嗎？',
    confirm: '移除草稿語言',
    keep: '保留語言',
  },
  'zh-Hans': {
    review: '查看语言移除',
    heading: '要从草稿移除此语言吗？',
    confirm: '移除草稿语言',
    keep: '保留语言',
  },
  ja: {
    review: '言語の削除を確認',
    heading: '下書きからこの言語を削除しますか？',
    confirm: '下書きの言語を削除',
    keep: '言語を残す',
  },
  ko: {
    review: '언어 제거 검토',
    heading: '초안에서 이 언어를 제거할까요?',
    confirm: '초안의 언어 제거',
    keep: '언어 유지',
  },
  de: {
    review: 'Entfernen der Sprache prüfen',
    heading: 'Diese Sprache aus dem Entwurf entfernen?',
    confirm: 'Sprache aus Entwurf entfernen',
    keep: 'Sprache behalten',
  },
  fr: {
    review: 'Vérifier la suppression de la langue',
    heading: 'Retirer cette langue du brouillon ?',
    confirm: 'Retirer la langue du brouillon',
    keep: 'Conserver la langue',
  },
  es: {
    review: 'Revisar la eliminación del idioma',
    heading: '¿Quitar este idioma del borrador?',
    confirm: 'Quitar idioma del borrador',
    keep: 'Conservar idioma',
  },
};
