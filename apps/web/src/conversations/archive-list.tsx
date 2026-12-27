import { FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChevronRight, Search, X } from 'lucide-react';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import type { ArchivePage, ArchiveRequest } from './archive.worker';
import { PickButton, type PickControl } from './archive-picks';
import { field, help, row } from './common';
import { ArchiveTurn, ImportWarnings } from './import-review';

export function ArchiveList({
  page,
  warnings,
  disabled,
  read,
  clear,
  control,
  choices,
}: {
  page: ArchivePage;
  warnings: string[];
  disabled: boolean;
  read: (request: ArchiveRequest) => void;
  clear: () => void;
  control: PickControl;
  choices: React.ReactNode;
}) {
  const [query, search] = useState(page.query);
  const [phrase, find] = useState(page.phrase);
  const [day, setDay] = useState(page.day);
  const filtered = !!(page.query || page.phrase || page.day);
  const changed = page.day !== day || page.query !== query.trim() || page.phrase !== phrase.trim().replace(/\s+/g, ' ');
  const title = page.phrase || page.day ? m.conversation_archive_hits() : m.conversation_import_choose();
  return (
    <FormSection className="gap-3 sm:gap-4">
      <header className={row + ' justify-between'}>
        <h2
          data-import-status
          tabIndex={-1}
          className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-base font-semibold outline-none sm:text-lg"
        >
          {title} · {page.total}
        </h2>
        <Button type="button" variant="ghost" onClick={clear}>
          {disabled ? m.action_cancel() : m.conversation_import_clear()}
        </Button>
      </header>
      {choices}
      <ImportWarnings warnings={warnings} />
      <form
        className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_10rem_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          read({ kind: 'page', query: query.trim(), phrase, day, page: 1 });
        }}
      >
        <label className={field + ' col-span-2 sm:col-span-1'}>
          {m.conversation_import_find()}
          <Input
            type="search"
            disabled={disabled}
            autoComplete="off"
            maxLength={512}
            value={query}
            onChange={(event) => search(event.currentTarget.value)}
          />
        </label>
        <label className={field + ' col-span-2 sm:col-span-1'}>
          {m.conversation_archive_text()}
          <Input
            type="search"
            disabled={disabled}
            autoComplete="off"
            maxLength={256}
            value={phrase}
            onChange={(event) => find(event.currentTarget.value)}
          />
        </label>
        <label className={field}>
          {m.conversation_archive_day()}
          <Input
            type="date"
            disabled={disabled}
            autoComplete="off"
            value={day}
            onChange={(event) => setDay(event.currentTarget.value)}
          />
        </label>
        <div className="flex gap-1">
          <Button className="ui-touch-target" type="submit" disabled={disabled} aria-label={m.search_submit()}>
            <Search aria-hidden />
          </Button>
          {filtered && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="ui-touch-target"
              disabled={disabled}
              aria-label={m.header_search_clear()}
              title={m.header_search_clear()}
              onClick={() => {
                search('');
                find('');
                setDay('');
                read({ kind: 'page', query: '', phrase: '', day: '', page: 1 });
              }}
            >
              <X aria-hidden />
            </Button>
          )}
        </div>
      </form>
      {filtered && changed && (
        <div className={row}>
          {page.day && <bdi className="text-sm">{page.day}</bdi>}
          {page.query && <bdi className="text-sm">{page.query}</bdi>}
          {page.phrase && <bdi className="text-sm">“{page.phrase}”</bdi>}
        </div>
      )}
      {page.day && <p className={help}>{m.conversation_archive_undated()}</p>}
      {!page.total && <p role="status">{m.search_no_results()}</p>}
      <ol className="min-w-0 divide-y">
        {page.rows.map((entry) => (
          <li
            key={entry.position}
            className="flex min-w-0 flex-col items-end gap-1 pb-2 sm:flex-row sm:items-center sm:pb-0"
          >
            <Button
              type="button"
              variant="ghost"
              data-entry={entry.position}
              disabled={disabled}
              className="h-auto w-full min-w-0 justify-start gap-3 rounded-lg px-2 pt-3 pb-1 text-start whitespace-normal sm:flex-1 sm:pb-3"
              onClick={() => read({ kind: 'open', position: entry.position })}
            >
              <span className="self-start shrink-0 whitespace-nowrap text-muted-foreground tabular-nums">
                #{entry.index + 1}
              </span>
              <span className="grid min-w-0 grow gap-1">
                <bdi className="text-base font-semibold">{entry.title}</bdi>
                <ArchiveTurn entry={entry} />
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
            </Button>
            <PickButton target={entry} control={control} disabled={disabled} />
          </li>
        ))}
      </ol>
      <CataloguePageNavigation
        page={page.page}
        pages={page.pages}
        disabled={disabled}
        onPageChange={(number) =>
          read({ kind: 'page', query: page.query, phrase: page.phrase, day: page.day, page: number })
        }
        labels={{
          navigation: title,
          previous: m.av_previous_page(),
          next: m.av_next_page(),
          page: (number) => m.library_import_numbered_page({ number }),
        }}
      />
    </FormSection>
  );
}
