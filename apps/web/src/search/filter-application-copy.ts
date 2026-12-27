const copy = {
  en: {
    apply: 'Apply all filters',
    current: 'Current search filters',
    help: 'Apply to update results and filter choices.',
    pending: 'Unapplied filter edits',
  },
  'zh-Hans': {
    apply: '应用全部筛选条件',
    current: '当前搜索条件',
    help: '应用后，搜索结果和筛选选项会一起更新。',
    pending: '有尚未应用的筛选更改',
  },
  'zh-Hant': {
    apply: '套用全部篩選條件',
    current: '目前的搜尋條件',
    help: '套用後，搜尋結果和篩選選項會一起更新。',
    pending: '有尚未套用的篩選變更',
  },
  ja: {
    apply: 'すべてのフィルターを適用',
    current: '現在の検索フィルター',
    help: '適用すると結果と絞り込みの選択肢が更新されます。',
    pending: '未適用のフィルター変更があります',
  },
  ko: {
    apply: '모든 필터 적용',
    current: '현재 검색 필터',
    help: '적용하면 결과와 필터 선택지가 업데이트됩니다.',
    pending: '아직 적용하지 않은 필터 변경 사항',
  },
  de: {
    apply: 'Alle Filter anwenden',
    current: 'Filter der aktuellen Suche',
    help: 'Anwenden aktualisiert Ergebnisse und Filteroptionen.',
    pending: 'Noch nicht angewendete Filteränderungen',
  },
  fr: {
    apply: 'Appliquer tous les filtres',
    current: 'Filtres de la recherche actuelle',
    help: 'Appliquez les modifications pour actualiser les résultats et les filtres disponibles.',
    pending: 'Modifications des filtres non appliquées',
  },
  es: {
    apply: 'Aplicar todos los filtros',
    current: 'Filtros de la búsqueda actual',
    help: 'Aplica los cambios para actualizar los resultados y las opciones de filtro.',
    pending: 'Cambios de filtros sin aplicar',
  },
};

export function filterApplicationCopy(locale: string) {
  return copy[locale as keyof typeof copy] ?? copy.en;
}
