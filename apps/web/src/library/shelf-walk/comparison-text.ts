import { getLocale, type Locale } from '../../paraglide/runtime.js';

const messages = {
  en: {
    compare: 'Compare all locations',
    scope:
      'Compare the file with your owned physical copies. Only changed records and different locations are listed. An unmatched copy may still be on the shelf.',
    changed: 'Record changed since the file was saved',
    elsewhere: 'Now listed at',
    matched: 'File matches',
    pending: 'Still to check',
    unresolved: 'Unresolved',
    more: 'Continue comparing',
    restart: 'The inventory order changed. Compare again from the first page.',
  },
  de: {
    compare: 'Alle Standorte vergleichen',
    scope:
      'Vergleiche die Datei mit deinen physischen Exemplaren. Die Liste zeigt nur geänderte Einträge und abweichende Standorte. Ein Exemplar ohne Treffer kann noch im Regal stehen.',
    changed: 'Eintrag seit dem Speichern geändert',
    elsewhere: 'Jetzt eingetragen unter',
    matched: 'Treffer aus der Datei',
    pending: 'Noch zu prüfen',
    unresolved: 'Ungeklärt',
    more: 'Weiter vergleichen',
    restart: 'Die Reihenfolge im Bestand hat sich geändert. Vergleiche erneut ab Seite eins.',
  },
  es: {
    compare: 'Comparar todas las ubicaciones',
    scope:
      'Compara el archivo con tus ejemplares físicos. Solo se muestran los registros modificados y las ubicaciones distintas. Un ejemplar sin coincidencia podría seguir en la estantería.',
    changed: 'El registro cambió desde que guardaste el archivo',
    elsewhere: 'Ahora figura en',
    matched: 'Coincidencias del archivo',
    pending: 'Por comprobar',
    unresolved: 'Sin resolver',
    more: 'Seguir comparando',
    restart: 'El orden del inventario cambió. Vuelve a comparar desde la primera página.',
  },
  fr: {
    compare: 'Comparer tous les emplacements',
    scope:
      'Comparez le fichier à vos exemplaires physiques. Seuls les changements de fiche ou d’emplacement sont affichés. Un exemplaire sans correspondance peut encore être en rayon.',
    changed: 'Fiche modifiée depuis l’enregistrement du fichier',
    elsewhere: 'Emplacement actuel',
    matched: 'Correspondances du fichier',
    pending: 'À vérifier',
    unresolved: 'Sans correspondance',
    more: 'Poursuivre la comparaison',
    restart: 'L’ordre de l’inventaire a changé. Recommencez la comparaison à la première page.',
  },
  ja: {
    compare: 'すべての場所を照合',
    scope:
      'ファイルを所有中の現物と照合し、記録や場所が変わった資料だけを表示します。一致しない資料も棚にある可能性があります。',
    changed: 'ファイルの保存後に記録が変更されました',
    elsewhere: '現在の登録場所',
    matched: 'ファイルと一致',
    pending: '残りの確認件数',
    unresolved: '未解決',
    more: '照合を続ける',
    restart: '一覧の順序が変わりました。最初のページから照合し直してください。',
  },
  ko: {
    compare: '모든 위치 대조',
    scope:
      '파일을 소유 중인 실물과 대조해 기록이나 위치가 바뀐 항목만 표시합니다. 일치하지 않은 실물도 서가에 있을 수 있습니다.',
    changed: '파일 저장 후 기록이 변경됨',
    elsewhere: '현재 등록 위치',
    matched: '파일과 일치',
    pending: '확인할 항목',
    unresolved: '미확인',
    more: '계속 대조',
    restart: '목록 순서가 바뀌었습니다. 첫 페이지부터 다시 대조하세요.',
  },
  'zh-Hans': {
    compare: '核对所有位置',
    scope: '将文件与自己拥有的实体复本核对。仅列出记录已更改或位置不同的复本。未匹配的复本仍可能在书架上。',
    changed: '保存文件后记录已更改',
    elsewhere: '当前登记位置',
    matched: '文件匹配数',
    pending: '待核对',
    unresolved: '未能确认',
    more: '继续核对',
    restart: '清单顺序已变更，请从第一页重新核对。',
  },
  'zh-Hant': {
    compare: '核對所有位置',
    scope: '將檔案與自己擁有的實體複本核對。僅列出紀錄已變更或位置不同的複本。未比對到的複本仍可能在書架上。',
    changed: '儲存檔案後紀錄已變更',
    elsewhere: '目前登記位置',
    matched: '檔案比對相符數',
    pending: '待核對',
    unresolved: '未能確認',
    more: '繼續核對',
    restart: '清單順序已變更，請從第一頁重新核對。',
  },
} satisfies Record<Locale, Record<string, string>>;

export const comparisonText = () => messages[getLocale()];
