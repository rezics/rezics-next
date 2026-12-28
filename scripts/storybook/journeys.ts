import { matches } from './component-choices.ts';

export const journeyTopics = [
  {
    id: 'ratings',
    title: 'Ratings and reviews',
    summary: 'Rate a book, write a review or compare scores across editions.',
  },
  {
    id: 'writing',
    title: 'Writing and publishing',
    summary: 'Place a chapter in Studio, publish an edition or correct a citation.',
  },
  {
    id: 'catalogue',
    title: 'Tags and catalogue',
    summary: 'Check a tag’s meaning, propose a correction or trace a source.',
  },
  {
    id: 'library',
    title: 'Personal library',
    summary: 'Organize a shelf, import books, revise a journal or track a loan.',
  },
  {
    id: 'discovery',
    title: 'Discovery and reading',
    summary: 'Refine a search, choose an edition or return to a saved chapter.',
  },
  {
    id: 'lists',
    title: 'Lists and sharing',
    summary: 'Save a collection, share an entry or build a reading plan.',
  },
  {
    id: 'capacity',
    title: 'Large collections',
    summary: 'Find a later match, check a selection or resume an interrupted export.',
  },
] as const;

export const capacityTerms = [
  'capacity',
  '低容量假定',
  '低容量假设',
  '低容量假設',
  '大数据量',
  '大資料量',
  '大列表',
  '大量資料',
];

export type JourneyTopic = (typeof journeyTopics)[number]['id'];

export function journeyPath(topic?: JourneyTopic) {
  return topic ? `/docs/journeys-${topic}--docs` : '/docs/journeys--docs';
}

type Journey = {
  topic: Exclude<JourneyTopic, 'capacity'>;
  capacity?: string;
  leadInCapacity?: true;
  title: string;
  terms: string[];
  task: string;
  steps: { label: string; story: string }[];
};

