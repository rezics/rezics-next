import { ficDiaryFilename, isFicDiaryFilename } from '@rezics/operations/fic-file';
import { storyTaskNames } from '../features/catalogue/subject-comparison/story-names';
import { planCopy } from '../library/reading-plan';
import { ficEntryCopy } from '../library/fic/entry-copy';
import { workingLabels } from '../knowledge/research/working-labels';
import { pageFileCopy, pageFilename } from '../knowledge/first-page-file-copy';
import { tableFileActions } from '../knowledge/table/file-actions';
import { listImportFormats } from '../library/personal-list-import/formats';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { productName, productPaths } from '../shell/product-navigation';
import { directoryCopy } from './copy';
import { directoryMatcher } from './find';
import { readingPlanNames } from './story-terms';

export type ImportChoice = {
  id: string;
  name: string;
  format: string;
  next: string;
  path: `/${string}`;
  search?: Record<string, string>;
  privateAction?: boolean;
  terms?: string;
};

// A path leads to the tool that checks access and receives the file. Never inspect a file in this directory.
function sources(locale: Locale, guest: boolean): ImportChoice[] {
  const o = { locale };
  const copy = directoryCopy[locale];
  const notes = productName('notes', locale);
  const cite = productName('cite', locale);
  const table = tableFileActions[locale];
  const research = workingLabels[locale];
  const bookmarkTitle = m.book_reader_bookmarks({}, o);
  const bookmarks = {
    path: '/library/continue',
    search: { section: 'bookmarks' },
  } as const;
  const memo = {
    path: productPaths.notes,
    next: [notes, m.notes_transfer_title({}, o), m.notes_transfer_import({}, o)].join(' → '),
    privateAction: true,
  } as const;
  return [
    { ...memo, id: 'memos', name: 'Memos', format: 'ZIP', terms: 'usememos' },
    { ...memo, id: 'flomo', name: 'flomo', format: 'HTML', terms: '浮墨' },
    {
      ...memo,
      id: 'text',
      name: notes + ' · ' + m.knowledge_memo_new({}, o),
      format: 'MD, TXT, JSON',
      terms: 'Markdown text Notes memos REZICS browser-notes.json browser-note.txt browser-notes.txt',
    },
    {
      id: 'unfinished-page',
      name: notes + ' · ' + pageFileCopy[locale].open,
      path: '/knowledge/new',
      search: { destination: 'notebook' },
      next: m.knowledge_private_create_kind({}, o) + ' → ' + pageFileCopy[locale].open,
      privateAction: true,
      format: 'JSON',
      terms: pageFilename + ' unfinished page private draft',
    },
    {
      id: 'template',
      name: notes + ' · ' + m.notes_form_file({}, o),
      path: productPaths.notes,
      search: { view: 'templates' },
      next: [m.notes_form_title({}, o), m.tpl_gallery_mine({}, o), m.notes_form_file({}, o)].join(' → '),
      privateAction: true,
      format: 'TXT',
      terms: 'memo-template.txt',
    },
    {
      ...memo,
      id: 'memo-progress',
      name: m.notes_import_record({}, o) + ' · Memos, flomo, Browser',
      next: [m.notes_transfer_import({}, o), copy.openOriginal, m.notes_import_record_open({}, o)].join(' → '),
      format: 'JSON',
      terms: 'memo-progress',
    },
    {
      id: 'folder',
      name: copy.folder,
      path: productPaths.notes,
      search: { view: 'notebooks' },
      next: m.rw_knowledge_notebooks({}, o) + ' · ' + m.knowledge_folder_open({}, o),
      format: 'ZIP, MD',
      terms: 'Obsidian Markdown folder',
      privateAction: true,
    },
    {
      id: 'notebook',
      name: m.knowledge_restore_notebook({}, o),
      path: productPaths.notes,
      search: { view: 'notebooks' },
      next: m.rw_knowledge_notebooks({}, o) + ' → ' + m.knowledge_restore_choose_notebook({}, o),
      format: 'JSON',
      privateAction: true,
      terms: 'knowledge-notebook',
    },
    {
      id: 'dialogue',
      name: 'ChatGPT · Claude',
      path: productPaths.dialogue,
      next:
        productName('dialogue', locale) + ' · ' + (guest ? m.conversation_file({}, o) : m.conversation_import({}, o)),
      format: 'JSON',
      terms: 'conversations.json OpenAI',
    },
    {
      id: 'zotero',
      name: 'Zotero · EndNote',
      path: productPaths.cite,
      next: cite + ' · ' + m.cite_intake_open({}, o),
      format: 'CSL-JSON, RIS',
      terms: 'library catalogue',
    },
    {
      id: 'project',
      name: copy.project,
      path: productPaths.cite,
      next: cite + ' · ' + m.cite_open({}, o),
      format: 'JSON',
      terms: 'Cite citations.rezics.json',
    },
    {
      id: 'research',
      name: productName('research', locale) + ' · ' + research.title,
      path: '/knowledge/research',
      next: research.title + ' → ' + research.choose,
      privateAction: true,
      format: 'JSON',
      terms: 'Research',
    },
    {
      id: 'table',
      name: table.name,
      path: productPaths.notes,
      search: { view: 'table' },
      next: notes + ' · ' + table.open,
      format: 'JSON',
      terms: 'research-table REZICS',
    },
    {
      id: 'csv',
      name: 'Notion · Excel · Google Sheets',
      format: 'CSV, TSV, TXT',
      path: productPaths.notes,
      search: { view: 'table' },
      next: [table.name, table.action, table.csv].join(' → '),
      terms: ['spreadsheet research table tab separated semicolon', ...Object.values(table.delimiters)].join(' '),
    },
    {
      id: 'survey',
      name: notes + ' · ' + m.notes_form_title({}, o),
      format: 'JSON',
      path: productPaths.notes,
      search: { view: 'table' },
      next: [table.name, table.action, table.memo].join(' → '),
      terms: 'REZICS memos answers survey',
    },
    {
      id: 'rank',
      name: productName('rank', locale),
      path: productPaths.rank,
      next: m.rank_open_file({}, o),
      format: 'JSON',
      terms: 'Rank rezics-board',
    },
    {
      id: 'reading-plan',
      name: planCopy[locale].plan,
      path: productPaths.lists,
      search: { view: 'plan' },
      next: productName('lists', locale) + ' · ' + planCopy[locale].importPlan,
      format: 'JSON',
      terms: 'rezics-reading-plan.json ' + readingPlanNames(locale),
    },
    {
      id: 'fic',
      name: 'REZICS Fic',
      path: productPaths.lists,
      search: { view: 'fic', task: 'transfer' },
      next: ficEntryCopy[locale].shelf + ' · ' + ficEntryCopy[locale].transfer,
      format: 'JSON',
      terms: 'Connect ' + ficDiaryFilename() + ' rezics-fic-link.json ' + ficEntryCopy[locale].terms,
    },
    {
      id: 'ending-guide',
      name: storyTaskNames[locale].routes,
      path: productPaths.compare,
      search: { story: 'routes' },
      next: productName('compare', locale) + ' · ' + storyTaskNames[locale].load,
      format: 'JSON',
      terms: 'rezics-ending-guide.json',
    },
    {
      ...bookmarks,
      id: 'study',
      name: m.study_title({}, o),
      next: [bookmarkTitle, m.study_title({}, o), m.study_transfer_title({}, o)].join(' → '),
      format: 'JSON',
      terms: 'rezics-study-cards.json',
    },
    {
      ...bookmarks,
      id: 'saved-set',
      name: m.study_copy_title({}, o),
      next: [bookmarkTitle, m.study_title({}, o), m.study_transfer_title({}, o), m.study_copy_title({}, o)].join(' → '),
      format: 'JSON',
      terms: 'rezics-study-set.json',
    },
    {
      id: 'passage-notebook',
      name: m.library_passage_notebook_title({}, o),
      next: m.library_archive_title({}, o) + ' → ' + m.library_passage_notebook_file({}, o),
      format: 'JSON',
      path: '/library/recover-archive',
      terms: 'rezics-passage-notebook.json',
    },
    {
      ...bookmarks,
      id: 'passage-notes',
      name: m.library_passage_file_title({}, o),
      next: bookmarkTitle + ' → ' + m.library_passage_file_title({}, o),
      format: 'JSON',
      terms: 'rezics-passage-notes.json',
    },
    {
      ...bookmarks,
      id: 'reading-pairs',
      name: m.library_pair_transfer_title({}, o),
      next: [bookmarkTitle, m.library_pair_transfer_title({}, o), m.library_pair_transfer_file({}, o)].join(' → '),
      format: 'JSON',
      terms: 'rezics-reading-pairs.json',
    },
    {
      ...memo,
      id: 'report',
      name: m.library_report_title({}, o),
      format: 'TXT',
      terms: 'rezics-reading-report.txt',
    },
    {
      id: 'letterboxd',
      name: 'Letterboxd',
      path: '/library/history',
      next: m.library_diary_nav({}, o) + ' · ' + m.library_diary_transfer_title({}, o),
      format: 'diary.csv',
    },
    {
      id: 'launcher',
      name: 'REZICS Library',
      path: '/my/footprints',
      next: m.footprint_title({}, o) + ' → ' + m.footprint_import_launcher({}, o),
      format: 'JSONL',
      terms: 'rezics-footprints.jsonl rezics-launcher-footprints export-footprints',
    },
    ...listImportFormats.map(({ id, name, format }) => ({
      id,
      name: id === 'bangumi' ? m.library_bangumi_title({}, o) : name,
      format,
      path: `/library/import-${id}` as const,
      next: id === 'bangumi' ? m.library_heading({}, o) + ' · rezics.bangumi-collection.v1' : m.library_heading({}, o),
      terms: id === 'goodreads' ? 'goodreads_library_export.csv storygraph.csv the storygraph' : id,
    })),
    {
      id: 'episodes',
      name: m.library_progress_episodes_heading({}, o) + ' · Bangumi v0 / REZICS',
      path: '/library/progress',
      next: [m.library_progress_heading({}, o), copy.activeTitle, m.library_episode_file_heading({}, o)].join(' → '),
      format: 'JSON',
      terms: 'rezics-episodes.json rezics-episode-marks',
    },
    {
      id: 'bangumi-progress',
      name: m.library_episode_pairs_open({}, o),
      path: '/library/progress',
      next: [
        copy.activeTitle,
        m.library_episode_file_heading({}, o),
        copy.openOriginal,
        m.library_episode_pairs_resume({}, o),
      ].join(' → '),
      format: 'JSON + JSON',
      terms: 'rezics-bangumi-progress.json',
    },
    {
      id: 'shelf',
      name: m.library_walk_file_choose({}, o),
      path: '/library/copies',
      next: [m.library_copy_heading({}, o), m.library_walk_check({}, o), m.library_walk_file_open({}, o)].join(' → '),
      format: 'JSON',
      terms: 'rezics-shelf.json',
    },
    {
      id: 'decision-sheet',
      name: m.benchmark_title({}, o) + ' · ' + m.benchmark_sheet({}, o),
      path: '/benchmarks',
      search: { view: 'reports', sheet: '1' },
      next: m.benchmark_file_title({}, o) + ' → ' + m.software_pair_pick_file({}, o),
      format: 'JSON',
      terms: 'rezics-decision-sheet.json',
    },
    {
      id: 'film-progress',
      name: 'Letterboxd · ' + m.library_goodreads_resume({}, o),
      path: '/library/history',
      next: [m.library_diary_transfer_title({}, o), 'diary.csv', m.library_goodreads_resume({}, o)].join(' → '),
      format: 'CSV + JSON',
      terms: 'rezics-film-progress.json',
    },
    {
      id: 'goodreads-progress',
      name: 'Goodreads · ' + m.library_goodreads_resume({}, o),
      path: '/library/import-goodreads',
      next: copy.openOriginal + ' → ' + m.library_goodreads_progress_file({}, o),
      format: 'CSV + JSON',
      terms: 'rezics-goodreads-progress.json',
    },
  ];
}

