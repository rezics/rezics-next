import type { Locale } from '../../../paraglide/runtime.js';

export const storyTaskNames: Record<Locale, { find: string; routes: string }> = {
  en: { find: 'Find a story for me', routes: 'Routes and endings' },
  'zh-Hant': { find: '找適合我的故事', routes: '路線與結局' },
  'zh-Hans': { find: '找适合我的故事', routes: '路线与结局' },
  ja: { find: '好みに合う物語を探す', routes: 'ルートとエンディング' },
  ko: { find: '내 취향에 맞는 이야기 찾기', routes: '루트와 엔딩' },
  de: { find: 'Eine Geschichte für mich finden', routes: 'Wege und Enden' },
  fr: { find: 'Trouver une histoire à mon goût', routes: 'Parcours et fins' },
  es: { find: 'Buscar una historia a mi gusto', routes: 'Rutas y finales' },
};
