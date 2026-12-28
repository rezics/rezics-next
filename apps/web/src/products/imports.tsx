import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter } from '@tanstack/react-router';
import { ArrowRight, ListFilter, LockKeyhole, X } from 'lucide-react';
import { useRef } from 'react';
import { storyTaskNames } from '../features/catalogue/subject-comparison/story-names';
import { planCopy } from '../library/reading-plan';
import { tableFileActions } from '../knowledge/table/file-actions';
import { listImportFormats } from '../library/personal-list-import/formats';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { isSignedInPath } from '../session/guard';
import { websiteSignInHref } from '../session/return-target';
import { rememberHistoryReturnFocus } from '../shell/history-return-focus';
import { ShellPathLink } from '../shell/path-link';
import { productName, productPaths } from '../shell/product-navigation';
import { directoryCopy } from './copy';
import { directoryMatcher } from './find';

type Source = {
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
function sources(locale: Locale): Source[] {
  const o = { locale };
  const copy = directoryCopy[locale];
  const notes = productName('notes', locale);
  const cite = productName('cite', locale);
  const table = tableFileActions[locale];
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
      terms: 'Markdown text Notes memos REZICS',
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
      id: 'dialogue',
      name: 'ChatGPT · Claude',
      path: productPaths.dialogue,
      next: productName('dialogue', locale) + ' · ' + m.conversation_import({}, o),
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
      terms: 'Cite REZICS',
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
      format: 'CSV',
      path: productPaths.notes,
      search: { view: 'table' },
      next: [table.name, table.action, table.csv].join(' → '),
      terms: 'spreadsheet research table',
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
      terms: 'rezics-reading-plan.json',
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
      id: 'study',
      name: m.study_title({}, o),
      path: '/library/continue',
      search: { section: 'bookmarks' },
      next: [m.book_reader_bookmarks({}, o), m.study_title({}, o), m.study_transfer_title({}, o)].join(' → '),
      format: 'JSON',
      terms: 'Study cards REZICS',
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
      next: m.library_activity_history({}, o) + ' · ' + m.library_diary_transfer_title({}, o),
      format: 'diary.csv',
    },
    ...listImportFormats.map(({ id, name, format }) => ({
      id,
      name,
      format,
      path: `/library/import-${id}` as const,
      next: m.library_heading({}, o),
      terms: id === 'goodreads' ? 'goodreads_library_export' : id,
    })),
  ];
}

export function importChoices(locale: Locale, matches: ReturnType<typeof directoryMatcher>) {
  const copy = directoryCopy[locale];
  const all = sources(locale);
  const english = locale === 'en' ? all : sources('en');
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

export function ImportLinks({
  locale,
  guest,
  filtered,
  query,
  setQuery,
  results,
}: {
  locale: Locale;
  guest: boolean;
  filtered: boolean;
  query: string;
  setQuery: (text: string) => void;
  results: Source[];
}) {
  const router = useRouter();
  const copy = directoryCopy[locale];
  const search = useRef<HTMLInputElement>(null);
  if (filtered && !results.length) return null;
  return (
    <section aria-labelledby="imports" className="min-w-0 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="imports"
          tabIndex={-1}
          className="scroll-mt-[calc(var(--shell-header-height)+1rem)] text-xl font-semibold tracking-tight"
        >
          {copy.openFile}
        </h2>
        {!filtered && (
          <div className="relative min-w-0 grow basis-full @min-[40rem]:max-w-80 @min-[40rem]:basis-72">
            <ListFilter
              aria-hidden
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={search}
              type="text"
              autoComplete="off"
              spellCheck={false}
              aria-label={copy.filter}
              placeholder={copy.filter}
              maxLength={80}
              value={query}
              className="ps-9 pe-11"
              onChange={(event) => setQuery(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.stopPropagation();
                  setQuery('');
                }
              }}
            />
            {query && (
              <Button
                variant="ghost"
                size="icon"
                className="absolute end-0 top-1/2 -translate-y-1/2"
                aria-label={m.library_clear_state({}, { locale })}
                onClick={() => {
                  setQuery('');
                  search.current?.focus();
                }}
              >
                <X aria-hidden />
              </Button>
            )}
          </div>
        )}
      </div>
      <p className="my-3 text-sm/6 text-muted-foreground">{copy.pickSource}</p>
      <p role="status" className={results.length ? 'sr-only' : 'py-3 text-sm'}>
        {results.length ? copy.imports + ' (' + results.length + ')' : copy.noSource}
      </p>
      <ul className="grid gap-x-8 @min-[42rem]:grid-cols-2">
        {results.map(({ id, name, format, path, search, next, privateAction }) => {
          const href = search ? path + '?' + new URLSearchParams(search) : path;
          const destination = localizeHref(href, { locale });
          const needsSignIn = guest && (privateAction || (id !== 'dialogue' && isSignedInPath(path)));
          return (
            <li key={id} className="min-w-0 border-t">
              <ShellPathLink
                path={needsSignIn ? undefined : path}
                search={needsSignIn ? undefined : search}
                href={needsSignIn ? websiteSignInHref(destination) : destination}
                data-history-return-key={'import-' + id}
                onClick={(event) => rememberHistoryReturnFocus(router, 'products', event)}
                className="group flex min-h-11 items-center gap-3 rounded-lg px-1.5 py-3 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-foreground"
              >
                <span className="min-w-0 grow">
                  <span className="flex flex-wrap items-center gap-x-2 font-medium">
                    <span className="underline-offset-4 group-hover:underline">{name}</span>
                    {needsSignIn && (
                      <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                        <LockKeyhole aria-hidden className="size-3.5 shrink-0" />
                        {copy.signIn}
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-muted-foreground">{next}</span>
                </span>
                <bdi dir="ltr" className="shrink-0 font-mono text-xs text-muted-foreground">
                  {format}
                </bdi>
                <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </ShellPathLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
