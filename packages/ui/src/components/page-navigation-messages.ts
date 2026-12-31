import { uiCopyLocale } from '../i18n/copy';

const messages = {
  en: ['Page {page}', 'Go to page', 'Enter a whole number from 1 to {pages}.'],
  'zh-Hans': ['第 {page} 页', '跳转到页码', '请输入 1 到 {pages} 之间的整数。'],
  'zh-Hant': ['第 {page} 頁', '前往頁碼', '請輸入 1 至 {pages} 之間的整數。'],
  ja: ['{page}ページ', 'ページへ移動', '1 から {pages} までの整数を入力してください。'],
  ko: ['{page}페이지', '페이지로 이동', '1부터 {pages}까지의 정수를 입력하세요.'],
  de: ['Seite {page}', 'Gehe zu Seite', 'Gib eine ganze Zahl zwischen 1 und {pages} ein.'],
  fr: ['Page {page}', 'Aller à la page', 'Saisissez un nombre entier de 1 à {pages}.'],
  es: ['Página {page}', 'Ir a la página', 'Introduce un número entero del 1 al {pages}.'],
} as const;

export function pageNavigationLabels(locale: string | undefined) {
  const [page, jump, range] = messages[uiCopyLocale(locale)];
  return {
    page: (number: number) => page.replace('{page}', String(number)),
    jump,
    range: (pages: number) => range.replace('{pages}', String(pages)),
  };
}
