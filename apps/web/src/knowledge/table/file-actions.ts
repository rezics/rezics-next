import type { Locale } from '../../paraglide/runtime.js';

export const tableFileActions = {
  en: { name: 'Research table', open: 'Open table file', action: 'Import CSV' },
  'zh-Hant': { name: '研究資料表', open: '開啟資料表檔案', action: '匯入 CSV' },
  'zh-Hans': { name: '研究数据表', open: '打开数据表文件', action: '导入 CSV' },
  ja: { name: '調査表', open: '表ファイルを開く', action: 'CSV を読み込む' },
  ko: { name: '연구 표', open: '표 파일 열기', action: 'CSV 가져오기' },
  de: { name: 'Forschungstabelle', open: 'Tabellendatei öffnen', action: 'CSV importieren' },
  fr: { name: 'Tableau de recherche', open: 'Ouvrir un fichier de recherche', action: 'Importer un CSV' },
  es: { name: 'Tabla de investigación', open: 'Abrir archivo de tabla', action: 'Importar CSV' },
} satisfies Record<Locale, { name: string; open: string; action: string }>;
