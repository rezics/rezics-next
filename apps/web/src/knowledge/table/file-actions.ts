import type { Locale } from '../../paraglide/runtime.js';

export const tableFileActions = {
  en: {
    board: 'Board',
    name: 'Research table',
    open: 'Open table file',
    action: 'Import rows',
    csv: 'Choose CSV, TSV or TXT',
    delimiters: {
      separator: 'Separator',
      comma: 'Comma',
      tab: 'Tab',
      semicolon: 'Semicolon',
    },
    memo: 'Choose memo JSON',
  },
  'zh-Hant': {
    board: '看板',
    name: '研究資料表',
    open: '開啟資料表檔案',
    action: '匯入資料列',
    csv: '選擇 CSV、TSV 或 TXT',
    delimiters: {
      separator: '分隔符號',
      comma: '逗號',
      tab: '定位字元',
      semicolon: '分號',
    },
    memo: '選擇隨記 JSON',
  },
  'zh-Hans': {
    board: '看板',
    name: '研究数据表',
    open: '打开数据表文件',
    action: '导入数据行',
    csv: '选择 CSV、TSV 或 TXT',
    delimiters: {
      separator: '分隔符',
      comma: '逗号',
      tab: '制表符',
      semicolon: '分号',
    },
    memo: '选择随记 JSON',
  },
  ja: {
    board: 'ボード',
    name: '調査表',
    open: '表ファイルを開く',
    action: '行を読み込む',
    csv: 'CSV・TSV・TXT を選択',
    delimiters: {
      separator: '区切り文字',
      comma: 'カンマ',
      tab: 'タブ',
      semicolon: 'セミコロン',
    },
    memo: 'メモの JSON を選択',
  },
  ko: {
    board: '보드',
    name: '연구 표',
    open: '표 파일 열기',
    action: '행 가져오기',
    csv: 'CSV, TSV 또는 TXT 선택',
    delimiters: {
      separator: '구분 기호',
      comma: '쉼표',
      tab: '탭',
      semicolon: '세미콜론',
    },
    memo: '메모 JSON 선택',
  },
  de: {
    board: 'Board',
    name: 'Forschungstabelle',
    open: 'Tabellendatei öffnen',
    action: 'Zeilen importieren',
    csv: 'CSV, TSV oder TXT auswählen',
    delimiters: {
      separator: 'Trennzeichen',
      comma: 'Komma',
      tab: 'Tabulator',
      semicolon: 'Semikolon',
    },
    memo: 'Notiz-JSON auswählen',
  },
  fr: {
    board: 'Kanban',
    name: 'Tableau de recherche',
    open: 'Ouvrir un fichier de recherche',
    action: 'Importer des lignes',
    csv: 'Choisir un fichier CSV, TSV ou TXT',
    delimiters: {
      separator: 'Séparateur',
      comma: 'Virgule',
      tab: 'Tabulation',
      semicolon: 'Point-virgule',
    },
    memo: 'Choisir un JSON de mémos',
  },
  es: {
    board: 'Tablero',
    name: 'Tabla de investigación',
    open: 'Abrir archivo de tabla',
    action: 'Importar filas',
    csv: 'Elegir CSV, TSV o TXT',
    delimiters: {
      separator: 'Separador',
      comma: 'Coma',
      tab: 'Tabulación',
      semicolon: 'Punto y coma',
    },
    memo: 'Elegir JSON de notas',
  },
} satisfies Record<
  Locale,
  {
    board: string;
    name: string;
    open: string;
    action: string;
    csv: string;
    delimiters: Record<'separator' | 'comma' | 'tab' | 'semicolon', string>;
    memo: string;
  }
>;
