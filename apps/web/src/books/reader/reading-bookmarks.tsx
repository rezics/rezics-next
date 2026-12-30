import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Bookmark, CircleAlert, ListFilter, Plus } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { CheckpointGroup, type BookmarkSource, type BookmarkReadState } from './checkpoint-group';

export function ReadingBookmarks({
  groupName,
  locale,
  beforeOpen,
  checkpoint,
  bookmarks,
}: {
  groupName: string;
  locale: string;
  beforeOpen: (element: HTMLElement) => void;
  checkpoint: ReactNode;
  bookmarks: ReactNode;
}) {
  const controls = useRef<HTMLDetailsElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [review, setReview] = useState<string>();
  const editorId = useId();
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState<BookmarkReadState | null>(null);
  const [device, setDevice] = useState<BookmarkReadState | null>(null);
  const [list, setList] = useState<HTMLUListElement | null>(null);
  const [sync, setSync] = useState<HTMLDivElement | null>(null);
  const [destination, setDestination] = useState<HTMLDivElement | null>(null);
  const [adding, setAdding] = useState(false);
  const [source, setSource] = useState<BookmarkSource>('account');
  const [selected, setSelected] = useState<BookmarkSource | 'all'>('all');
  if (!checkpoint && !bookmarks) return null;
  const options = { locale: locale as never };
  const label = m.book_reader_bookmarks_title({}, options);
  const mine = m.book_reader_bookmarks_mine({}, options);
  const filter = account && device ? selected : 'all';
  const editor = !adding ? null : account && device ? source : account ? 'account' : 'device';
  const available =
    (filter === 'device' || !account || account === 'ready') && (filter === 'account' || !device || device === 'ready');
  const sources = (
    <>
      <option value="account">{m.book_reader_bookmarks_account({}, options)}</option>
      <option value="device">{m.book_reader_bookmarks_device({}, options)}</option>
    </>
  );

  return (
    <>
      <details
        ref={controls}
        data-slot="checkpoint-panel"
        name={groupName}
        className="group/checkpoint"
        onToggle={(event) => {
          const disclosure = event.currentTarget;
          if (event.target !== disclosure) return;
          setOpen(disclosure.open);
          if (disclosure.open || !panel.current) return;
          panel.current.style.removeProperty('--passage-space');
          panel.current.scrollTop = 0;
          if (!panel.current.querySelector('[data-bookmarks][data-reading-pending="true"]')) setAdding(false);
          const settings = sync?.querySelector('details');
          if (settings) settings.open = false;
        }}
      >
        <NativeDisclosureSummary
          aria-label={label}
          aria-describedby={review}
          title={label}
          className="relative flex size-11 items-center justify-center rounded-md hover:bg-muted group-open/checkpoint:bg-muted group-open/checkpoint:text-foreground"
          onClick={(event) => {
            if (bookmarks && !controls.current?.open) beforeOpen(event.currentTarget);
          }}
        >
          <Bookmark
            aria-hidden
            className="size-[1.125rem] group-has-[[data-checkpoint-here]]/checkpoint:fill-current"
          />
          {review && (
            <CircleAlert
              aria-hidden
              className="absolute end-1 top-1 size-3.5 rounded-full bg-background text-destructive"
            />
          )}
        </NativeDisclosureSummary>
        <div
          data-reader-panel=""
          ref={panel}
          className="end-0 mx-2 mt-1 max-w-[min(24rem,100%_-_1rem)] p-3 text-sm [--reader-limit:75dvh]"
        >
          <CheckpointGroup
            value={{
              controls,
              panel,
              review: setReview,
              open,
              editor,
              filter,
              list,
              sync,
              destination,
              account: setAccount,
              device: setDevice,
            }}
          >
            {(account || device) && (
              <Button
                type="button"
                variant="ghost"
                data-slot="bookmark-add"
                className="ui-control-sm min-h-11 w-full justify-start gap-2 rounded-md px-2 text-start"
                aria-expanded={adding}
                aria-controls={editorId}
                onClick={() => {
                  if (!adding && filter !== 'all') setSource(filter);
                  setAdding(!adding);
                }}
              >
                <Plus aria-hidden className="size-4 group-aria-expanded/button:rotate-45" />
                {m.book_reader_bookmarks_add_here({}, options)}
              </Button>
            )}
            <div id={editorId} data-bookmarks="">
              {account && device && editor && (
                <select
                  data-slot="bookmark-source"
                  aria-label={m.book_reader_bookmarks_save({}, options)}
                  className="my-2 min-h-11 w-full rounded-md border bg-background px-2"
                  value={editor}
                  onChange={(event) => {
                    const next = event.currentTarget.value as BookmarkSource;
                    setSource(next);
                    if (filter !== 'all') setSelected(next);
                  }}
                >
                  {sources}
                </select>
              )}
              {bookmarks}
            </div>
            {checkpoint && <div data-slot="chapter-checkpoint">{checkpoint}</div>}
            {(account || device) && (
              <section className="mt-2 min-w-0 border-t pt-1">
                <div className="flex min-h-11 items-center justify-between gap-2 px-2">
                  <h2 className="font-medium">{mine}</h2>
                  {account && device && (
                    <label className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                      <ListFilter aria-hidden className="size-4 shrink-0" />
                      <select
                        data-slot="bookmark-filter"
                        aria-label={m.book_reader_bookmarks_filter({}, options)}
                        className="min-h-11 min-w-0 cursor-pointer bg-transparent"
                        value={filter}
                        onChange={(event) => setSelected(event.currentTarget.value as typeof filter)}
                      >
                        <option value="all">{m.book_reader_bookmarks_all({}, options)}</option>
                        {sources}
                      </select>
                    </label>
                  )}
                </div>
                <ul
                  ref={setList}
                  data-slot="bookmark-list"
                  aria-label={mine}
                  className="peer min-w-0 divide-y empty:hidden"
                />
                {available && (
                  <p className="hidden px-2 pb-3 text-muted-foreground peer-empty:block">
                    {m.book_reader_bookmarks_empty({}, options)}
                  </p>
                )}
              </section>
            )}
            {device && <div ref={setSync} className="mt-1 border-t pt-1 empty:hidden" />}
          </CheckpointGroup>
        </div>
      </details>
      {checkpoint && <div ref={setDestination} className="contents" />}
    </>
  );
}
