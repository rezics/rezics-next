const copy = {
  en: {
    apply: 'Apply all filters',
    current: 'Current search filters',
    help: 'Apply to update results and filter choices.',
    pending: 'Unapplied filter edits',
    retainedKinds: 'Selected kinds outside the loaded directory',
    removeKind: 'Remove kind',
    scope: 'The resource scope changed. Previous facet choices were cleared. Apply to load choices for the new scope.',
  },
  'zh-Hans': {
    apply: '应用全部筛选条件',
    current: '当前搜索条件',
    help: '应用后，搜索结果和筛选选项会一起更新。',
    pending: '有尚未应用的筛选更改',
    retainedKinds: '已选但未加载到目录中的种类',
    removeKind: '移除种类',
    scope: '资源范围已更改，原有的属性选项已清除。应用后可加载新范围的选项。',
  },
  'zh-Hant': {
    apply: '套用全部篩選條件',
    current: '目前的搜尋條件',
    help: '套用後，搜尋結果和篩選選項會一起更新。',
    pending: '有尚未套用的篩選變更',
    retainedKinds: '已選但未載入目錄的種類',
    removeKind: '移除種類',
    scope: '資源範圍已變更，原有的屬性選項已清除。套用後可載入新範圍的選項。',
  },
  ja: {
    apply: 'すべてのフィルターを適用',
    current: '現在の検索フィルター',
    help: '適用すると結果と絞り込みの選択肢が更新されます。',
    pending: '未適用のフィルター変更があります',
    retainedKinds: '読み込まれた一覧にない選択済みの種類',
    removeKind: '種類を削除',
    scope: 'リソースの範囲が変更され、以前の属性の選択が解除されました。適用すると新しい範囲の選択肢を読み込みます。',
  },
  ko: {
    apply: '모든 필터 적용',
    current: '현재 검색 필터',
    help: '적용하면 결과와 필터 선택지가 업데이트됩니다.',
    pending: '아직 적용하지 않은 필터 변경 사항',
    retainedKinds: '불러온 목록에 없는 선택된 종류',
    removeKind: '종류 제거',
    scope: '리소스 범위가 변경되어 이전 속성 선택이 지워졌습니다. 적용하면 새 범위의 선택 항목을 불러옵니다.',
  },
  de: {
    apply: 'Alle Filter anwenden',
    current: 'Filter der aktuellen Suche',
    help: 'Anwenden aktualisiert Ergebnisse und Filteroptionen.',
    pending: 'Noch nicht angewendete Filteränderungen',
    retainedKinds: 'Ausgewählte Arten außerhalb des geladenen Verzeichnisses',
    removeKind: 'Art entfernen',
    scope:
      'Der Ressourcenbereich wurde geändert. Die bisherige Facettenauswahl wurde gelöscht. Anwenden lädt die Optionen für den neuen Bereich.',
  },
  fr: {
    apply: 'Appliquer tous les filtres',
    current: 'Filtres de la recherche actuelle',
    help: 'Appliquez les modifications pour actualiser les résultats et les filtres disponibles.',
    pending: 'Modifications des filtres non appliquées',
    retainedKinds: 'Types sélectionnés hors du répertoire chargé',
    removeKind: 'Retirer le type',
    scope:
      'Le périmètre des ressources a changé. Les anciennes sélections de facettes ont été effacées. Appliquez pour charger les options du nouveau périmètre.',
  },
  es: {
    apply: 'Aplicar todos los filtros',
    current: 'Filtros de la búsqueda actual',
    help: 'Aplica los cambios para actualizar los resultados y las opciones de filtro.',
    pending: 'Cambios de filtros sin aplicar',
    retainedKinds: 'Tipos seleccionados fuera del directorio cargado',
    removeKind: 'Quitar tipo',
    scope:
      'El ámbito de recursos ha cambiado. Se han borrado las selecciones de facetas anteriores. Aplica para cargar las opciones del nuevo ámbito.',
  },
};

export function filterApplicationCopy(locale: string) {
  return copy[locale as keyof typeof copy] ?? copy.en;
}
