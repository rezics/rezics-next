import type { Locale } from '../paraglide/runtime.js';

// Keep the familiar names together for starting a plan and opening a plan file.
export function readingPlanNames(locale: Locale) {
  if (locale === 'zh-Hans' || locale === 'zh-Hant')
    return '阅读计划 读书计划 看书计划 章节计划 閱讀計畫 閱讀計劃 讀書計畫 讀書計劃 看書計畫 看書計劃 章節計畫 章節計劃';
  if (locale === 'ja') return '読書計画';
  if (locale === 'fr') return 'plan de lecture';
  return '';
}

// Match the reader’s question even when it does not contain the entry name.
export const storyTerms = {
  en: {
    club: 'reading club book club bookclub buddy read readalong read along schedule calendar',
    year: 'annual reading stats statistics year in books recap wrapped',
    fic: 'annual statistics stats recap wrapped tracker reading log private notes rereads bookmarks fanfiction with friends',
    find: 'endings romance criteria shortlist preferences spoilers',
    routes: 'walkthrough visual novel choices prerequisites branches game',
    plan: 'make a reading plan create what to read reading order after anime manga catch-up pick chapters guide editions character trail',
  },
  'zh-Hant': {
    club: '讀書會 共讀 讀書小組 讀書俱樂部 共讀計畫 共讀行事曆',
    year: '年度閱讀報告 閱讀統計 閱讀回顧 年度總結',
    fic: '同人年報 同人年度報告 同人共讀 同人文閱讀紀錄 同人閱讀記錄 同人書架 私人筆記 重讀紀錄',
    find: '偏好 喜好 戀愛 後宮 結局 篩選 條件 劇透 完結',
    routes: '視覺小說 遊戲 攻略 選項 分支 前置條件',
    plan: '建立閱讀計畫 閱讀順序 章節順序 選章節 安排章節 動畫 原作 漫畫 補讀 版本 角色 出場 回顧',
  },
  'zh-Hans': {
    club: '读书会 共读 读书小组 读书俱乐部 共读计划 共读日历',
    year: '年度阅读报告 阅读统计 阅读回顾 年度总结',
    fic: '同人年报 同人年度报告 同人共读 同人文阅读记录 同人书架 同人私记 同人推文 私人笔记 重读记录',
    find: '偏好 喜好 恋爱 后宫 结局 筛选 条件 剧透 完结',
    routes: '视觉小说 游戏 攻略 选项 分支 前置条件',
    plan: '制定阅读计划 创建阅读计划 阅读顺序 章节顺序 选章节 安排章节 动画 原作 漫画 补读 版本 角色 出场 回顾',
  },
  ja: {
    club: '読書会 読書クラブ 一緒に読む 読書カレンダー',
    year: '年間読書記録 読書統計 一年の振り返り',
    fic: '二次創作年報 同人振り返り 仲間と読む二次創作 同人誌の読書記録 二次創作の本棚 非公開メモ 再読',
    find: '結末 恋愛 ハーレム 条件 好み ネタバレ 完結',
    routes: '攻略 ノベルゲーム 選択肢 分岐 条件',
    plan: '読む順番 アニメの続き 原作 漫画 章 登場人物 振り返り',
  },
  ko: {
    club: '독서 모임 독서모임 북클럽 함께 읽기 독서 일정',
    year: '연간 독서 통계 올해의 책 연말 결산',
    fic: '팬픽 연말결산 친구와 팬픽 읽기 팬픽 기록 팬픽 독서노트 비공개 메모',
    find: '결말 연애 취향 조건 스포일러 완결',
    routes: '공략 비주얼 노벨 게임 선택지 분기 조건',
    plan: '읽는 순서 애니 원작 만화 챕터 판본 등장인물 요약',
  },
  de: {
    club: 'Lesekreis Buchclub Leseclub Leserunde gemeinsam lesen Leseplan Termine',
    year: 'Lesestatistik Jahresrückblick Lesejahr',
    fic: 'Jahresrückblick Lesestatistik Fanfiction mit Freunden Lesetagebuch private Notizen',
    find: 'Ende Romanze Kriterien Vorlieben Spoiler abgeschlossen',
    routes: 'Lösung Spiel Entscheidungen Voraussetzungen Verzweigungen',
    plan: 'Lesereihenfolge Anime Manga Kapitel Ausgabe Figuren Rückblick',
  },
  fr: {
    club: 'club de lecture lecture commune calendrier lectures partagées',
    year: 'bilan de lecture annuel statistiques de lecture rétrospective',
    fic: 'bilan annuel fanfiction entre amis carnet de lecture notes privées',
    find: 'fin romance critères préférences divulgâcheur terminée',
    routes: 'guide jeu roman visuel choix prérequis branches',
    plan: 'ordre de lecture animé manga chapitre édition personnage récapitulatif',
  },
  es: {
    club: 'club de lectura lectura conjunta calendario de lecturas',
    year: 'resumen anual de lectura estadísticas libros del año',
    fic: 'resumen anual fanfiction con amigos diario de lectura notas privadas',
    find: 'final romance criterios preferencias spoilers terminada',
    routes: 'guía juego novela visual opciones requisitos ramas',
    plan: 'orden de lectura anime manga capítulo edición personaje resumen',
  },
} satisfies Record<Locale, Record<'club' | 'year' | 'fic' | 'find' | 'routes' | 'plan', string>>;

// Keep local search phrases next to the action they describe. These never become routes.
type Action = 'study' | 'copies' | 'loans' | 'journal' | 'tasks' | 'bibliography' | 'tiers';
const phrases: Record<Locale, Partial<Record<Action, string>>> = {
  en: {
    study: 'flashcards flash cards',
    copies: 'book inventory home library',
    loans: 'book lending',
    journal: 'weekly review',
    tasks: 'to-do list',
    tiers: 'tier list tierlist',
  },
  'zh-Hans': {
    study: '记忆卡片 复习记录',
    copies: '藏书管理 藏书清单',
    loans: '借书记录 借阅管理',
    journal: '周回顾 周复盘',
    tasks: '待办清单',
    bibliography: '参考文献列表',
    tiers: '梯度榜 Tier表',
  },
  'zh-Hant': {
    study: '記憶卡 複習紀錄',
    copies: '藏書管理 藏書清單',
    loans: '借書紀錄 借閱管理',
    journal: '每週回顧',
    tasks: '待辦清單',
    bibliography: '參考文獻清單',
    tiers: 'Tier表',
  },
  ja: {
    study: '暗記カード',
    copies: '蔵書管理',
    loans: '貸出管理',
    journal: '週次レビュー',
    tasks: 'やることリスト',
    bibliography: '参考文献リスト',
    tiers: 'Tier表',
  },
  ko: { study: '암기카드', copies: '장서 관리', journal: '주간 회고', tasks: '할 일 목록', tiers: '티어표' },
  de: { study: 'Karteikarten', copies: 'Bücherbestand', journal: 'Wochenrückblick', tasks: 'Aufgabenliste' },
  fr: { study: 'cartes mémoire', journal: 'revue hebdomadaire bilan hebdo', tasks: 'liste de tâches' },
  es: { study: 'tarjetas de memoria', journal: 'revisión semanal', tasks: 'lista de tareas' },
};

export function actionTerms(locale: Locale, action: Action) {
  return phrases[locale][action] ?? '';
}
