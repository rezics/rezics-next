const en = {
  hint: 'Type to search.',
  searching: 'Searching…',
  empty: 'Nothing matches “{query}”.',
  failed: 'The search failed.',
  retry: 'Try again',
  remove: 'Remove {title}',
  selected: 'Selected',
  reference: { copy: 'Copy full ID', copied: 'Copied', failed: 'Copy failed. Select the ID to copy it manually.' },
};

export type EntityPickerMessages = typeof en;

/** The words the picker says itself; subject titles and type labels arrive already in the reader's language. */
export const entityPickerMessages: Record<
  'en' | 'zh-Hant' | 'zh-Hans' | 'ja' | 'ko' | 'de' | 'fr' | 'es',
  EntityPickerMessages
> = {
  en,
  'zh-Hant': {
    hint: '輸入文字以搜尋。',
    searching: '搜尋中…',
    empty: '沒有符合「{query}」的結果。',
    failed: '搜尋失敗。',
    retry: '重試',
    remove: '移除{title}',
    selected: '已選取',
    reference: { copy: '複製完整 ID', copied: '已複製', failed: '複製失敗，請選取下方的 ID 手動複製。' },
  },
  'zh-Hans': {
    hint: '输入文字以搜索。',
    searching: '搜索中…',
    empty: '没有符合“{query}”的结果。',
    failed: '搜索失败。',
    retry: '重试',
    remove: '移除{title}',
    selected: '已选择',
    reference: { copy: '复制完整 ID', copied: '已复制', failed: '复制失败，请选中下方的 ID 手动复制。' },
  },
  ja: {
    hint: '文字を入力して検索します。',
    searching: '検索中…',
    empty: '「{query}」に一致する結果はありません。',
    failed: '検索に失敗しました。',
    retry: '再試行',
    remove: '{title}を削除',
    selected: '選択済み',
    reference: {
      copy: 'ID をすべてコピー',
      copied: 'コピーしました',
      failed: 'コピーできませんでした。下の ID を選択してコピーしてください。',
    },
  },
  ko: {
    hint: '검색어를 입력하세요.',
    searching: '검색 중…',
    empty: '“{query}”와(과) 일치하는 결과가 없습니다.',
    failed: '검색하지 못했습니다.',
    retry: '다시 시도',
    remove: '{title} 삭제',
    selected: '선택됨',
    reference: {
      copy: '전체 ID 복사',
      copied: '복사됨',
      failed: '복사하지 못했습니다. 아래 ID를 선택해 직접 복사하세요.',
    },
  },
  de: {
    hint: 'Zum Suchen tippen.',
    searching: 'Suche läuft…',
    empty: 'Nichts passt zu „{query}“.',
    failed: 'Die Suche ist fehlgeschlagen.',
    retry: 'Erneut versuchen',
    remove: '{title} entfernen',
    selected: 'Ausgewählt',
    reference: {
      copy: 'Vollständige ID kopieren',
      copied: 'Kopiert',
      failed: 'Kopieren fehlgeschlagen. Wähle die ID aus, um sie manuell zu kopieren.',
    },
  },
  fr: {
    hint: 'Saisissez du texte pour chercher.',
    searching: 'Recherche en cours…',
    empty: 'Aucun résultat pour « {query} ».',
    failed: 'La recherche a échoué.',
    retry: 'Réessayer',
    remove: 'Retirer {title}',
    selected: 'Sélection',
    reference: {
      copy: 'Copier l’identifiant complet',
      copied: 'Copié',
      failed: 'Échec de la copie. Sélectionnez l’identifiant pour le copier manuellement.',
    },
  },
  es: {
    hint: 'Escribe para buscar.',
    searching: 'Buscando…',
    empty: 'Nada coincide con «{query}».',
    failed: 'La búsqueda ha fallado.',
    retry: 'Reintentar',
    remove: 'Quitar {title}',
    selected: 'Seleccionados',
    reference: {
      copy: 'Copiar ID completo',
      copied: 'Copiado',
      failed: 'No se pudo copiar. Selecciona el ID para copiarlo manualmente.',
    },
  },
};
