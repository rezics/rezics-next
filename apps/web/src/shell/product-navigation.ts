import { productForPathname, type ProductId } from '../product-entry-config';
import type { Locale } from '../paraglide/runtime.js';
import { navigationPathname, type NavigationContext } from './navigation';

export { productIds, productPaths, type ProductId } from '../product-entry-config';
export const productsPath = '/products';

/** Use the same unprefixed path as the entry boundary, even on the primary site. */
export function productForPath(visit: NavigationContext): ProductId | undefined {
  return productForPathname(navigationPathname(visit));
}

type ProductLabel = ProductId | 'products' | 'allProducts';
const names: Record<Locale, Record<ProductLabel, string>> = {
  en: {
    products: 'Products',
    allProducts: 'All products',
    notes: 'Notes',
    studio: 'Studio',
    dialogue: 'Dialogue',
    worlds: 'Worlds',
    lists: 'Lists',
    compare: 'Compare',
    cite: 'Cite',
    rank: 'Rank',
    research: 'Research',
  },
  'zh-Hant': {
    products: '產品',
    allProducts: '所有產品',
    notes: '筆記',
    studio: 'Studio',
    dialogue: '對話',
    worlds: '世界',
    lists: '清單',
    compare: '比較',
    cite: '引用',
    rank: '排行',
    research: '研究',
  },
  'zh-Hans': {
    products: '产品',
    allProducts: '全部产品',
    notes: '笔记',
    studio: 'Studio',
    dialogue: '对话',
    worlds: '世界',
    lists: '清单',
    compare: '比较',
    cite: '引用',
    rank: '排行',
    research: '研究',
  },
  ja: {
    products: 'プロダクト',
    allProducts: 'すべてのプロダクト',
    notes: 'ノート',
    studio: 'Studio',
    dialogue: '対話',
    worlds: '世界',
    lists: 'リスト',
    compare: '比較',
    cite: '引用',
    rank: 'ランキング',
    research: 'リサーチ',
  },
  ko: {
    products: '제품',
    allProducts: '모든 제품',
    notes: '노트',
    studio: 'Studio',
    dialogue: '대화',
    worlds: '세계',
    lists: '목록',
    compare: '비교',
    cite: '인용',
    rank: '순위',
    research: '연구',
  },
  de: {
    products: 'Produkte',
    allProducts: 'Alle Produkte',
    notes: 'Notizen',
    studio: 'Studio',
    dialogue: 'Dialog',
    worlds: 'Welten',
    lists: 'Listen',
    compare: 'Vergleichen',
    cite: 'Zitieren',
    rank: 'Ranglisten',
    research: 'Forschung',
  },
  fr: {
    products: 'Produits',
    allProducts: 'Tous les produits',
    notes: 'Notes',
    studio: 'Studio',
    dialogue: 'Dialogue',
    worlds: 'Mondes',
    lists: 'Listes',
    compare: 'Comparer',
    cite: 'Citer',
    rank: 'Classement',
    research: 'Recherche',
  },
  es: {
    products: 'Productos',
    allProducts: 'Todos los productos',
    notes: 'Notas',
    studio: 'Studio',
    dialogue: 'Diálogo',
    worlds: 'Mundos',
    lists: 'Listas',
    compare: 'Comparar',
    cite: 'Citar',
    rank: 'Clasificación',
    research: 'Investigación',
  },
};

export function productName(product: ProductLabel, locale: Locale) {
  return names[locale][product];
}

/** Shortcuts start a fresh task. They never carry the current document or selection. */
export const relatedProducts = {
  notes: ['research', 'cite'],
  studio: ['worlds', 'dialogue'],
  dialogue: ['studio', 'cite'],
  worlds: ['studio', 'notes'],
  lists: ['compare', 'rank'],
  compare: ['lists', 'cite'],
  cite: ['research', 'notes'],
  rank: ['lists', 'compare'],
  research: ['notes', 'cite'],
} as const satisfies Record<ProductId, readonly ProductId[]>;
