const messages = {
  en: {
    voidLoan: 'Void loan record',
    confirmVoid: 'Confirm void',
    explanation: 'This releases the copy and keeps the original loan record in History.',
    voided: 'Voided',
    voidedOn: 'Voided on',
    historyEmpty: 'You have no returned or voided loans.',
  },
  'zh-Hant': {
    voidLoan: '撤銷借還紀錄',
    confirmVoid: '確認撤銷',
    explanation: '撤銷後，這份複本不再列為借入或借出。原始紀錄仍會保留在歷史中。',
    voided: '已撤銷',
    voidedOn: '撤銷日期',
    historyEmpty: '沒有已歸還或已撤銷的借還紀錄。',
  },
  'zh-Hans': {
    voidLoan: '撤销借还记录',
    confirmVoid: '确认撤销',
    explanation: '撤销后，这份复本不再列为借入或借出。原始记录仍会保留在历史中。',
    voided: '已撤销',
    voidedOn: '撤销日期',
    historyEmpty: '没有已归还或已撤销的借还记录。',
  },
  ja: {
    voidLoan: '貸し借りの記録を取り消す',
    confirmVoid: '取り消しを確定',
    explanation: 'この本の貸し借りを解除し、元の記録は履歴に残します。',
    voided: '取り消し済み',
    voidedOn: '取り消し日',
    historyEmpty: '返却済みまたは取り消し済みの記録はありません。',
  },
  ko: {
    voidLoan: '대여 기록 취소',
    confirmVoid: '취소 확정',
    explanation: '이 소장본의 대여 상태를 해제하고 원래 기록은 내역에 보관합니다.',
    voided: '취소됨',
    voidedOn: '취소일',
    historyEmpty: '반납하거나 취소한 대여 기록이 없습니다.',
  },
  de: {
    voidLoan: 'Ausleiheintrag stornieren',
    confirmVoid: 'Stornierung bestätigen',
    explanation: 'Das Exemplar wird freigegeben. Der ursprüngliche Eintrag bleibt im Verlauf erhalten.',
    voided: 'Storniert',
    voidedOn: 'Storniert am',
    historyEmpty: 'Sie haben keine zurückgegebenen oder stornierten Ausleihen.',
  },
  fr: {
    voidLoan: 'Annuler l’enregistrement du prêt',
    confirmVoid: 'Confirmer l’annulation',
    explanation: 'L’exemplaire sera libéré et l’enregistrement d’origine restera dans l’historique.',
    voided: 'Annulé',
    voidedOn: 'Date d’annulation',
    historyEmpty: 'Vous n’avez aucun prêt ni emprunt retourné ou annulé.',
  },
  es: {
    voidLoan: 'Anular el registro del préstamo',
    confirmVoid: 'Confirmar anulación',
    explanation: 'El ejemplar quedará disponible y el registro original se conservará en el historial.',
    voided: 'Anulado',
    voidedOn: 'Fecha de anulación',
    historyEmpty: 'No tienes préstamos devueltos ni anulados.',
  },
};

export function loanVoidCopy(locale: string) {
  return Object.hasOwn(messages, locale) ? messages[locale as keyof typeof messages] : messages.en;
}