// These names point to a tool. Only that tool may inspect the bytes and decide whether to import.
function suggestedSources(filename: string): string[] | undefined {
  if (isFicDiaryFilename(filename)) return ['fic'];
  if (filename === 'tsv' || filename.endsWith('.tsv')) return ['csv'];
  if (/^[a-z0-9-]+\.research-table\.json$/.test(filename)) return ['table'];
  if (/^research-table-\d{4}-\d\d-\d\dt\d\d-\d\d-\d\d-\d{3}z\.json$/.test(filename)) return ['table'];
  if (/^knowledge-notebook-[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\.json$/.test(filename)) return ['notebook'];
  if (/^memo-progress-\d{13}\.json$/.test(filename)) return ['memo-progress'];
  if (/^research-\d{13}\.json$/.test(filename)) return ['research'];
  if (/^note-\d{8}-\d{6}z\.(?:rezics\.json|txt)$/.test(filename)) return ['text'];
  if (/^(?:editable|template)\.rezics-board\.json$/.test(filename)) return ['rank'];
  if (filename === 'getusersubjectepisodecollection') return ['episodes'];
  // A filled template can become a note or a set of rows. Both tools review the same JSON.
  if (/^(?:part-\d+(?:\.[12]){0,4}-)?memos?-\d{8}-\d{6}z(?:-\d+)?\.(?:json|txt)$/.test(filename)) {
    return filename.endsWith('.json') ? ['text', 'survey'] : ['text'];
  }
}

export function importChoices(locale: Locale, query: string, guest: boolean) {
  const all = sources(locale, guest);
  if (!query) return all;
  // Browsers can number repeat downloads. Ignore the counter only for a recognized filename,
  // keeping arbitrary numbers in the search and all multipart memo identifiers intact.
  const filename = query
    .trim()
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ \([1-9]\d{0,2}\)(?=\.[a-z0-9]+$)/u, '');
  if (filename.includes('.')) {
    const exact = all.filter(({ format, terms }) => format === filename || terms?.split(' ').includes(filename));
    if (exact.length) return exact;
  }
  const suggestions = suggestedSources(filename);
  if (suggestions) return all.filter(({ id }) => suggestions.includes(id));
  const matches = directoryMatcher(query);
  const copy = directoryCopy[locale];
  const english = locale === 'en' ? all : sources('en', guest);
  return all.filter(({ id, name, format, next, terms }) => {
    const alias = english.find((entry) => entry.id === id);
    return matches(
      copy.imports,
      copy.openFile,
      directoryCopy.en.imports,
      name,
      format,
      next,
      terms,
      alias?.name,
      alias?.next,
    );
  });
}
