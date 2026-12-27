import type { Locale } from '../../../paraglide/runtime.js';

const labels = {
  en: {
    start: 'Export CSV',
    title: 'Shelf inventory',
    about:
      'For your own spreadsheet. Includes title and REZICS ID. No ISBN or review columns. Other apps may require different fields.',
    edition: 'Edition details',
    guide: 'Import as UTF-8 text with formulas off to keep leading zeros. A dash marks an empty cell.',
    literal: 'An apostrophe was added before possible formulas.',
    check: 'Checking selected entries…',
    retry: 'No file created. Some entries changed or could not be verified. Retry, deselect them or refresh the shelf.',
    invalid: 'Missing identity or unsupported text. Deselect this row or remove the affected column.',
    download: 'Download CSV',
    failed: 'Couldn’t start the download. Try again.',
  },
  de: {
    start: 'CSV exportieren',
    title: 'Regalbestand',
    about:
      'Für deine Tabelle mit Titel und REZICS-ID. Ohne Spalten für ISBN und Rezensionen. Andere Apps können andere Felder erfordern.',
    edition: 'Ausgabedetails',
    guide:
      'Als UTF-8-Text ohne Formeln importieren, damit führende Nullen erhalten bleiben. Ein Strich bedeutet eine leere Zelle.',
    literal: 'Möglichen Formeln wurde ein Apostroph vorangestellt.',
    check: 'Ausgewählte Einträge werden geprüft…',
    retry:
      'Keine Datei erstellt. Einige Einträge wurden geändert oder konnten nicht geprüft werden. Erneut versuchen, abwählen oder das Regal aktualisieren.',
    invalid: 'Fehlende Kennung oder ungültiger Text. Zeile abwählen oder betroffene Spalte entfernen.',
    download: 'CSV herunterladen',
    failed: 'Download konnte nicht gestartet werden. Versuche es erneut.',
  },
  es: {
    start: 'Exportar CSV',
    title: 'Inventario de la estantería',
    about:
      'Para tu hoja de cálculo. Incluye título e ID de REZICS. Sin columnas de ISBN ni reseñas. Otras aplicaciones pueden requerir otros campos.',
    edition: 'Datos de la edición',
    guide: 'Importa como texto UTF-8 sin fórmulas para conservar los ceros iniciales. Un guion indica una celda vacía.',
    literal: 'Se añadió un apóstrofo antes de las posibles fórmulas.',
    check: 'Comprobando las entradas seleccionadas…',
    retry:
      'No se creó ningún archivo. Algunas entradas cambiaron o no se pudieron verificar. Reintenta, desmárcalas o actualiza la estantería.',
    invalid: 'Falta la identificación o hay texto no válido. Desmarca la fila o quita la columna afectada.',
    download: 'Descargar CSV',
    failed: 'No se pudo iniciar la descarga. Inténtalo de nuevo.',
  },
  fr: {
    start: 'Exporter en CSV',
    title: 'Inventaire de l’étagère',
    about:
      'Pour votre tableur. Inclut le titre et l’identifiant REZICS. Sans colonnes ISBN ou avis. D’autres applications peuvent exiger d’autres champs.',
    edition: 'Détails de l’édition',
    guide:
      'Importez en texte UTF-8 sans formules pour conserver les zéros initiaux. Un tiret indique une cellule vide.',
    literal: 'Une apostrophe précède chaque formule potentielle.',
    check: 'Vérification des entrées sélectionnées…',
    retry:
      'Aucun fichier créé. Certaines entrées ont changé ou n’ont pas pu être vérifiées. Réessayez, décochez-les ou actualisez l’étagère.',
    invalid: 'Identité absente ou texte non pris en charge. Décochez cette ligne ou retirez la colonne concernée.',
    download: 'Télécharger le CSV',
    failed: 'Le téléchargement n’a pas démarré. Réessayez.',
  },
  ja: {
    start: 'CSV を書き出す',
    title: '本棚の一覧',
    about:
      '自分の表計算用です。タイトルと REZICS ID を含み、ISBN 列とレビュー列は含みません。他のアプリでは別の項目が必要な場合があります。',
    edition: '版の詳細',
    guide: '先頭のゼロを残すには、数式を無効にして UTF-8 テキストとして読み込んでください。ダッシュは空欄です。',
    literal: '数式の可能性がある値の前にアポストロフィを追加しました。',
    check: '選択した項目を確認中…',
    retry:
      '変更されたか確認できない項目があり、ファイルを作成できませんでした。再試行するか、選択を解除するか、本棚を更新してください。',
    invalid: '識別情報の不足または未対応の文字があります。この行の選択を解除するか、該当する列を外してください。',
    download: 'CSV をダウンロード',
    failed: 'ダウンロードを開始できません。もう一度お試しください。',
  },
  ko: {
    start: 'CSV 내보내기',
    title: '책장 목록',
    about:
      '개인 스프레드시트용입니다. 제목과 REZICS ID를 포함하며 ISBN과 리뷰 열은 제외합니다. 다른 앱에서는 다른 항목이 필요할 수 있습니다.',
    edition: '판본 정보',
    guide: '앞의 0을 유지하려면 수식을 끄고 UTF-8 텍스트로 가져오세요. 대시는 빈 셀입니다.',
    literal: '수식일 수 있는 값 앞에 작은따옴표를 추가했습니다.',
    check: '선택한 항목 확인 중…',
    retry:
      '일부 항목이 변경되었거나 확인되지 않아 파일을 만들지 않았습니다. 다시 시도하거나 선택을 해제하거나 책장을 새로 고치세요.',
    invalid: '식별 정보가 없거나 지원하지 않는 텍스트가 있습니다. 이 행을 선택 해제하거나 해당 열을 제외하세요.',
    download: 'CSV 다운로드',
    failed: '다운로드를 시작하지 못했습니다. 다시 시도하세요.',
  },
  'zh-Hans': {
    start: '导出 CSV',
    title: '书架清单',
    about: '供个人电子表格使用。包含标题和 REZICS ID，不含 ISBN 和书评列。其他应用可能需要不同的字段。',
    edition: '版本详情',
    guide: '请关闭公式并按 UTF-8 文本导入，以保留开头的零。横线表示空单元格。',
    literal: '可能是公式的值前已添加单引号。',
    check: '正在核对所选条目…',
    retry: '部分条目已更改或无法核实，未创建文件。请重试、取消选择这些条目或刷新书架。',
    invalid: '标识缺失或文本不受支持。请取消选择此行或移除相关列。',
    download: '下载 CSV',
    failed: '无法开始下载。请重试。',
  },
  'zh-Hant': {
    start: '匯出 CSV',
    title: '書架清單',
    about: '供個人試算表使用。包含標題和 REZICS ID，不含 ISBN 和書評欄位。其他應用程式可能需要不同的欄位。',
    edition: '版本詳情',
    guide: '請關閉公式並以 UTF-8 文字匯入，以保留開頭的零。橫線表示空白儲存格。',
    literal: '可能是公式的值前已加上單引號。',
    check: '正在核對所選項目…',
    retry: '部分項目已變更或無法核實，未建立檔案。請重試、取消選取這些項目或重新整理書架。',
    invalid: '識別資訊缺失或文字不受支援。請取消選取此列或移除相關欄位。',
    download: '下載 CSV',
    failed: '無法開始下載。請重試。',
  },
} satisfies Record<Locale, Record<string, string>>;

export function inventoryLabels(locale: string) {
  return Object.hasOwn(labels, locale) ? labels[locale as Locale] : labels.en;
}
