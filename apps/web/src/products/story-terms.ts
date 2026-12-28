import type { Locale } from '../paraglide/runtime.js';

// Match the reader’s question even when it does not contain the entry name.
export const storyTerms = {
  en: {
    club: 'reading club book club bookclub buddy read readalong read along schedule calendar',
    year: 'annual reading stats statistics year in books recap wrapped',
    fic: 'annual statistics stats recap wrapped',
    find: 'endings romance criteria shortlist preferences spoilers',
    routes: 'walkthrough visual novel choices prerequisites branches game',
    plan: 'reading order after anime manga catch-up chapters guide editions character trail JSON',
  },
  'zh-Hant': {
    club: '讀書會 共讀 讀書小組 讀書俱樂部 共讀計畫 共讀行事曆',
    year: '年度閱讀報告 閱讀統計 閱讀回顧 年度總結',
    fic: '同人年報 同人年度報告',
    find: '偏好 喜好 戀愛 後宮 結局 篩選 條件 劇透 完結',
    routes: '視覺小說 遊戲 攻略 選項 分支 前置條件',
    plan: '閱讀順序 動畫 原作 漫畫 補讀 章節 版本 角色 出場 回顧 JSON',
  },
  'zh-Hans': {
    club: '读书会 共读 读书小组 读书俱乐部 共读计划 共读日历',
    year: '年度阅读报告 阅读统计 阅读回顾 年度总结',
    fic: '同人年报 同人年度报告',
    find: '偏好 喜好 恋爱 后宫 结局 筛选 条件 剧透 完结',
    routes: '视觉小说 游戏 攻略 选项 分支 前置条件',
    plan: '阅读顺序 动画 原作 漫画 补读 章节 版本 角色 出场 回顾 JSON',
  },
  ja: {
    club: '読書会 読書クラブ 一緒に読む 読書カレンダー',
    year: '年間読書記録 読書統計 一年の振り返り',
    fic: '二次創作年報 同人振り返り',
    find: '結末 恋愛 ハーレム 条件 好み ネタバレ 完結',
    routes: '攻略 ノベルゲーム 選択肢 分岐 条件',
    plan: '読む順番 アニメの続き 原作 漫画 章 登場人物 振り返り JSON',
  },
  ko: {
    club: '독서 모임 독서모임 북클럽 함께 읽기 독서 일정',
    year: '연간 독서 통계 올해의 책 연말 결산',
    fic: '팬픽 연말결산',
    find: '결말 연애 취향 조건 스포일러 완결',
    routes: '공략 비주얼 노벨 게임 선택지 분기 조건',
    plan: '읽는 순서 애니 원작 만화 챕터 판본 등장인물 요약 JSON',
  },
  de: {
    club: 'Lesekreis Buchclub Leseclub Leserunde gemeinsam lesen Leseplan Termine',
    year: 'Lesestatistik Jahresrückblick Lesejahr',
    fic: 'Jahresrückblick Lesestatistik',
    find: 'Ende Romanze Kriterien Vorlieben Spoiler abgeschlossen',
    routes: 'Lösung Spiel Entscheidungen Voraussetzungen Verzweigungen',
    plan: 'Lesereihenfolge Anime Manga Kapitel Ausgabe Figuren Rückblick JSON',
  },
  fr: {
    club: 'club de lecture lecture commune calendrier lectures partagées',
    year: 'bilan de lecture annuel statistiques de lecture rétrospective',
    fic: 'bilan annuel',
    find: 'fin romance critères préférences divulgâcheur terminée',
    routes: 'guide jeu roman visuel choix prérequis branches',
    plan: 'ordre de lecture animé manga chapitre édition personnage récapitulatif JSON',
  },
  es: {
    club: 'club de lectura lectura conjunta calendario de lecturas',
    year: 'resumen anual de lectura estadísticas libros del año',
    fic: 'resumen anual',
    find: 'final romance criterios preferencias spoilers terminada',
    routes: 'guía juego novela visual opciones requisitos ramas',
    plan: 'orden de lectura anime manga capítulo edición personaje resumen JSON',
  },
} satisfies Record<Locale, Record<'club' | 'year' | 'fic' | 'find' | 'routes' | 'plan', string>>;
