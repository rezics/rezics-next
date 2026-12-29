import type { Locale } from '../paraglide/runtime.js';

const en = {
  find: 'Find originals by full title',
  scope:
    'Only openings listed by their authors appear here. The full title must match, including case and punctuation.',
  empty: 'No public opening on this page matches the title.',
  failed: 'Couldn’t check public openings.',
  read: 'Read opening',
  preview: 'Preview',
  previewFailed: 'This opening may have changed or left the list. Check the title again.',
  previewEmpty: 'No visible text to preview.',
};

export const openingDiscoveryCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hans': {
    find: '按完整书名找原创开篇',
    scope: '只显示作者允许查找的开篇。完整书名须与原文一致，包括大小写和标点。',
    empty: '本页没有与书名相符的公开开篇。',
    failed: '暂时无法查找公开开篇。',
    read: '阅读开篇',
    preview: '预览',
    previewFailed: '开篇可能已更新或不再列出，请按书名重新查找。',
    previewEmpty: '没有可预览的文字。',
  },
  'zh-Hant': {
    find: '依完整書名找原創開篇',
    scope: '只顯示作者允許查找的開篇。完整書名須與原文一致，包括大小寫和標點。',
    empty: '本頁沒有符合書名的公開開篇。',
    failed: '暫時無法查找公開開篇。',
    read: '閱讀開篇',
    preview: '預覽',
    previewFailed: '開篇可能已更新或不再列出，請依書名重新查找。',
    previewEmpty: '沒有可預覽的文字。',
  },
  ja: {
    find: '書名の完全一致でオリジナル作品を探す',
    scope: '著者は目録への登録前でも冒頭を掲載できます。大文字・小文字や記号を含め、書名全体を入力してください。',
    empty: 'このページには書名が一致する冒頭がありません。',
    failed: '公開中の冒頭を検索できませんでした。',
    read: '冒頭を読む',
    preview: 'プレビュー',
    previewFailed: '冒頭が更新されたか、掲載が終了した可能性があります。書名でもう一度検索してください。',
    previewEmpty: 'プレビューできる文章がありません。',
  },
  ko: {
    find: '전체 제목으로 창작물 머리말 찾기',
    scope:
      '저자는 도서 목록에 등록하기 전에도 머리말을 올릴 수 있습니다. 대소문자와 문장 부호를 포함한 전체 제목을 입력하세요.',
    empty: '이 페이지에 제목이 일치하는 공개 머리말이 없습니다.',
    failed: '공개 머리말을 찾을 수 없습니다.',
    read: '머리말 읽기',
    preview: '미리보기',
    previewFailed: '머리말이 바뀌었거나 목록에서 삭제되었을 수 있습니다. 제목으로 다시 찾아보세요.',
    previewEmpty: '미리 볼 수 있는 글이 없습니다.',
  },
  de: {
    find: 'Originalwerke nach vollständigem Titel suchen',
    scope:
      'Hier können Autoren Einleitungen schon vor dem Katalogeintrag auffindbar machen. Großschreibung und Satzzeichen müssen übereinstimmen.',
    empty: 'Auf dieser Seite passt keine öffentliche Einleitung zum Titel.',
    failed: 'Die Suche nach Einleitungen ist fehlgeschlagen.',
    read: 'Einleitung lesen',
    preview: 'Vorschau',
    previewFailed:
      'Die Einleitung wurde möglicherweise geändert oder aus der Liste entfernt. Suche erneut nach dem Titel.',
    previewEmpty: 'Kein Text für die Vorschau verfügbar.',
  },
  fr: {
    find: 'Trouver une œuvre originale par son titre complet',
    scope:
      'Les auteurs peuvent inscrire leur introduction avant le catalogage. Respectez les majuscules et la ponctuation du titre.',
    empty: 'Aucune introduction publique ne correspond à ce titre sur cette page.',
    failed: 'Impossible de chercher les introductions publiques.',
    read: 'Lire l’introduction',
    preview: 'Aperçu',
    previewFailed: 'Cette introduction a peut-être changé ou été retirée de la liste. Relancez la recherche par titre.',
    previewEmpty: 'Aucun texte à afficher dans cet aperçu.',
  },
  es: {
    find: 'Buscar originales por título completo',
    scope:
      'Los autores pueden incluir su introducción antes de entrar en el catálogo. Respeta las mayúsculas y la puntuación del título.',
    empty: 'En esta página no hay introducciones públicas con ese título.',
    failed: 'No se pudieron consultar las introducciones públicas.',
    read: 'Leer introducción',
    preview: 'Vista previa',
    previewFailed:
      'Es posible que la introducción haya cambiado o ya no figure en la lista. Vuelve a buscar el título.',
    previewEmpty: 'No hay texto disponible para la vista previa.',
  },
};
