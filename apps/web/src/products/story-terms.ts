import type { Locale } from '../paraglide/runtime.js';

// Match the reader’s question even when it does not contain the entry name.
export const storyTerms = {
  en: {
    find: 'endings romance criteria shortlist preferences spoilers',
    routes: 'walkthrough visual novel choices prerequisites branches game',
    plan: 'reading order after anime manga catch-up chapters guide editions character trail JSON',
  },
  'zh-Hant': {
    find: '偏好 喜好 戀愛 後宮 結局 篩選 條件 劇透 完結',
    routes: '視覺小說 遊戲 攻略 選項 分支 前置條件',
    plan: '閱讀順序 動畫 原作 漫畫 補讀 章節 版本 角色 出場 回顧 JSON',
  },
  'zh-Hans': {
    find: '偏好 喜好 恋爱 后宫 结局 筛选 条件 剧透 完结',
    routes: '视觉小说 游戏 攻略 选项 分支 前置条件',
    plan: '阅读顺序 动画 原作 漫画 补读 章节 版本 角色 出场 回顾 JSON',
  },
  ja: {
    find: '結末 恋愛 ハーレム 条件 好み ネタバレ 完結',
    routes: '攻略 ノベルゲーム 選択肢 分岐 条件',
    plan: '読む順番 アニメの続き 原作 漫画 章 登場人物 振り返り JSON',
  },
  ko: {
    find: '결말 연애 취향 조건 스포일러 완결',
    routes: '공략 비주얼 노벨 게임 선택지 분기 조건',
    plan: '읽는 순서 애니 원작 만화 챕터 판본 등장인물 요약 JSON',
  },
  de: {
    find: 'Ende Romanze Kriterien Vorlieben Spoiler abgeschlossen',
    routes: 'Lösung Spiel Entscheidungen Voraussetzungen Verzweigungen',
    plan: 'Lesereihenfolge Anime Manga Kapitel Ausgabe Figuren Rückblick JSON',
  },
  fr: {
    find: 'fin romance critères préférences divulgâcheur terminée',
    routes: 'guide jeu roman visuel choix prérequis branches',
    plan: 'ordre de lecture animé manga chapitre édition personnage récapitulatif JSON',
  },
  es: {
    find: 'final romance criterios preferencias spoilers terminada',
    routes: 'guía juego novela visual opciones requisitos ramas',
    plan: 'orden de lectura anime manga capítulo edición personaje resumen JSON',
  },
} satisfies Record<Locale, Record<'find' | 'routes' | 'plan', string>>;
