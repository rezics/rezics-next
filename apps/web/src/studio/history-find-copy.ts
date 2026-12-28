import type { Locale } from '../paraglide/runtime.js';

const en = {
  title: 'Find in earlier versions',
  help: 'Search up to five earlier versions on this page at a time. Blocks with hidden text, links or media are skipped.',
  checked: 'Versions checked on this page',
  skipped: 'Too large to search',
  none: 'No match in this step.',
};

export const historyFindCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hans': {
    title: '在早期版本中查找',
    help: '每次最多查找本页的五个旧版本。含有隐藏文字、链接或媒体的内容块会跳过。',
    checked: '本页已检查的版本',
    skipped: '过大，无法查找',
    none: '本次查找没有匹配的文字。',
  },
  'zh-Hant': {
    title: '在舊版中尋找',
    help: '每次最多搜尋本頁的五個舊版本。含有隱藏文字、連結或媒體的區塊會略過。',
    checked: '本頁已檢查的版本',
    skipped: '過大，無法搜尋',
    none: '本次搜尋沒有符合的文字。',
  },
  ja: {
    title: '以前のバージョンを検索',
    help: 'このページの旧版を一度に5件まで検索します。非表示のテキスト、リンク、メディアを含むブロックは除きます。',
    checked: 'このページで確認したバージョン',
    skipped: 'サイズが大きすぎるため検索対象外',
    none: '今回の検索では見つかりませんでした。',
  },
  ko: {
    title: '이전 버전에서 찾기',
    help: '이 페이지에서 이전 버전을 한 번에 5개까지 검색합니다. 숨겨진 텍스트, 링크 또는 미디어가 있는 블록은 건너뜁니다.',
    checked: '이 페이지에서 확인한 버전',
    skipped: '너무 커서 검색할 수 없음',
    none: '이번 검색에서 일치하는 텍스트를 찾지 못했습니다.',
  },
  de: {
    title: 'Frühere Versionen durchsuchen',
    help: 'Durchsuche bis zu fünf frühere Versionen dieser Seite pro Schritt. Blöcke mit verborgenem Text, Links oder Medien werden übersprungen.',
    checked: 'Auf dieser Seite geprüfte Versionen',
    skipped: 'Zu groß für die Suche',
    none: 'In diesem Schritt gab es keinen Treffer.',
  },
  fr: {
    title: 'Chercher dans les versions précédentes',
    help: 'Recherchez dans cinq versions antérieures de cette page à la fois. Les blocs avec du texte masqué, des liens ou des médias sont ignorés.',
    checked: 'Versions vérifiées sur cette page',
    skipped: 'Trop volumineuses pour la recherche',
    none: 'Aucun résultat à cette étape.',
  },
  es: {
    title: 'Buscar en versiones anteriores',
    help: 'Busca hasta en cinco versiones anteriores de esta página a la vez. Se omiten los bloques con texto oculto, enlaces o contenido multimedia.',
    checked: 'Versiones revisadas en esta página',
    skipped: 'Demasiado grandes para buscar',
    none: 'No hay coincidencias en este paso.',
  },
};