// Link to a decision a reader can try. Each story owns its own starting data.
export const journeys: Journey[] = [
  {
    topic: 'ratings',
    title: 'Rate a book',
    capacity: 'The overview can suggest one question. Skipping it leaves advanced ratings available in Reviews.',
    terms: ['score', 'stars', 'rating form', '评分展示', '評分展示', '评分表单', '打分', '星级', '評分表單', '星級'],
    task: 'Rate how distinct the narrators sound. Save 3/4 and check that your overall rating stays at 8.5/10.',
    steps: [
      { label: 'See a suggested question', story: 'book-works-ratings-and-reviews--narration-rating' },
      { label: 'Rate the narration', story: 'book-works-ratings-and-reviews--answer-narration' },
      { label: 'Compare both ratings', story: 'book-works-ratings-and-reviews--saved-narration' },
    ],
  },
  {
    topic: 'ratings',
    title: 'Find a rating question across communities',
    capacity: 'Look up a question by title even when its community is the last of 10,000.',
    leadInCapacity: true,
    terms: [
      'advanced ratings',
      '复杂评分',
      '复杂的评分',
      '複雜評分',
      '複雜的評分',
      '多维评分',
      '多維評分',
      'groups',
      'Realm',
      '高级评分',
      '社群',
      '评分问题',
      '進階評分',
      '高級評分',
      '評分問題',
      '一万',
      '一萬',
    ],
    task: 'In Reviews, open Advanced ratings. Compare the two Pacing questions and search for Voice 10000. Check its community and 0–4 scale, then return to your search.',
    steps: [
      { label: 'Browse by question', story: 'book-works-ratings-and-reviews--advanced-ratings' },
      { label: 'Compare two Pacing questions', story: 'book-works-ratings-and-reviews--similar-rating-questions' },
      { label: 'Find Voice 10000', story: 'book-works-ratings-and-reviews--many-rating-questions' },
    ],
  },
  {
    topic: 'ratings',
    title: 'Compare a community with Global',
    capacity: 'Choose one community at a time. Search public communities beyond the first page of ratings.',
    terms: [
      'community ratings',
      'advanced ratings',
      'distribution',
      'local row',
      '社区评分',
      '高级评分',
      '局部展开',
      '评分分布',
      '社群評分',
      '進階評分',
      '評分分布',
    ],
    task: 'Choose By community. Identify The Tide Archive by its introduction and compare its members’ scores with Global. Expand the distribution, then change communities and search for 10000.',
    steps: [
      { label: 'Browse by community', story: 'book-works-ratings-and-reviews--rating-communities' },
      { label: 'Read the distribution', story: 'book-works-ratings-and-reviews--community-distribution' },
      { label: 'Find Northlight 10000', story: 'book-works-ratings-and-reviews--many-rating-groups' },
    ],
  },
  {
    topic: 'ratings',
    title: 'Edit one saved rating',
    terms: ['My ratings', 'score', 'draft', '我的评分', '修改评分', '我的評分', '修改評分'],
    task: 'Change 8.5/10 to 7.5/10. Keep your draft if you switch questions and check that the other answer stays at 4/4.',
    steps: [
      { label: 'Find both answers', story: 'pages-library-my-ratings--rich-inventory' },
      { label: 'Keep the unsaved edit', story: 'pages-library-my-ratings--unsaved-selection-decision' },
      { label: 'Check the saved scores', story: 'pages-library-my-ratings--keyboard-correction' },
    ],
  },
  {
    topic: 'ratings',
    title: 'Find a private score of zero',
    capacity: 'A later private answer of zero is distinct from an unanswered question.',
    terms: ['personal ratings', 'private questions', 'zero', '私人问题', '私人問題', '零分'],
    task: 'Compare the descriptions of two questions with the same name. On the book, return from Voice in scene 20 to the matching questions, then clear the search.',
    steps: [
      { label: 'Compare similar questions', story: 'pages-library-my-ratings--similar-questions' },
      { label: 'Check the saved zero', story: 'book-works-personal-rating-search--private-criterion' },
    ],
  },
  {
    topic: 'ratings',
    title: 'Write a review',
    terms: [
      'score',
      'composer',
      'review 表单',
      'review 表單',
      '评论表单',
      '評論表單',
      '长评表单',
      '長評表單',
      '书评表单',
      '评论主题',
      '私人评分',
      '書評表單',
      '評論主題',
      '私人評分',
    ],
    task: 'Add Illustrations as a theme. Decide whether readers should see your private rating of 9.5/10.',
    steps: [
      { label: 'Browse the book’s reviews', story: 'book-works-dream-of-the-red-chamber--reviews' },
      { label: 'Open the review form', story: 'book-works-review-composer--write-a-review' },
      { label: 'Read a published review', story: 'book-works-review-composer--published-review' },
    ],
  },
  {
    topic: 'ratings',
    title: 'Choose where to publish a review',
    capacity: 'A joined community can be on page 500. An empty page can still have a next page.',
    terms: [
      'destination',
      'joined communities',
      'r/',
      '发布社区',
      '发布位置',
      '已加入的社区',
      '發佈位置',
      '已加入的社群',
    ],
    task: 'Look up r/red-chamber-readers. Choose the reading circle, check who can see your review, then stay with your draft.',
    steps: [
      { label: 'Browse joined communities', story: 'book-works-review-composer--previous-realm-page' },
      { label: 'Check a known address', story: 'book-works-review-composer--known-joined-realm' },
      { label: 'Keep an unfinished review', story: 'book-works-review-composer--change-destination' },
    ],
  },
  {
    topic: 'ratings',
    title: 'Update a rating in a review',
    capacity: 'Find a later answer without replacing the citations already in the draft.',
    terms: ['citations', 'edit', '书评引用', '评分来源', '修改评分', '書評引用', '評分來源', '修改評分'],
    task: 'Compare the published 7/10 with your latest 8.5/10. Try adding a score from Character Readers Guild.',
    steps: [
      { label: 'Read the original scores', story: 'pages-community-review-rating-citations--changed-answer' },
      { label: 'Compare the two scores', story: 'pages-community-review-rating-citations--compare-saved-answer' },
      { label: 'Choose a rating source', story: 'pages-community-review-rating-citations--large-rating-directories' },
    ],
  },
  {
    topic: 'ratings',
    title: 'Find reviews by rating',
    capacity: 'A name can refer to more than one question. Check the question and its source.',
    terms: ['score', 'filter', 'review toolbar', '书评筛选', '按评分找评论', '筛选工具栏', '書評篩選', '按評分找評論'],
    task: 'Open Filters and dismiss it. Check that Sort stays in place. Reopen Filters, compare two questions with the same title and choose the one about writing style.',
    steps: [
      { label: 'Browse reviews and themes', story: 'community-reviews-review-section--page' },
      { label: 'Compare rating questions', story: 'book-works-ratings-and-reviews--review-questions' },
      { label: 'Read the matching review', story: 'book-works-ratings-and-reviews--cited-writing-style' },
    ],
  },
  {
    topic: 'ratings',
    title: 'Find reviews by theme',
    capacity: 'A review can match a theme outside the six leading counts and the first eight search results.',
    terms: [
      'themes',
      'review filters',
      'Memory',
      '评论主题',
      '书评标签',
      '按标签筛选',
      '評論主題',
      '書評標籤',
      '按標籤篩選',
    ],
    task: 'Search all matches for Memory. Choose the ninth result, ending in 2039. Open the review and go back. Clearing Memory should keep the Character development question.',
    steps: [
      { label: 'Find a theme in Reviews', story: 'pages-community-review-rating-citations--find-review-theme' },
      { label: 'See the author’s choices', story: 'pages-community-review-rating-citations--author-themes' },
    ],
  },
  {
    topic: 'ratings',
    title: 'Change the question used to filter reviews',
    capacity: 'An empty result keeps the community, question and place of publication.',
    terms: ['community', 'review filters', '评论展示', '評論展示', '按社群筛选', '按社群篩選', '同名问题', '同名問題'],
    task: 'Open Filters on the Narrative Workshop review. Search for Character de, switch from the lead character to the supporting cast, then switch back.',
    steps: [
      { label: 'Inspect a linked review', story: 'pages-community-review-rating-citations--changed-answer' },
      { label: 'Switch the question', story: 'pages-community-review-rating-citations--secondary-realm-criterion' },
    ],
  },
  {
    topic: 'ratings',
    title: 'Compare translation ratings',
    capacity: 'Jump to r/tide-archive among 10,000 memberships. Browsing another page keeps both scores in view.',
    terms: [
      'edition',
      'scores',
      'rating source',
      '评分来源',
      '翻译评分',
      '版本对比',
      '評分來源',
      '翻譯評分',
      '版本對比',
    ],
    task: 'Compare the wording scores for two editions. Which one has a review that cites the score of zero?',
    steps: [
      { label: 'Compare the editions', story: 'pages-library-edition-ratings--translation' },
      { label: 'Find the source by address', story: 'pages-library-edition-ratings--known-rating-source' },
      { label: 'Read the hardback review', story: 'pages-library-edition-ratings--cited-reviews' },
      { label: 'Check the other edition', story: 'pages-library-edition-ratings--no-cited-reviews' },
    ],
  },
  {
    topic: 'writing',
    title: 'Add a chapter to a book',
    terms: ['write', 'studio', 'manuscript', '写作', '写书', '章节草稿', '大纲', '寫作', '寫書', '章節草稿', '大綱'],
    task: 'Open the saved draft of A ticket for two. Check the text before adding it to the outline of The Last Ferry.',
    steps: [
      { label: 'Edit the private draft', story: 'pages-studio-manuscript--saved-chapter' },
      { label: 'Review the addition', story: 'pages-studio-manuscript--append-review' },
      { label: 'Reopen it from the outline', story: 'pages-studio-manuscript--placed-chapter' },
    ],
  },
  {
    topic: 'writing',
    title: 'Return to the end of a long manuscript',
    capacity: 'Opening a saved chapter does not require loading the preceding 520 chapters.',
    terms: ['Studio', 'chapters', '大纲', '大綱', '章节', '章節'],
    task: 'Open the book outline and search for 521. Use Search later chapters twice. Return to the first page and check that Crossing 521 stays open.',
    steps: [
      { label: 'Resume after sign-in', story: 'pages-studio-manuscript--return-to-chapter' },
      { label: 'Open chapter 521', story: 'pages-studio-manuscript--last-chapter' },
    ],
  },
  {
    topic: 'writing',
    title: 'Share a published opening',
    terms: ['studio', 'publish', 'withdraw', 'guest', '发布', '分享', '撤回', '改名', '發佈', '發布', '訪客'],
    task: 'The author has renamed The Last Ferry privately. Check which title guests see and what happens to the link after withdrawal.',
    steps: [
      { label: 'Check the share link', story: 'pages-studio-manuscript--share-opening' },
      { label: 'Read as a guest', story: 'pages-book-shared-original--guest' },
      { label: 'Revisit the withdrawn link', story: 'pages-book-shared-original--withdrawn' },
    ],
  },
  {
    topic: 'writing',
    title: 'Correct a citation in a published note',
    terms: ['knowledge', 'notebook', 'sources', '笔记', '引用', '来源', '更正', '筆記', '來源'],
    task: 'Follow the claim about peak flow. Check the cited passage after a new reference moves its marker from 2 to 3.',
    steps: [
      { label: 'Read the original note', story: 'content-knowledge-publication--guest-original' },
      { label: 'Compare the references', story: 'content-knowledge-publication--compare-references' },
      { label: 'Check the corrected note', story: 'content-knowledge-publication--guest-correction' },
    ],
  },
  {
    topic: 'writing',
    title: 'Publish a fixed edition',
    terms: ['revision', 'publishing', '版本发布', '出版', '修订', '版本發佈', '修訂'],
    task: 'Two works are called 夜の航路. Choose the right one, review the saved text and find the published edition you can offer to readers.',
    steps: [
      { label: 'Identify the work', story: 'pages-content-editionpublication--same-title' },
      { label: 'Review the draft edition', story: 'pages-content-editionpublication--draft' },
      { label: 'Find the published edition', story: 'pages-content-editionpublication--published' },
    ],
  },
  {
    topic: 'writing',
    title: 'Reply to a specific post after sign-in',
    terms: ['thread', 'discussion', 'comment', 'guest', '帖子', '回帖', '回复', '讨论', '登录', '回覆', '討論', '登入'],
    task: 'Choose the third post as a guest. After signing in, follow the parent link to check which post you’re answering.',
    steps: [
      { label: 'Read the discussion', story: 'pages-community-thread-conversation--signed-out-discussion' },
      { label: 'Check the reply target', story: 'pages-community-thread-conversation--reply-from-guest' },
      { label: 'Resume the reply', story: 'pages-community-thread-conversation--reply-after-sign-in' },
    ],
  },
  {
    topic: 'catalogue',
    title: 'Assess a tag',
    terms: [
      'tags',
      'vote form',
      '复杂标签',
      '複雜標籤',
      '标签表单',
      '標籤表單',
      'classification',
      '标签投票',
      '同名标签表单',
      '標籤投票',
      '同名標籤表單',
    ],
    task: 'Compare two meanings of Time loop. Change your vote on Narrative structure and decide whether to keep the flag.',
    steps: [
      { label: 'Compare tag meanings', story: 'pages-work-tag-reading--assess-tags' },
      { label: 'Vote on Time loop', story: 'pages-work-tag-reading--time-loop-vote' },
      { label: 'Revisit a saved assessment', story: 'pages-library-my-classification-assessments--ready' },
    ],
  },
  {
    topic: 'catalogue',
    title: 'Find a tag beyond the preview',
    capacity: 'The overview shows up to six tags. A category can start with a whole page of hidden entries.',
    terms: [
      'classifications',
      'category',
      'tags',
      '标签展示',
      '標籤展示',
      '标签预览',
      '标签分类',
      '標籤預覽',
      '標籤分類',
    ],
    task: 'Inspect the short tag list. In the category browser, compare the two Time loop entries and check which one has your flag.',
    steps: [
      { label: 'Inspect the public tags', story: 'pages-work-tag-reading--public-tag-choices' },
      { label: 'Check the later category page', story: 'pages-work-tag-reading--browse-by-category' },
    ],
  },
  {
    topic: 'catalogue',
    title: 'Correct a catalogue keyword',
    terms: ['tags', 'classification form', '复杂标签', '複雜標籤', '标签表单', '关键词', '提案', '標籤表單', '關鍵詞'],
    task: 'Use the Navigator citation to propose Cartographer. Check which public keywords would remain.',
    steps: [
      { label: 'Inspect the traveler', story: 'pages-catalogue-character-classification-family--the-traveler' },
      { label: 'Edit the keyword', story: 'pages-catalogue-character-classification-family--navigator-draft' },
      { label: 'Check the proposal', story: 'pages-catalogue-character-classification-family--compare-keywords' },
    ],
  },
  {
    topic: 'catalogue',
    title: 'Correct a page count from a discussion',
    terms: [
      'edition',
      'evidence',
      'ISBN',
      'accepted answer',
      '页数',
      '纠错',
      '采纳',
      '目录',
      '頁數',
      '糾錯',
      '採納',
      '目錄',
    ],
    task: 'The hardback has 356 pages including a map. Find the reply about that printing and check whether the accepted change is already on display.',
    steps: [
      { label: 'Find the hardback discussion', story: 'pages-catalogue-propose-correction--from-edition-discussion' },
      { label: 'Read the cited reply', story: 'pages-subjects-edition-answer--direct' },
      { label: 'Check the accepted change', story: 'pages-catalogue-propose-correction--accepted-edition-correction' },
    ],
  },
  {
    topic: 'catalogue',
    title: 'Link an excerpt to the right chapter',
    terms: ['reading link', 'placement', 'chapter text', '章节', '试读', '阅读链接', '章節', '試讀', '閱讀連結'],
    task: 'The same essay appears three times in The Lantern Ships. Copy the opening link and propose it for No. 1. Check which position the proposal names.',
    steps: [
      { label: 'Compare the three positions', story: 'book-works-the-lantern-ships--harbour-lanterns' },
      { label: 'Copy the excerpt link', story: 'book-works-the-lantern-ships--opening-excerpt' },
      { label: 'Propose it for No. 1', story: 'book-works-the-lantern-ships--link-opening' },
    ],
  },
  {
    topic: 'catalogue',
    title: 'Check where to get a software release',
    capacity: 'Release notes and distribution channels can each have later matches even when the total is unknown.',
    terms: ['software', 'release notes', 'download', '软件', '软件版本', '軟體', '軟體版本', '下载', '下載'],
    task: 'Open the latest Fieldnotes release. Follow its notes and platforms past an empty page, then compare files for the release.',
    steps: [
      { label: 'Read the release page', story: 'pages-catalogue-software--current-release' },
      { label: 'Check both destinations', story: 'pages-catalogue-software--uncounted-destinations' },
      { label: 'Compare release files', story: 'pages-catalogue-software--compare-release-files' },
    ],
  },
  {
    topic: 'catalogue',
    title: 'Check the reading group shelf for a book',
    capacity: 'A page with no visible shelves can still lead to a shelf you manage.',
    terms: ['Realm', 'publication', 'groups', '社群书架', '社群書架', '读书会', '讀書會'],
    task: 'Find the next page of shelves for Dream of the Red Chamber. Choose The Quiet Novel Club and check where the book is published before withdrawing it.',
    steps: [
      { label: 'Look past the empty page', story: 'patterns-community-realm-publications--book-same-home-sparse' },
      { label: 'Confirm the shelf', story: 'patterns-community-realm-publications--book-same-home-review' },
    ],
  },
  {
    topic: 'catalogue',
    title: 'Compare two reading groups’ sources',
    terms: ['Realm', 'club', 'synopsis', 'citation', '社群', '读书会', '简介', '来源', '讀書會', '簡介', '來源'],
    task: 'Find Lin Yu’s The Return Tide among two novels with the same title. Open Sources and compare the synopsis in the other group.',
    steps: [
      { label: 'Find the novel in Works', story: 'pages-realms-reading-room--from-works' },
      { label: 'Check the chosen synopsis', story: 'pages-realms-reading-room--selected-novel' },
      { label: 'Read the inherited synopsis', story: 'pages-realms-reading-room--inherited' },
    ],
  },
  {
    topic: 'library',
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
    topic: 'library',
    title: 'Label a page of books',
    capacity: 'Selecting a page affects those entries, even when more books match the filter.',
    terms: ['bulk edit', 'shelf', 'filter', '书架', '批量', '标签', '筛选', '書架', '批次', '標籤', '篩選'],
    task: 'Narrow the shelf to planned books. Select a page, review the Reading list label and check which entries appear under it.',
    steps: [
      { label: 'Show planned books', story: 'pages-library-entries--member-filtered' },
      { label: 'Review the selected entries', story: 'pages-library-entries--selected-label-choice' },
      { label: 'Filter the shelf by label', story: 'pages-library-entries--member-label' },
    ],
  },
  {
    topic: 'library',
    title: 'Import a StoryGraph or Goodreads shelf',
    capacity: 'Review the ISBN matches together. Dated readings, ratings, private text and labels each need consent.',
    terms: ['CSV', 'transfer', 'edition', 'matching', '导入', '迁移', '匹配', '匯入', '導入', '遷移', '配對'],
    task: 'Use the 1,000-book sample. Inspect the exceptions, import dated readings, resume after interruption and open the reported year. Compare two Goodreads paperbacks.',
    steps: [
      { label: 'Match the StoryGraph sample', story: 'library-imports-book-transfer--story-graph' },
      { label: 'Resume the same selection', story: 'library-imports-book-transfer--interrupted' },
      { label: 'Preview Goodreads by page', story: 'library-imports-goodreads-import--catalogue-editions' },
      { label: 'Compare two paperbacks', story: 'library-imports-goodreads-import--matching-editions' },
      { label: 'Find the unmatched book', story: 'library-imports-goodreads-import--preview-and-confirm' },
    ],
  },
  {
    topic: 'library',
    title: 'Match an imported tag to a label',
    capacity: 'Paging through existing labels keeps the source tag and does not create another label.',
    terms: ['Bangumi', 'import', '标签导入', '標籤匯入'],
    task: 'Open the Bangumi label choices. Move to the next page and choose Read 21. Check the existing label before confirming the match.',
    steps: [
      { label: 'Browse personal labels', story: 'pages-subject-personal-labels--thirty-two-labels' },
      { label: 'Match Read 21', story: 'library-imports-personal-bangumi-label-adoption--later-owned-label' },
    ],
  },
  {
    topic: 'library',
    title: 'Recover a private journal edit',
    terms: [
      'diary',
      'history',
      'conflict',
      'retry',
      '日记',
      '阅读记录',
      '冲突',
      '重试',
      '日記',
      '閱讀紀錄',
      '衝突',
      '重試',
    ],
    task: 'Revise a reflection. Compare your draft with an edit from another device, then try recovering a save when the journal fails to reload.',
    steps: [
      { label: 'Edit the journal', story: 'pages-library-private-diary--private-writing' },
      { label: 'Compare both edits', story: 'pages-library-private-diary--conflicting-revision' },
      { label: 'Recover the saved change', story: 'pages-library-private-diary--accepted-without-readback' },
    ],
  },
  {
    topic: 'library',
    title: 'Finish a Library export',
    capacity: 'A missing page blocks the export. A failed download can reuse the complete archive.',
    terms: ['archive', 'download', 'retry', '导出', '匯出', '备份', '備份'],
    task: 'Check the contents of a private archive. Retry a missing page, then retry saving a completed archive.',
    steps: [
      { label: 'Check coverage', story: 'pages-library-private-export-capture-states--coverage' },
      { label: 'Retry a page', story: 'pages-library-private-export-producer-recordings--interrupted' },
      { label: 'Retry the download', story: 'pages-library-private-export-producer-recordings--library-backup' },
    ],
  },
  {
    topic: 'library',
    title: 'Find a reading session already in progress',
    capacity: 'Another page may hold your active session. A blank history page can have older entries.',
    terms: ['active sessions', 'history', '阅读进度', '閱讀進度', '阅读历史', '閱讀歷史'],
    task: 'Check more sessions for The Glass House and find page 24 of 360. In Kokoro, look below the current position for older records.',
    steps: [
      { label: 'Find the active session', story: 'library-progress-configured-progress--more-active-sessions' },
      { label: 'Inspect a gap in history', story: 'pages-library-progress-log-reader--later-empty-with-continuation' },
    ],
  },
  {
    topic: 'library',
    title: 'Finish a book or log a past reading',
    capacity: 'A second page holds the 21st reading. A shelf change can fail after the reading is saved.',
    terms: ['reread', 'book', 'private score', 'finish date', '重读', '讀完', '阅读记录', '閱讀紀錄'],
    task: 'Keep a zero score on the illustrated edition at page 200. Record a past reading with only its year, then recover a lost reply and an interrupted shelf change.',
    steps: [
      { label: 'Choose the later session', story: 'library-progress-finish-a-book--repeat' },
      { label: 'Log a past reading', story: 'library-progress-finish-a-book--past' },
      { label: 'Retry the same reading', story: 'library-progress-finish-a-book--lost-reply' },
      { label: 'Retry just the status', story: 'library-progress-finish-a-book--interrupted-shelf' },
    ],
  },
  {
    topic: 'library',
    title: 'Fill gaps in a reading goal',
    terms: ['statistics', 'year', 'completion', '读完', '阅读目标', '统计', '閱讀目標', '統計', '讀完'],
    task: 'Record November 2026 for the paperback. Compare the monthly and annual counts after saving another finish with just a year.',
    steps: [
      { label: 'Find missing finish dates', story: 'pages-library-private-diary--missing-finishes' },
      { label: 'Revisit from Insights', story: 'pages-library-private-diary--insights-missing-finishes' },
      { label: 'Check the annual total', story: 'pages-library-private-diary--year-only-unallocated' },
    ],
  },
  {
    topic: 'library',
    title: 'Plan a reading group loan',
    terms: ['copies', 'borrow', 'lend', 'renew', 'calendar', '借阅', '借出', '归还', '续借', '借閱', '歸還', '續借'],
    task: 'Check who has each copy before the meeting. Recheck the due dates after one reader returns a copy and another renews theirs.',
    steps: [
      { label: 'Compare the borrowers', story: 'pages-library-loans--reading-group' },
      { label: 'Check the revised dates', story: 'pages-library-loans--changed-calendar' },
    ],
  },
  {
    topic: 'discovery',
    title: 'Pick a book with your own model',
    capacity: 'Read beyond an empty window. A later purchased edition can replace an earlier match.',
    terms: ['personal agent', 'reading', 'AI', 'mood', '帮我挑一本', '幫我挑一本', '选书'],
    task: 'Find a light Chinese book up to 200,000 characters. Avoid tragedy. Compare purchase and reading evidence.',
    steps: [
      { label: 'Review the public source', story: 'books-choice--guest' },
      { label: 'Check book and edition evidence', story: 'books-choice--my-shelf' },
      { label: 'Resume a search and an uncertain queue save', story: 'books-choice--interrupted' },
    ],
  },
  {
    topic: 'discovery',
    title: 'Review an optional hosted suggestion',
    capacity: 'One approval authorizes one bounded prompt. Retry a lost reply with the same key.',
    terms: ['usage', 'AI', 'Wallet', '计费', '額度'],
    task: 'Check the price and prompt. Inspect the difference between an old quote, a pending hold and a replay.',
    steps: [
      { label: 'Inspect a proposed book introduction', story: 'patterns-ai-hosted--book-preview' },
      { label: 'Refuse a stale prompt', story: 'patterns-ai-hosted--changed-prompt' },
      { label: 'Read the previous receipt', story: 'patterns-ai-hosted--lost-response' },
      { label: 'Look up a pending hold', story: 'patterns-ai-hosted--unconfirmed' },
    ],
  },
  {
    topic: 'discovery',
    title: 'Find books by tags',
    capacity: 'Keep a short suggestions list. An exact choice must survive changes to another filter.',
    terms: ['search', 'filters', '搜索', '标签筛选', '搜寻', '搜尋', '標籤篩選'],
    task: 'Require Stargazing and exclude Warfare. Remove just the exclusion to compare matches.',
    steps: [
      { label: 'Find The Glass Almanac', story: 'discover-search-book-results--glass-almanac' },
      { label: 'Set length and tags', story: 'discover-search-book-results--length-and-tags' },
      { label: 'Check matching books', story: 'discover-search-book-results--matching-almanac' },
    ],
  },
  {
    topic: 'discovery',
    title: 'Choose the ninth tag named 猫',
    capacity: 'The eight suggestions are a shortcut. The selected entry keeps its own identifier.',
    terms: ['search', 'namesakes', 'filters', '复杂标签', '複雜標籤', '同名标签', '同名標籤', '标签搜索', '標籤搜尋'],
    task: 'In Length & tags, add a tag and search all matches for 猫. Check the eighth tag’s scheme and go back. Require the ninth tag in Settings on page two. Reopen the filters to verify its ID.',
    steps: [
      { label: 'Try a tag filter', story: 'discover-search-book-criteria--title-and-tags' },
      { label: 'Find 猫 on page two', story: 'discover-search-book-criteria--namesakes' },
      { label: 'Verify the applied tag', story: 'discover-search-book-criteria--revisit-ninth-tag' },
    ],
  },
  {
    topic: 'discovery',
    title: 'Share a filtered book search',
    terms: ['save search', 'genre', 'filters', '分享搜索', '保存搜索', '类型', '分享搜尋', '儲存搜尋', '類型'],
    task: 'Choose Literary fantasy in the book results. Review the search link and check which filters a visitor gets when opening it.',
    steps: [
      { label: 'Browse the book results', story: 'discover-search-book-results--complete-book-list' },
      { label: 'Review the genre filter', story: 'discover-search-book-results--member-criteria' },
      { label: 'Open the shared search', story: 'discover-search-book-results--shared-book-search' },
    ],
  },
  {
    topic: 'discovery',
    title: 'Choose an edition to read online',
    terms: ['translations', 'Japanese', 'versions', '在线阅读', '版本', '译本', '日文', '線上閱讀', '譯本'],
    task: 'On page two of Editions, check how many of the paperback’s 120 chapters are online. Save different places in the serial and bunko editions.',
    steps: [
      { label: 'Compare available chapters', story: 'pages-library-books--edition-coverage' },
      { label: 'Choose a Japanese edition', story: 'pages-library-books--reading-editions' },
      { label: 'Resume the bunko edition', story: 'pages-library-books--saved-editions' },
    ],
  },
  {
    topic: 'discovery',
    title: 'Read ahead without losing your place',
    terms: [
      'continue reading',
      'bookmark',
      'progress',
      'resume',
      '继续阅读',
      '进度',
      '书签',
      '繼續閱讀',
      '進度',
      '書籤',
    ],
    task: 'Choose The Meridian Register, Volume 01 from three books at chapter 2. Read ahead and use the saved link to return.',
    steps: [
      { label: 'Find the right volume', story: 'pages-library-continue--matching-chapters' },
      { label: 'Resume chapter 2', story: 'pages-book-installed-reader--continue-reading' },
      { label: 'Return from chapter 3', story: 'pages-book-installed-reader--saved-place-after-turn' },
    ],
  },
  {
    topic: 'discovery',
    title: 'Find a note in the current branch',
    capacity: 'The first 128 notes have no match. Continuing and clearing both keep the current branch.',
    terms: ['Notebook', 'outline', 'knowledge', '笔记', '筆記', '文档树', '文件樹'],
    task: 'Browse documents under The promise and its cost. Filter by the book The Little Prince and use More to reach The last ferry home. Clear the filter to return to Lantern signal 1.',
    steps: [
      { label: 'Explore the outline', story: 'pages-knowledge-workspace--nested-outline' },
      { label: 'Find note 129', story: 'pages-knowledge-workspace--filter-branch' },
    ],
  },
  {
    topic: 'discovery',
    title: 'Find a reusable 3D model',
    terms: ['asset', 'licence', 'license', 'search', '模型', '素材', '授权', '搜索', '授權', '搜尋'],
    task: 'Find a glTF lantern with at most 35,000 triangles and a CC BY 4.0 licence. Compare North Quay lantern 1.2 with version 1.1.',
    steps: [
      { label: 'Browse creative assets', story: 'discover-search-creative-assets--browse' },
      { label: 'Check the matching model', story: 'discover-search-creative-assets--lantern-version' },
      { label: 'Compare reuse terms', story: 'pages-library-games--reusable-lantern' },
    ],
  },
  {
    topic: 'discovery',
    title: 'Trace a fictional event to its source',
    terms: ['wiki', 'encyclopedia', 'timeline', 'Siltglass Meridian', '百科', '时间线', '出处', '時間線', '出處'],
    task: 'Why did the ferry logs agree? Follow the winter hearing to “One clock” in chapter 7 of A Chart for the Drift, then return to the hearing.',
    steps: [
      { label: 'Start in the series wiki', story: 'zones-work-encyclopedia--home' },
      { label: 'Check the cited chapter', story: 'zones-work-encyclopedia--volume-article' },
    ],
  },
  {
    topic: 'lists',
    title: 'Find a saved reading list again',
    terms: ['collection', 'favorites', 'bookmark', 'private', '收藏', '书单', '清单', '私密', '書單', '清單'],
    task: 'Save Mira’s list beside another with the same title. Find it in Favorites and check what happens to your reminder if Mira makes the list private.',
    steps: [
      { label: 'Save Mira’s list', story: 'pages-collection-exact-member-share--save-public-collection' },
      { label: 'Reopen it from Favorites', story: 'pages-collection-exact-member-share--saved-collection' },
      {
        label: 'Find the private reminder',
        story: 'pages-collection-exact-member-share--saved-collection-now-private',
      },
    ],
  },
  {
    topic: 'lists',
    title: 'Share one entry in a list',
    terms: ['collection', 'link', 'duplicate', '分享', '书单', '重复', '链接', '書單', '重複', '連結'],
    task: 'The Little Prince appears twice. Follow the link to its second appearance and use the curator’s note to identify it after a reorder.',
    steps: [
      { label: 'Share from the grid', story: 'pages-collection-exact-member-share--share-from-collection' },
      { label: 'Read the shared entry', story: 'pages-collection-exact-member-share--read-exact-occurrence' },
      {
        label: 'Find it after a move',
        story: 'pages-collection-exact-member-share--find-exact-occurrence-in-collection',
      },
    ],
  },
  {
    topic: 'lists',
    title: 'Search inside a collection',
    terms: ['keywords', 'filters', 'word count', '书单搜索', '字数', '筛选', '合集', '書單搜尋', '字數', '篩選'],
    task: 'Find Snow Country in a list that cannot filter by author. Remove just the author and keep the keyword and word count.',
    steps: [
      { label: 'Choose search criteria', story: 'patterns-library-collection-filters--reference' },
      { label: 'Fix an unsupported filter', story: 'patterns-library-collection-filters--unsupported-filter' },
      { label: 'Check the remaining filters', story: 'patterns-library-collection-filters--actual-combined' },
    ],
  },
  {
    topic: 'lists',
    title: 'Make a reading plan across translations',
    terms: ['chapters', 'edition', 'download', '阅读计划', '翻译', '章节对比', '閱讀計畫', '翻譯', '章節比較'],
    task: 'Compare editions of The Lantern Ships. Include both chapters numbered 3, download the plan and reopen it in Lists.',
    steps: [
      { label: 'Compare the contents', story: 'catalogue-subject-comparison--edition-contents' },
      { label: 'Choose the chapters', story: 'catalogue-subject-comparison--chapter-selection' },
      { label: 'Reopen the plan', story: 'catalogue-subject-comparison--open-edition-plan' },
    ],
  },
  {
    topic: 'lists',
    title: 'Find an old message without losing a draft',
    capacity: 'A conversation can outgrow the messages held on screen. Check the search scope and the way back.',
    terms: ['messages', 'inbox', 'discussion', 'chat', '消息', '私信', '訊息', '聊天记录', '聊天記錄'],
    task: 'In Tuesday readers, find the welcome message. Close search, go one page newer and return to the latest reply. Check that your note about the bilingual edition is still in the composer.',
    steps: [
      { label: 'Search by speaker', story: 'pages-account-messaging--find-in-loaded-history' },
      { label: 'Read the first message', story: 'pages-account-messaging--long-reading-history' },
      { label: 'Return with the draft', story: 'pages-account-messaging--return-to-latest' },
    ],
  },
  {
    topic: 'lists',
    title: 'Look up a private note in Favorites',
    capacity: 'The filter covers the current page. Turning the page keeps the search private.',
    terms: ['favorites', 'private notes', '收藏', '私人备注', '私人備註', '收藏搜索', '收藏搜尋'],
    task: 'Search for translation. Move to the next page to find the note on The Little Prince. Return to the earlier note and check what a visitor sees.',
    steps: [
      { label: 'Filter loaded favorites', story: 'interfaces-community-favorites--header-finder' },
      { label: 'Check the public view', story: 'pages-library-saved-links--shared-links' },
    ],
  },
  {
    topic: 'lists',
    title: 'Check which saved links are public',
    terms: [
      'favorites',
      'privacy',
      'visibility',
      'audience',
      '收藏',
      '公开',
      '隐私',
      '可见范围',
      '公開',
      '隱私',
      '可見範圍',
    ],
    task: 'Pick a link in Favorites and check who can see it. Compare your account’s list with the links a guest can open.',
    steps: [
      { label: 'Browse Favorites', story: 'pages-library-saved-links--saved-items' },
      { label: 'Review who can see each link', story: 'pages-library-saved-links--manage-favorites' },
      { label: 'View the public links', story: 'pages-library-saved-links--shared-links' },
    ],
  },
];

