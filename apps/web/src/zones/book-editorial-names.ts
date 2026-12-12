import type { BookEditorialSection, ZoneLanguage } from '@rezics/composition';

export const bookEditorialNames: Record<ZoneLanguage, Record<BookEditorialSection, string>> = {
  en: { featured: 'Featured works', daily: 'Daily pick', themed: 'Themed lists', guide: 'Reading guide' },
  'zh-Hant': { featured: '精選作品', daily: '每日一書', themed: '主題書單', guide: '閱讀指南' },
  'zh-Hans': { featured: '精选作品', daily: '每日一书', themed: '主题书单', guide: '阅读指南' },
  ja: { featured: '注目の作品', daily: '今日の一冊', themed: 'テーマ別リスト', guide: '読書ガイド' },
  ko: { featured: '추천 작품', daily: '오늘의 책', themed: '주제별 목록', guide: '독서 안내' },
  de: { featured: 'Empfohlene Werke', daily: 'Buch des Tages', themed: 'Themenlisten', guide: 'Leseführer' },
  fr: { featured: 'Œuvres à la une', daily: 'Livre du jour', themed: 'Listes thématiques', guide: 'Guide de lecture' },
  es: { featured: 'Obras destacadas', daily: 'Libro del día', themed: 'Listas temáticas', guide: 'Guía de lectura' },
};
