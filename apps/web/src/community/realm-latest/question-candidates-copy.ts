import type { Locale } from '../../paraglide/runtime.js';

const en = {
  check: 'Check for related discussions',
  checking: 'Checking this Board…',
  heading: 'Related discussions with public replies',
  empty: 'No matches in the current Board window.',
  unavailable: 'Related discussions are unavailable.',
  continue: 'Continue writing',
};

export const questionCandidatesCopy: Record<Locale, typeof en> = {
  en,
  de: {
    check: 'Nach ähnlichen Diskussionen suchen',
    checking: 'Dieses Forum wird durchsucht…',
    heading: 'Ähnliche Diskussionen mit öffentlichen Antworten',
    empty: 'Keine Treffer auf der aktuellen Forumsseite.',
    unavailable: 'Ähnliche Diskussionen sind nicht verfügbar.',
    continue: 'Weiterschreiben',
  },
  es: {
    check: 'Buscar conversaciones relacionadas',
    checking: 'Buscando en este foro…',
    heading: 'Conversaciones relacionadas con respuestas públicas',
    empty: 'No hay coincidencias en la página actual del foro.',
    unavailable: 'Las conversaciones relacionadas no están disponibles.',
    continue: 'Seguir escribiendo',
  },
  fr: {
    check: 'Chercher des discussions similaires',
    checking: 'Recherche dans ce forum…',
    heading: 'Discussions similaires avec des réponses publiques',
    empty: 'Aucun résultat sur la page actuelle du forum.',
    unavailable: 'Les discussions similaires sont indisponibles.',
    continue: 'Continuer à écrire',
  },
  ja: {
    check: '関連するスレッドを確認',
    checking: 'この掲示板を確認しています…',
    heading: '公開返信がある関連スレッド',
    empty: '掲示板の現在のページに一致するスレッドはありません。',
    unavailable: '関連スレッドを表示できません。',
    continue: '執筆を続ける',
  },
  ko: {
    check: '관련 토론 확인',
    checking: '이 게시판을 확인하는 중…',
    heading: '공개 답글이 있는 관련 토론',
    empty: '현재 게시판 페이지에 일치하는 토론이 없습니다.',
    unavailable: '관련 토론을 표시할 수 없습니다.',
    continue: '계속 작성',
  },
  'zh-Hans': {
    check: '查找相关讨论',
    checking: '正在查找本讨论板…',
    heading: '有公开回复的相关讨论',
    empty: '讨论板当前页面没有匹配的讨论。',
    unavailable: '无法获取相关讨论。',
    continue: '继续撰写',
  },
  'zh-Hant': {
    check: '尋找相關討論',
    checking: '正在尋找本討論板…',
    heading: '有公開回覆的相關討論',
    empty: '討論板目前頁面沒有符合的討論。',
    unavailable: '無法取得相關討論。',
    continue: '繼續撰寫',
  },
};
