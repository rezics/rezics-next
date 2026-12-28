import type { Locale } from '../../paraglide/runtime.js';

export const tableFileActions = {
  en: { board: 'Board', name: 'Research table', open: 'Open table file', action: 'Import CSV' },
  'zh-Hant': { board: '看板', name: '研究資料表', open: '開啟資料表檔案', action: '匯入 CSV' },
  'zh-Hans': { board: '看板', name: '研究数据表', open: '打开数据表文件', action: '导入 CSV' },
  ja: { board: 'ボード', name: '調査表', open: '表ファイルを開く', action: 'CSV を読み込む' },
  ko: { board: '보드', name: '연구 표', open: '표 파일 열기', action: 'CSV 가져오기' },
  de: { board: 'Board', name: 'Forschungstabelle', open: 'Tabellendatei öffnen', action: 'CSV importieren' },
  fr: {
    board: 'Kanban',
    name: 'Tableau de recherche',
    open: 'Ouvrir un fichier de recherche',
    action: 'Importer un CSV',
  },
  es: { board: 'Tablero', name: 'Tabla de investigación', open: 'Abrir archivo de tabla', action: 'Importar CSV' },
} satisfies Record<Locale, { board: string; name: string; open: string; action: string }>;
