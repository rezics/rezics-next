import type { Locale } from '../paraglide/runtime.js';

/** Shared with the site Create menu without importing the manuscript editor's full vocabulary. */
export const creatorEntryCopy: Record<Locale, { newBook: string; newDiscussion: string; appendDiscussion: string }> = {
  en: {
    newBook: 'New book',
    newDiscussion: 'New discussion draft',
    appendDiscussion: 'Add a discussion draft as a chapter',
  },
  'zh-Hant': {
    newBook: '新增書籍',
    newDiscussion: '新增討論草稿',
    appendDiscussion: '將討論草稿新增為章節',
  },
  'zh-Hans': {
    newBook: '新建书籍',
    newDiscussion: '新建讨论草稿',
    appendDiscussion: '将讨论草稿添加为章节',
  },
  ja: {
    newBook: '新しい本',
    newDiscussion: '新しいディスカッションの下書き',
    appendDiscussion: 'ディスカッションの下書きを章として追加',
  },
  ko: {
    newBook: '새 책',
    newDiscussion: '새 토론 초안',
    appendDiscussion: '토론 초안을 장으로 추가',
  },
  de: {
    newBook: 'Neues Buch',
    newDiscussion: 'Neuer Diskussionsentwurf',
    appendDiscussion: 'Diskussionsentwurf als Kapitel hinzufügen',
  },
  fr: {
    newBook: 'Nouveau livre',
    newDiscussion: 'Nouveau brouillon de discussion',
    appendDiscussion: 'Ajouter un brouillon de discussion comme chapitre',
  },
  es: {
    newBook: 'Nuevo libro',
    newDiscussion: 'Nuevo borrador de debate',
    appendDiscussion: 'Añadir un borrador de debate como capítulo',
  },
};
