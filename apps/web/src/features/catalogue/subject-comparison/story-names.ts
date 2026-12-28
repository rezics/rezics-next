import type { Locale } from '../../../paraglide/runtime.js';

export const storyTaskNames: Record<Locale, { find: string; routes: string; load: string }> = {
  en: { find: 'Find a story for me', routes: 'Routes and endings', load: 'Import a guide' },
  'zh-Hant': { find: '找適合我的故事', routes: '路線與結局', load: '匯入指南' },
  'zh-Hans': { find: '找适合我的故事', routes: '路线与结局', load: '导入指南' },
  ja: { find: '好みに合う物語を探す', routes: 'ルートとエンディング', load: 'ガイドを取り込む' },
  ko: { find: '내 취향에 맞는 이야기 찾기', routes: '루트와 엔딩', load: '가이드 가져오기' },
  de: { find: 'Eine Geschichte für mich finden', routes: 'Wege und Enden', load: 'Leitfaden importieren' },
  fr: { find: 'Trouver une histoire à mon goût', routes: 'Parcours et fins', load: 'Importer un guide' },
  es: { find: 'Buscar una historia a mi gusto', routes: 'Rutas y finales', load: 'Importar una guía' },
};
