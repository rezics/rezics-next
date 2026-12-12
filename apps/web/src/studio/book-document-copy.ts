import type { Locale } from '../paraglide/runtime.js';

const en = {
  book: 'Book ID',
  document: 'Manuscript document ID',
  edit: 'Open Chapter drafts to write or revise a chapter. Use the table of contents to organize saved versions.',
  opening: 'Publish the Book opening and reopen the Book before reviewing a chapter release.',
  release: 'Readers will be able to read these exact manuscript versions in this release. Later edits stay private.',
};

export const bookDocumentCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hant': {
    book: '書籍 ID',
    document: '書稿文件 ID',
    edit: '開啟「章節草稿」來撰寫或修改章節。使用目錄編排已儲存的版本。',
    opening: '請先公開書籍開篇並重新開啟書籍，再檢視要發布的章節。',
    release: '讀者將可在此次發布中閱讀這些指定版本的書稿。之後的修改仍為私人草稿。',
  },
  'zh-Hans': {
    book: '书籍 ID',
    document: '书稿文档 ID',
    edit: '打开“章节草稿”来撰写或修改章节。使用目录编排已保存的版本。',
    opening: '请先公开书籍开篇并重新打开书籍，再查看要发布的章节。',
    release: '读者将能在此次发布中阅读这些指定版本的书稿。之后的修改仍为私人草稿。',
  },
  ja: {
    book: '書籍 ID',
    document: '原稿の文書 ID',
    edit: '「章の下書き」を開いて章を執筆、編集できます。保存した版は目次で整理できます。',
    opening: '章の公開内容を確認する前に、本の冒頭を公開し、本を開き直してください。',
    release: '今回の公開で読者は選択した版の原稿を読めるようになります。その後の編集内容は非公開のままです。',
  },
  ko: {
    book: '책 ID',
    document: '원고 문서 ID',
    edit: '장 초안을 열어 장을 작성하거나 수정하세요. 저장한 버전은 목차에서 정리할 수 있습니다.',
    opening: '공개할 장을 검토하기 전에 책 머리말을 공개하고 책을 다시 여세요.',
    release: '독자는 이번에 공개하는 원고의 지정된 버전을 읽을 수 있습니다. 이후 수정 사항은 비공개로 유지됩니다.',
  },
  de: {
    book: 'Buch-ID',
    document: 'Dokument-ID des Manuskripts',
    edit: 'Öffne die Kapitelentwürfe, um ein Kapitel zu schreiben oder zu überarbeiten. Ordne gespeicherte Versionen im Inhaltsverzeichnis an.',
    opening:
      'Veröffentliche zuerst die Bucheinleitung und öffne das Buch erneut, um die Veröffentlichung der Kapitel zu prüfen.',
    release:
      'Mit dieser Ausgabe können Leser genau diese Manuskriptversionen lesen. Spätere Änderungen bleiben privat.',
  },
  fr: {
    book: 'Identifiant du livre',
    document: 'Identifiant du document du manuscrit',
    edit: 'Ouvrez les brouillons de chapitres pour rédiger ou modifier un chapitre. Organisez les versions enregistrées dans la table des matières.',
    opening: 'Publiez l’introduction du livre et rouvrez le livre avant de vérifier les chapitres à publier.',
    release:
      'Cette édition donnera accès à ces versions précises du manuscrit. Les modifications ultérieures resteront privées.',
  },
  es: {
    book: 'ID del libro',
    document: 'ID del documento del manuscrito',
    edit: 'Abre los borradores de capítulos para escribir o revisar un capítulo. Organiza las versiones guardadas en el índice.',
    opening: 'Publica la introducción del libro y vuelve a abrirlo antes de revisar los capítulos que vas a publicar.',
    release:
      'Los lectores podrán leer estas versiones exactas del manuscrito en esta edición. Los cambios posteriores seguirán siendo privados.',
  },
};
