import { matches } from './component-choices.ts';

// Link to a decision a reader can try. Each story owns its own starting data.
export const journeys = [
  {
    title: 'Rate a book',
    terms: ['score', 'stars', 'rating form', '评分表单', '打分', '評分表單'],
    task: 'Rate how distinct the narrators sound. Save 3/4 and check that your overall rating stays at 8.5/10.',
    steps: [
      { label: 'Start at the book cover', story: 'book-works-ratings-and-reviews--narration-rating' },
      { label: 'Rate the narration', story: 'book-works-ratings-and-reviews--answer-narration' },
      { label: 'Compare both ratings', story: 'book-works-ratings-and-reviews--saved-narration' },
    ],
  },
  {
    title: 'Write a review',
    terms: ['score', 'composer', '书评表单', '评论主题', '私人评分', '書評表單', '評論主題', '私人評分'],
    task: 'Add Illustrations as a theme. Decide whether readers should see your private rating of 9.5/10.',
    steps: [
      { label: 'Browse the book’s reviews', story: 'book-works-dream-of-the-red-chamber--reviews' },
      { label: 'Open the review form', story: 'book-works-review-composer--write-a-review' },
      { label: 'Read a published review', story: 'book-works-review-composer--published-review' },
    ],
  },
  {
    title: 'Update a rating in a review',
    terms: ['citations', 'edit', '书评引用', '评分来源', '修改评分', '書評引用', '評分來源', '修改評分'],
    task: 'Compare the published 7/10 with your latest 8.5/10. Try adding a score from Character Readers Guild.',
    steps: [
      { label: 'Read the original scores', story: 'pages-community-review-rating-citations--changed-answer' },
      { label: 'Compare the two scores', story: 'pages-community-review-rating-citations--compare-saved-answer' },
      { label: 'Choose a rating source', story: 'pages-community-review-rating-citations--large-rating-directories' },
    ],
  },
  {
    title: 'Find reviews by rating',
    terms: ['score', 'filter', '书评筛选', '按评分找评论', '書評篩選', '按評分找評論'],
    task: 'Two questions share a title. Choose the one about writing style and check what the reviewer cited.',
    steps: [
      { label: 'Browse reviews and themes', story: 'community-reviews-review-section--page' },
      { label: 'Compare rating questions', story: 'book-works-ratings-and-reviews--review-questions' },
      { label: 'Read the matching review', story: 'book-works-ratings-and-reviews--cited-writing-style' },
    ],
  },
  {
    title: 'Assess a tag',
    terms: ['tags', 'vote form', 'classification', '标签投票', '同名标签表单', '標籤投票', '同名標籤表單'],
    task: 'Compare two meanings of Time loop. Change your vote on Narrative structure and decide whether to keep the flag.',
    steps: [
      { label: 'Compare tag meanings', story: 'pages-work-tag-reading--assess-tags' },
      { label: 'Vote on Time loop', story: 'pages-work-tag-reading--time-loop-vote' },
      { label: 'Revisit a saved assessment', story: 'pages-library-my-classification-assessments--ready' },
    ],
  },
  {
    title: 'Correct a catalogue keyword',
    terms: ['tags', 'classification form', '标签表单', '关键词', '提案', '標籤表單', '關鍵詞'],
    task: 'Use the Navigator citation to propose Cartographer. Check which public keywords would remain.',
    steps: [
      { label: 'Inspect the traveler', story: 'pages-catalogue-character-classification-family--the-traveler' },
      { label: 'Edit the keyword', story: 'pages-catalogue-character-classification-family--navigator-draft' },
      { label: 'Check the proposal', story: 'pages-catalogue-character-classification-family--compare-keywords' },
    ],
  },
  {
    title: 'Organize a private library',
    terms: ['private tags', 'label form', '私人标签', '私有标签', '书架', '私人標籤', '私有標籤', '書架'],
    task: 'Give The Little Prince a personal label. Check which books share the Reading list label.',
    steps: [
      { label: 'Manage your labels', story: 'pages-library-labels--signed-in' },
      { label: 'Label a book', story: 'pages-subject-personal-labels--three-labels' },
      { label: 'Open a label shelf', story: 'pages-library-label-shelf--three-works' },
    ],
  },
  {
    title: 'Find books by tags',
    terms: ['search', 'filters', '搜索', '标签筛选', '搜寻', '搜尋', '標籤篩選'],
    task: 'Require Stargazing and exclude Warfare. Remove just the exclusion to compare matches.',
    steps: [
      { label: 'Find The Glass Almanac', story: 'discover-search-book-results--glass-almanac' },
      { label: 'Set length and tags', story: 'discover-search-book-results--length-and-tags' },
      { label: 'Check matching books', story: 'discover-search-book-results--matching-almanac' },
    ],
  },
];

export function findJourneys(words: string[]) {
  // A folder name such as Ratings and Reviews can describe more than the reader's task.
  const includeIds = words.some((word) => word.includes('--'));
  return journeys.filter(({ title, terms, task, steps }) => {
    const links = steps.map(({ label, story }) => (includeIds ? `${label} ${story}` : label));
    return matches([title, ...terms, task, ...links].join(' '), words);
  });
}
