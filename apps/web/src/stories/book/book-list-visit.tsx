import { useCallback, type ComponentProps } from 'react';
import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { selectBookListReview, type BookListScenario } from '../../kernel/fake/a-collection-review';
import {
  classicCatalogueBooks,
  reviewBooks,
  reviewId,
  type ReviewItem,
} from '../../kernel/fixtures/collection-showcase';
import { PageStory } from '../page';

const themes = { id: reviewId(7600), label: 'Story themes' };
function topic(number: number, label: string, simplified: string, traditional: string) {
  return { id: reviewId(number), label, labels: { 'zh-Hans': simplified, 'zh-Hant': traditional }, scheme: themes };
}
const coast = topic(7601, 'Coast', '海岸', '海岸');
const archives = topic(7602, 'Archives', '档案', '檔案');
const letters = topic(7603, 'Letters', '书信', '書信');
const journeys = topic(7604, 'Journeys', '旅途', '旅途');
const crafts = topic(7605, 'Crafts', '手作', '手作');
const mystery = topic(7606, 'Mystery', '悬疑', '懸疑');
const family = topic(7607, 'Family', '家庭', '家庭');
const trains = topic(7608, 'Railways', '铁路', '鐵路');

// Keep the same publication, links and facts when a reader opens the full synopsis.
const readingBooks: ReviewItem[] = [
  {
    ...reviewBooks[0]!,
    descriptions: {
      'zh-Hans': '港口每年都会消失一条街。制图学徒沿着旧海图寻找失踪的父亲，却发现只有被画进地图的地方才能留到明天。',
      'zh-Hant': '港口每年都會消失一條街。製圖學徒沿著舊海圖尋找失蹤的父親，卻發現只有被畫進地圖的地方才能留到明天。',
    },
    characters: 710400,
    keywords: [coast, archives, mystery],
  },
  {
    ...reviewBooks[1]!,
    labels: { ...reviewBooks[1]!.labels, 'zh-Hans': '雨中的花园', 'zh-Hant': '雨中的花園' },
    descriptions: {
      'zh-Hans': '两姐妹循着母亲的旧信，找到了废弃车站后的一座花园。',
      'zh-Hant': '兩姊妹循著母親的舊信，找到了廢棄車站後的一座花園。',
    },
    characters: 168000,
    keywords: [letters, archives, family],
  },
  {
    ...reviewBooks[2]!,
    labels: { ...reviewBooks[2]!.labels, 'zh-Hans': '开往内海的夜车', 'zh-Hant': '開往內海的夜車' },
    description:
      'Seven passengers take the last train to the Inland Sea. When it pulls out of the tunnel, the clock in their carriage is seventeen minutes slow. Each remembers a different coastline from the summer they spent together. Only the lighthouse appears on all seven maps. By morning someone will have to decide where the train should stop.',
    descriptions: {
      'zh-Hans':
        '七名乘客登上了开往内海的最后一班夜车。列车穿过隧道时，车厢里的钟突然慢了十七分钟。乘务员挨个问起十年前的那个夏天，七个人画出了七张完全不同的海岸线。只有一处细节，连最沉默的男孩也没有画错。他把七张纸叠在一起，指了指窗外。那座没在时刻表上出现过的灯塔，正一闪一闪地亮着。',
      'zh-Hant':
        '七名乘客登上了開往內海的最後一班夜車。列車穿過隧道時，車廂裡的鐘突然慢了十七分鐘。列車長逐一問起十年前的那個夏天，七個人畫出了七張完全不同的海岸線。只有一處細節，連最沉默的男孩也沒有畫錯。他把七張紙疊在一起，指了指窗外。那座沒在時刻表上出現過的燈塔，正一閃一閃地亮著。',
    },
    characters: 200000,
    keywords: [journeys, trains, mystery],
  },
  {
    ...reviewBooks[5]!,
    labels: { ...reviewBooks[5]!.labels, 'zh-Hans': '最后一座灯塔', 'zh-Hant': '最後一座燈塔' },
    descriptions: { 'zh-Hans': '退潮时，守塔人捡到一封明天的信。', 'zh-Hant': '退潮時，守塔人撿到一封明天的信。' },
    characters: 99999,
    keywords: [],
  },
  {
    ...reviewBooks[3]!,
    labels: { ...reviewBooks[3]!.labels, 'zh-Hans': '小小修理铺', 'zh-Hant': '小小修理舖' },
    descriptions: {
      'zh-Hans': '老街上的修理铺只收别人舍不得扔掉的东西。',
      'zh-Hant': '老街上的修理舖只收別人捨不得丟掉的東西。',
    },
    characters: 500000,
    keywords: [crafts],
  },
  {
    ...reviewBooks[6]!,
    labels: { ...reviewBooks[6]!.labels, 'zh-Hans': '最后一次潮汐之外的来信', 'zh-Hant': '最後一次潮汐之外的來信' },
    descriptions: {
      'zh-Hans': '小镇的邮局即将停业。三代人从一摞无人认领的信件里，拼出家族姓氏的来历。',
      'zh-Hant': '小鎮的郵局即將停業。三代人從一疊無人認領的信件裡，拼出家族姓氏的來歷。',
    },
    characters: 1000000,
    keywords: [archives, letters],
  },
];

