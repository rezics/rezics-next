import type { Locale } from '../paraglide/runtime.js';

// A local copy may have come from another device even after sync is disabled.
export const issueMarkHints: Record<Locale, { order: string; changed: string; star: string; saved: string }> = {
  en: {
    star: 'Star for later',
    saved: 'Most recently starred first. Marking a post read keeps its star.',
    order: 'Oldest first. Marking a post read leaves your saved place unchanged.',
    changed: 'Edits since you marked these posts read. Posts marked without a version stay in Read.',
  },
  de: {
    star: 'Für später markieren',
    saved: 'Zuletzt markierte Beiträge zuerst. Gelesene Beiträge behalten ihren Stern.',
    order: 'Älteste zuerst. Als gelesen markieren ändert dein Lesezeichen nicht.',
    changed: 'Seit dem Markieren als gelesen bearbeitet. Beiträge ohne gespeicherte Version bleiben unter „Gelesen“.',
  },
  es: {
    star: 'Destacar para después',
    saved: 'Los últimos destacados aparecen primero. Marcar un artículo como leído no quita su estrella.',
    order: 'Los más antiguos primero. Marcar un artículo como leído no cambia tu punto de lectura.',
    changed:
      'Ediciones desde que marcaste estos artículos como leídos. Los que no tienen versión guardada siguen en Leídos.',
  },
  fr: {
    star: 'Ajouter aux favoris',
    saved: 'Les derniers favoris apparaissent en premier. Un article lu reste dans vos favoris.',
    order: 'Les plus anciens en premier. Marquer un article comme lu ne déplace pas votre signet.',
    changed: 'Modifications depuis le marquage comme lu. Les articles sans version enregistrée restent dans Lus.',
  },
  ja: {
    star: '後で読むためにスターを付ける',
    saved: '最近スターを付けた順です。既読にしてもスターは残ります。',
    order: '古い順に表示します。既読にしてもしおりの位置は変わりません。',
    changed: '既読にした後に編集された投稿です。版の記録がない投稿は「既読」に残ります。',
  },
  ko: {
    star: '나중에 읽도록 별표 표시',
    saved: '최근에 별표를 표시한 순서입니다. 읽음으로 표시해도 별표는 유지됩니다.',
    order: '오래된 글부터 표시합니다. 읽음으로 표시해도 책갈피 위치는 바뀌지 않습니다.',
    changed: '읽음으로 표시한 후 수정된 글입니다. 버전 기록이 없는 글은 읽음에 남습니다.',
  },
  'zh-Hans': {
    star: '加星以便稍后阅读',
    saved: '最近加星的帖子排在前面。标为已读不会移除星标。',
    order: '从最早的帖子开始。标为已读不会改变已保存的阅读位置。',
    changed: '标为已读后又被编辑的帖子。没有版本记录的帖子仍在“已读”中。',
  },
  'zh-Hant': {
    star: '加星號以便稍後閱讀',
    saved: '最近加星號的貼文排在前面。標為已讀不會移除星號。',
    order: '從最早的貼文開始。標為已讀不會變更已儲存的閱讀位置。',
    changed: '標為已讀後又被編輯的貼文。沒有版本記錄的貼文仍在「已讀」中。',
  },
};
