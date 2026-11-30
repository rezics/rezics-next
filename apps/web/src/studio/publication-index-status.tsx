import type { Locale } from '../paraglide/runtime.js';

const unavailable: Record<Locale, string> = {
  de: 'Der Suchstatus dieser Veröffentlichung ist nicht verfügbar.',
  en: 'Search status is unavailable for this release.',
  es: 'El estado de búsqueda de esta publicación no está disponible.',
  fr: 'Le statut de cette publication dans la recherche est indisponible.',
  ja: 'この公開版の検索掲載状況は確認できません。',
  ko: '이 공개 버전의 검색 노출 상태를 확인할 수 없습니다.',
  'zh-Hans': '无法确认此发布版本是否可在搜索中找到。',
  'zh-Hant': '無法確認此發布版本是否可在搜尋中找到。',
};

/** Studio calls this only after admitting the current exact public release.
 * Search has no visibility observation keyed to that Hosted Book release.
 */
export function PublicationIndexStatus({ locale }: { locale: Locale }) {
  return <p className="studio-help">{unavailable[locale]}</p>;
}