// Only the invented titles carry measurements. The classics have no recorded character counts.
export const browseBooks = { catalogue: [...classicCatalogueBooks, ...readingBooks] };
export const searchBooks = { catalogue: [...readingBooks, ...classicCatalogueBooks] };

const lighthouse = readingBooks[3]!;
const printing = {
  type: 'bf:Instance',
  labels: lighthouse.labels,
  year: 2017,
  creator: lighthouse.creator!,
  exampleOfWork: { id: lighthouse.id, labels: lighthouse.labels },
} as const;
export const lighthouseEditions: ReviewItem[] = [
  {
    ...printing,
    id: reviewId(7651),
    color: '#914825',
    language: 'zh-Hans',
    translator: { id: reviewId(7653), label: 'Lin Lan', labels: { 'zh-Hans': '林岚', 'zh-Hant': '林嵐' } },
    publisher: {
      id: reviewId(7655),
      label: 'Blue Coast Press',
      labels: { 'zh-Hans': '蓝岸出版社', 'zh-Hant': '藍岸出版社' },
    },
    format: { id: reviewId(7657), labels: { en: 'Paperback', 'zh-Hans': '平装', 'zh-Hant': '平裝' } },
    description: 'Simplified Chinese edition with a hand-drawn map of the coast.',
    descriptions: {
      'zh-Hans': '简体中文版，附作者手绘的海岸路线图。',
      'zh-Hant': '簡體中文版，附作者手繪的海岸路線圖。',
    },
  },
  {
    ...printing,
    id: reviewId(7652),
    color: lighthouse.color,
    art: 106,
    language: 'zh-Hant',
    translator: { id: reviewId(7654), label: 'Cheng Zhi', labels: { 'zh-Hans': '程知', 'zh-Hant': '程知' } },
    publisher: { id: reviewId(7656), label: 'Autumn Tide', labels: { 'zh-Hans': '秋潮出版', 'zh-Hant': '秋潮出版' } },
    format: { id: reviewId(7658), labels: { en: 'Hardcover', 'zh-Hans': '精装', 'zh-Hant': '精裝' } },
    description: 'Includes a translator’s afterword and twelve letters left out of the first edition.',
    descriptions: {
      'zh-Hans': '附译者后记及十二封未收入初版的书信。',
      'zh-Hant': '附譯者後記及十二封未收入初版的書信。',
    },
  },
];
export const translationCatalogue = { catalogue: [...lighthouseEditions, lighthouse] };

/** The actual entry, Search, Subject and Library routes share one router for the whole visit. */
export function BookListVisit({
  path = '/books?view=catalogue',
  scenario = 'ready',
  ...visit
}: Pick<ComponentProps<typeof PageStory>, 'onReady'> & {
  path?: string;
  scenario?: BookListScenario;
}) {
  const prepareFixture = useCallback(() => {
    const release = prepareStoryServerRequests();
    selectBookListReview(scenario);
    return () => {
      selectBookListReview(undefined, false);
      release();
    };
  }, [scenario]);
  return <PageStory {...visit} previewNewTabs path={path} prepareFixture={prepareFixture} />;
}
