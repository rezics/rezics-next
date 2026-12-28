import type { Locale } from '../paraglide/runtime.js';
import type { ResolvedNotice } from './inbox-decode';

export function readableWatchReply(notice: ResolvedNotice) {
  const open = notice.actions?.open;
  return (
    notice.kind === 'thread_watch' &&
    notice.unread &&
    !notice.unavailable &&
    !!notice.href &&
    notice.target?.state === 'available' &&
    open?.kind === 'thread_post' &&
    open.threadId === notice.threadId &&
    open.postId === notice.postId &&
    open.threadId === notice.target.threadId &&
    open.postId === notice.target.postId
  );
}

const en = {
  filter: 'Watched replies',
  start: 'Open first unread reply',
  next: 'Open next reply',
  skip: 'Next discussion',
  help: 'Replies delivered through discussion watches. The Inbox count includes all notifications.',
  empty: 'No replies from discussion watches.',
  caughtUp: 'No unread replies from discussion watches.',
};
export const watchedReplies: Record<Locale, typeof en> = {
  en,
  de: {
    filter: 'Antworten in beobachteten Themen',
    start: 'Erste ungelesene Antwort öffnen',
    next: 'Nächste Antwort öffnen',
    skip: 'Nächste Diskussion',
    help: 'Antworten aus beobachteten Diskussionen. Die Zahl im Posteingang umfasst alle Benachrichtigungen.',
    empty: 'Keine Antworten aus beobachteten Diskussionen.',
    caughtUp: 'Keine ungelesenen Antworten aus beobachteten Diskussionen.',
  },
  es: {
    filter: 'Respuestas en hilos seguidos',
    start: 'Abrir primera respuesta sin leer',
    next: 'Abrir siguiente respuesta',
    skip: 'Siguiente conversación',
    help: 'Respuestas recibidas por seguir conversaciones. El contador de la bandeja incluye todas las notificaciones.',
    empty: 'No hay respuestas de conversaciones en seguimiento.',
    caughtUp: 'No hay respuestas sin leer de conversaciones en seguimiento.',
  },
  fr: {
    filter: 'Réponses suivies',
    start: 'Ouvrir la première réponse non lue',
    next: 'Ouvrir la réponse suivante',
    skip: 'Discussion suivante',
    help: 'Réponses reçues via le suivi de discussions. Le compteur de la boîte de réception inclut toutes les notifications.',
    empty: 'Aucune réponse reçue via le suivi de discussions.',
    caughtUp: 'Aucune réponse non lue reçue via le suivi de discussions.',
  },
  ja: {
    filter: 'ウォッチ中の返信',
    start: '最初の未読の返信を開く',
    next: '次の返信を開く',
    skip: '次のディスカッション',
    help: 'ディスカッションのウォッチで届いた返信です。受信箱の件数にはすべての通知が含まれます。',
    empty: 'ウォッチで届いた返信はありません。',
    caughtUp: 'ウォッチで届いた未読の返信はありません。',
  },
  ko: {
    filter: '구독한 토론의 답글',
    start: '첫 번째 안 읽은 답글 열기',
    next: '다음 답글 열기',
    skip: '다음 토론',
    help: '토론을 구독해서 받은 답글입니다. 받은편지함의 숫자에는 모든 알림이 포함됩니다.',
    empty: '토론 구독으로 받은 답글이 없습니다.',
    caughtUp: '토론 구독으로 받은 답글 중 읽지 않은 답글이 없습니다.',
  },
  'zh-Hans': {
    filter: '关注讨论的回复',
    start: '打开第一条未读回复',
    next: '打开下一条回复',
    skip: '下一个讨论',
    help: '这里显示因关注讨论而收到的回复。收件箱计数涵盖所有通知。',
    empty: '还没有因关注讨论而收到的回复。',
    caughtUp: '没有因关注讨论而收到的未读回复。',
  },
  'zh-Hant': {
    filter: '追蹤討論的回覆',
    start: '開啟第一則未讀回覆',
    next: '開啟下一則回覆',
    skip: '下一個討論',
    help: '這裡顯示因追蹤討論而收到的回覆。收件匣計數包含所有通知。',
    empty: '尚未收到追蹤討論的回覆。',
    caughtUp: '追蹤討論的回覆中沒有未讀項目。',
  },
};
