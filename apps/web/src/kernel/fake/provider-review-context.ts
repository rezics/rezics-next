export function bookEditors() {
  return {
    id: '019a1b2c-3d4e-7000-8000-001000000001',
    kind: 'community' as const,
    labels: {
      en: 'Book editors',
      de: 'Buchredaktion',
      fr: 'Équipe livres',
      es: 'Edición de libros',
      ja: '書籍編集部',
      ko: '도서 편집부',
      'zh-Hans': '图书编辑组',
      'zh-Hant': '圖書編輯組',
    },
    state: 'active' as 'active' | 'deleted',
    deletedAt: null,
    purgeAfter: null,
  };
}
