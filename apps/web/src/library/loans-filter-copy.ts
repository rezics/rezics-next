const messages = {
  en: {
    viewReceipt: 'View receipt',
    dueThrough: 'Due on or before',
    noMatches: 'No loans match these filters.',
    invalid: 'This filter link cannot be used. No loans were loaded.',
  },
  'zh-Hant': {
    viewReceipt: '查看回執',
    dueThrough: '最晚到期日',
    noMatches: '沒有符合這些條件的借閱紀錄。',
    invalid: '無法使用這個篩選連結，未載入任何借閱紀錄。',
  },
  'zh-Hans': {
    viewReceipt: '查看回执',
    dueThrough: '最晚到期日',
    noMatches: '没有符合这些条件的借阅记录。',
    invalid: '无法使用此筛选链接，未加载任何借阅记录。',
  },
  ja: {
    viewReceipt: '記録を確認',
    dueThrough: '返却期限（この日以前）',
    noMatches: '条件に一致する貸し借りはありません。',
    invalid: 'この絞り込みリンクは使えません。貸し借りの記録は読み込まれていません。',
  },
  ko: {
    viewReceipt: '처리 내역 보기',
    dueThrough: '이 날짜까지 반환 예정',
    noMatches: '이 조건에 맞는 대여 기록이 없습니다.',
    invalid: '이 필터 링크를 사용할 수 없습니다. 대여 기록을 불러오지 않았습니다.',
  },
  de: {
    viewReceipt: 'Beleg ansehen',
    dueThrough: 'Fällig bis einschließlich',
    noMatches: 'Keine Ausleihen entsprechen diesen Filtern.',
    invalid: 'Dieser Filterlink ist ungültig. Es wurden keine Ausleihen geladen.',
  },
  fr: {
    viewReceipt: 'Voir le reçu',
    dueThrough: 'Date de retour limite (incluse)',
    noMatches: 'Aucun prêt ni emprunt ne correspond à ces filtres.',
    invalid: 'Ce lien de filtrage est inutilisable. Aucun prêt ni emprunt n’a été chargé.',
  },
  es: {
    viewReceipt: 'Ver comprobante',
    dueThrough: 'Vence en esta fecha o antes',
    noMatches: 'Ningún préstamo coincide con estos filtros.',
    invalid: 'No se puede usar este enlace de filtros. No se cargó ningún préstamo.',
  },
};

export function loansFilterCopy(locale: string) {
  return Object.hasOwn(messages, locale) ? messages[locale as keyof typeof messages] : messages.en;
}
