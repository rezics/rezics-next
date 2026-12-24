import type { Locale } from '../paraglide/runtime.js';

const en = {
  book: 'Book ID',
  document: 'Manuscript document ID',
  opening: 'Publish the Book opening and reopen the Book before reviewing a chapter release.',
  posts:
    'Publishing includes the selected Posts without changing their visibility. Readers need permission to read private versions through this Book.',
  release: 'Readers will be able to read these exact manuscript versions in this release. Later edits stay private.',
};

export const bookDocumentCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hant': {
    book: '書籍 ID',
    document: '書稿文件 ID',
    opening: '請先公開書籍開篇並重新開啟書籍，再檢視要發布的章節。',
    posts: '發布書籍不會改變所選貼文的公開狀態。讀者需要獲得授權，才能透過本書閱讀私人版本。',
    release: '讀者將可在此次發布中閱讀這些指定版本的書稿。之後的修改仍為私人草稿。',
  },
  'zh-Hans': {
    book: '书籍 ID',
    document: '书稿文档 ID',
    opening: '请先公开书籍开篇并重新打开书籍，再查看要发布的章节。',
    posts: '发布书籍不会改变所选帖子的公开状态。读者需要获得授权，才能通过本书阅读私人版本。',
    release: '读者将能在此次发布中阅读这些指定版本的书稿。之后的修改仍为私人草稿。',
  },
  ja: {
    book: '書籍 ID',
    document: '原稿の文書 ID',
    opening: '章の公開内容を確認する前に、本の冒頭を公開し、本を開き直してください。',
    posts: '本を公開しても、選択した投稿の公開範囲は変わりません。非公開の版をこの本で読むには許可が必要です。',
    release: '今回の公開で読者は選択した版の原稿を読めるようになります。その後の編集内容は非公開のままです。',
  },
  ko: {
    book: '책 ID',
    document: '원고 문서 ID',
    opening: '공개할 장을 검토하기 전에 책 머리말을 공개하고 책을 다시 여세요.',
    posts:
      '책을 공개해도 선택한 게시물의 공개 범위는 그대로입니다. 독자가 이 책에서 비공개 버전을 읽으려면 허가가 필요합니다.',
    release: '독자는 이번에 공개하는 원고의 지정된 버전을 읽을 수 있습니다. 이후 수정 사항은 비공개로 유지됩니다.',
  },
  de: {
    book: 'Buch-ID',
    document: 'Dokument-ID des Manuskripts',
    opening:
      'Veröffentliche zuerst die Bucheinleitung und öffne das Buch erneut, um die Veröffentlichung der Kapitel zu prüfen.',
    posts:
      'Die Veröffentlichung ändert die Sichtbarkeit der ausgewählten Beiträge nicht. Für private Fassungen ist eine Freigabe für dieses Buch nötig.',
    release:
      'Mit dieser Ausgabe können Leser genau diese Manuskriptversionen lesen. Spätere Änderungen bleiben privat.',
  },
  fr: {
    book: 'Identifiant du livre',
    document: 'Identifiant du document du manuscrit',
    opening: 'Publiez l’introduction du livre et rouvrez le livre avant de vérifier les chapitres à publier.',
    posts:
      'Les publications sélectionnées gardent leur visibilité. La lecture des versions privées nécessite une autorisation pour ce livre.',
    release:
      'Cette édition donnera accès à ces versions précises du manuscrit. Les modifications ultérieures resteront privées.',
  },
  es: {
    book: 'ID del libro',
    document: 'ID del documento del manuscrito',
    opening: 'Publica la introducción del libro y vuelve a abrirlo antes de revisar los capítulos que vas a publicar.',
    posts:
      'Las publicaciones seleccionadas conservan su visibilidad. Leer las versiones privadas requiere autorización para este libro.',
    release:
      'Los lectores podrán leer estas versiones exactas del manuscrito en esta edición. Los cambios posteriores seguirán siendo privados.',
  },
};