export function inJourneyTopic(journey: Journey, topic?: JourneyTopic) {
  if (topic === 'capacity') return Boolean(journey.capacity);
  return !topic || journey.topic === topic;
}

function storyId(word: string) {
  if (!word.includes('/')) return word;
  try {
    const url = new URL(word, 'https://storybook.rezics.com');
    const path = url.searchParams.get('path') ?? url.pathname;
    return path.startsWith('/story/') ? path.slice('/story/'.length) : (url.searchParams.get('id') ?? word);
  } catch {
    return word;
  }
}

export function findJourneys(words: string[], scope?: JourneyTopic) {
  const candidates = scope ? journeys.filter((item) => inJourneyTopic(item, scope)) : journeys;
  const query = words.join(' ').toLowerCase();
  const topic = journeyTopics.find(({ id, title }) => id === query || title.toLowerCase() === query);
  if (!words.length || topic || capacityTerms.includes(query)) {
    const group = topic?.id ?? (query ? 'capacity' : scope);
    const tasks = candidates.filter((item) => inJourneyTopic(item, group));
    if (group === 'capacity') tasks.sort((a, b) => Number(!!b.leadInCapacity) - Number(!!a.leadInCapacity));
    return tasks;
  }

  // A folder name such as Ratings and Reviews can describe more than the reader's task.
  const ids = words.filter((word) => word.includes('--')).map(storyId);
  const text = words.filter((word) => !word.includes('--'));
  const results = candidates.filter(({ topic, title, terms, task, steps, capacity }) => {
    if (!ids.every((id) => steps.some(({ story }) => story.includes(id.toLowerCase())))) return false;
    const extra = capacity ? [...capacityTerms, 'large collections', capacity] : [];
    return matches([topic, title, ...terms, ...extra, task, ...steps.map(({ label }) => label)].join(' '), text);
  });
  // Present an exact task or synonym before a passing mention in another task.
  const exact = ({ title, terms }: Journey) => [title, ...terms].some((term) => term.toLowerCase() === query);
  return results.sort((a, b) => Number(exact(b)) - Number(exact(a)));
}
