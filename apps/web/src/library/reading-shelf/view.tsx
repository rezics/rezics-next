import type { BookCandidate } from '@rezics/client/reading-shelf';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ListPlus, LockKeyhole } from 'lucide-react';
import { useRef, useState, type MouseEventHandler, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { BookChoiceTrigger } from '../../books/choice/trigger';
import { PageHeading } from '../../shell/page-heading';
import { RecordNavigation, useRecordPages } from '../record-pages';
import { LibraryKinds, libraryKindLink } from '../workspace/library-kinds';
import { shelfBooksHref, type ShelfChange, type ShelfChoice, type ShelfPort, type ShelfWindow } from './contract';
import { BookRow, languageOf, titleOf } from './records';

type Request = { change: ShelfChange; label: string };
type Controls = {
  locked: boolean;
  visit: (id: string, index: number) => MouseEventHandler<HTMLAnchorElement>;
  can: ShelfPort['can'];
  send: (request: Request) => void;
};

function Confirmation({
  label,
  description,
  keep,
  locked,
  apply,
}: {
  label: string;
  description: string;
  keep: string;
  locked: boolean;
  apply: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button className="ui-control" variant="ghost" disabled={locked} />}>
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{label}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="ui-control">{keep}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="ui-control"
            disabled={locked}
            onClick={() => {
              setOpen(false);
              apply();
            }}
          >
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function groups(books: BookCandidate[]) {
  const grouped = new Map<string, BookCandidate[]>();
  for (const book of books) {
    const key = book.workId ?? book.subjectId;
    const rows = grouped.get(key) ?? [];
    rows.push(book);
    grouped.set(key, rows);
  }
  return grouped;
}

function reveal(element: HTMLElement | null) {
  element?.focus({ preventScroll: true });
  element?.scrollIntoView({ block: 'nearest' });
}

const pane = 'flex min-w-0 flex-wrap items-center gap-1.5 pt-1';
function Books({
  page,
  detail,
  controls,
}: {
  page: Extract<ShelfWindow, { view: 'books' }>;
  detail: boolean;
  controls: Controls;
}) {
  const locale = getLocale();
  const { can, send, visit, locked } = controls;
  const revision = page.queueRevision;
  return (
    <>
      {page.unavailable > 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.library_books_incomplete()}
        </p>
      )}
      {!page.books.length && <p>{page.next ? m.search_recovery_sparse() : m.library_books_empty()}</p>}
      {[...groups(page.books)].map(([id, rows]) => {
        const first = rows[0]!;
        const heading = first.workId ? first.workTitle || m.subject_value_unlabelled() : m.library_books_unlinked();
        const comparison = shelfBooksHref(locale, { view: 'books', subjectId: first.subjectId });
        return (
          <section key={id} className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-x-4 border-b pb-1">
              <h2 className="text-lg font-semibold tracking-tight">
                <bdi>{heading}</bdi>
              </h2>
              {!detail && first.workId && (
                <a
                  className="ui-control inline-flex items-center text-sm font-medium hover:underline"
                  href={comparison}
                  onClick={visit(first.subjectId, page.books.indexOf(first))}
                >
                  {m.library_books_compare()}
                </a>
              )}
            </div>
            {detail && rows.some((book) => book.planned) && (
              <p className="pt-2 text-sm text-muted-foreground">{m.library_books_independent()}</p>
            )}
            <ul className="divide-y">
              {rows.map((book) => {
                const { subjectId } = book;
                const namesakes = rows.filter(
                  (other) =>
                    other.type === book.type &&
                    titleOf(other) === titleOf(book) &&
                    languageOf(other) === languageOf(book),
                );
                const reference =
                  namesakes.length > 1
                    ? shortenIdentifier(
                        subjectId,
                        namesakes.map((row) => row.subjectId),
                      )
                    : undefined;
                const label = [titleOf(book), languageOf(book), reference].filter(Boolean).join(' · ');
                return (
                  <li key={subjectId} data-record-key={subjectId}>
                    <BookRow book={book} reference={reference} visit={visit(subjectId, page.books.indexOf(book))}>
                      <div className={pane}>
                        {revision !== null && can('add') && (
                          <Button
                            className="ui-control"
                            variant="outline"
                            disabled={locked}
                            onClick={() =>
                              send({
                                label,
                                change: { action: 'add', subjectId, revision, idempotencyKey: crypto.randomUUID() },
                              })
                            }
                          >
                            <ListPlus aria-hidden />
                            {m.library_books_add()}
                          </Button>
                        )}
                        {book.entryKnown && book.state === null && can('plan') && (
                          <Button
                            className="ui-control"
                            variant="ghost"
                            disabled={locked}
                            onClick={() =>
                              send({
                                label,
                                change: { action: 'plan', subjectId, idempotencyKey: crypto.randomUUID() },
                              })
                            }
                          >
                            {m.library_books_plan()}
                          </Button>
                        )}
                        {book.planned && book.revision && can('clear') && (
                          <Confirmation
                            locked={locked}
                            label={m.library_books_clear()}
                            keep={m.library_books_keep()}
                            description={label + ' · ' + m.library_entry_removal_scope()}
                            apply={() =>
                              send({
                                label,
                                change: {
                                  action: 'clear',
                                  subjectId,
                                  revision: book.revision!,
                                  incarnationId: book.incarnationId,
                                  idempotencyKey: crypto.randomUUID(),
                                },
                              })
                            }
                          />
                        )}
                      </div>
                    </BookRow>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}

type Moving = { memberId: string; title: string; label: string; revision: number };
function Queue({
  page,
  controls,
  moving,
  select,
}: {
  page: Extract<ShelfWindow, { view: 'next' }>;
  controls: Controls;
  moving: Moving | null;
  select: (value: Moving | null) => void;
}) {
  const locale = getLocale();
  const { can, visit, locked, send } = controls;
  const { revision } = page;
  const changed = moving && moving.revision !== revision;
  const rows = page.members.map((member) => {
    const book = page.books.find((item) => item.subjectId === member.subjectId);
    const title = book ? titleOf(book) : member.title || m.library_subject_unavailable();
    return { member, book, title };
  });
  function move(after?: string | null) {
    if (!moving || changed || locked || !page.move) return;
    send({
      label: moving.label,
      change: {
        action: 'move',
        revision,
        memberId: moving.memberId,
        idempotencyKey: crypto.randomUUID(),
        ...(after !== undefined && { after }),
      },
    });
  }
  return (
    <>
      {moving && (
        <div ref={reveal} tabIndex={-1} className="scroll-mt-24 space-y-2 rounded-lg bg-muted p-3 text-sm">
          <p role="status">
            <strong>{m.library_books_move()} · </strong>
            <bdi>{moving.label}</bdi>
          </p>
          {changed && <p role="alert">{m.library_conflict()}</p>}
          <div className={pane}>
            {!changed && page.move && can('move') && (
              <>
                <Button className="ui-control" disabled={locked} variant="outline" onClick={() => move(null)}>
                  {m.favorites_move_first()}
                </Button>
                <Button className="ui-control" disabled={locked} variant="outline" onClick={() => move()}>
                  {m.editor_behavior_move_to_end()}
                </Button>
              </>
            )}
            <Button className="ui-control" disabled={locked} variant="ghost" onClick={() => select(null)}>
              {m.action_cancel()}
            </Button>
          </div>
        </div>
      )}
      {!page.members.length && <p>{page.next ? m.search_recovery_sparse() : m.library_books_next_empty()}</p>}
      <ol className="divide-y">
        {rows.map(({ member, book, title }, index) => {
          const collision =
            rows.some((row) => row.member.id !== member.id && row.title === title) ||
            (!!moving && moving.memberId !== member.id && moving.title === title);
          const reference = shortenIdentifier(
            member.id,
            page.members.map((row) => row.id),
          );
          const label = [title, book && languageOf(book), member.subjectId, reference].filter(Boolean).join(' · ');
          const actions = (
            <>
              {member.note && (
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                  <bdi>{member.note}</bdi>
                </p>
              )}
              <div className={pane}>
                {page.move && can('move') && !moving && (
                  <Button
                    className="ui-control"
                    disabled={locked}
                    variant="outline"
                    onClick={() => select({ revision, memberId: member.id, title, label })}
                  >
                    {m.library_books_move()}
                  </Button>
                )}
                {page.move && can('move') && moving && !changed && moving.memberId !== member.id && (
                  <Button className="ui-control" disabled={locked} onClick={() => move(member.id)}>
                    {m.library_books_after()}
                  </Button>
                )}
                {!moving && page.remove && can('remove') && (
                  <Confirmation
                    locked={locked}
                    label={m.library_remove()}
                    keep={m.action_cancel()}
                    description={label + ' · ' + m.library_books_remove()}
                    apply={() =>
                      send({
                        label,
                        change: {
                          action: 'remove',
                          revision,
                          memberId: member.id,
                          idempotencyKey: crypto.randomUUID(),
                        },
                      })
                    }
                  />
                )}
              </div>
            </>
          );
          return (
            <li
              key={member.id}
              data-record-key={member.id}
              className={moving?.memberId === member.id ? 'bg-muted/60' : undefined}
            >
              {book ? (
                <BookRow
                  book={book}
                  detail={shelfBooksHref(locale, { view: 'books', subjectId: book.subjectId })}
                  reference={collision ? reference : undefined}
                  showSubjectId={collision}
                  visit={visit(member.id, index)}
                >
                  {actions}
                </BookRow>
              ) : (
                <div className="py-3">
                  <bdi>{label}</bdi>
                  {actions}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function Header({
  choice,
  children,
  onQueueChange,
}: {
  choice: ShelfChoice;
  children: ReactNode;
  onQueueChange: () => void;
}) {
  const locale = getLocale();
  const books = choice.view === 'books';
  return (
    <section data-record-view="" className="mx-auto w-full min-w-0 max-w-3xl scroll-mt-20 space-y-4 wrap-anywhere">
      <a
        className="ui-control inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        href={`/${locale}/library`}
      >
        <ChevronLeft aria-hidden className="size-4" />
        {m.library_heading()}
      </a>
      <div className="flex flex-wrap items-center gap-2">
        <PageHeading>{books ? m.library_books_books() : m.library_books_next()}</PageHeading>
        <LockKeyhole className="size-4 text-muted-foreground" aria-label={m.library_visibility_private()} />
        <BookChoiceTrigger start={books ? 'shelf' : 'next'} onQueueChange={onQueueChange} />
      </div>
      <LibraryKinds label={m.library_heading()}>
        <a
          href={shelfBooksHref(locale, { view: 'books' })}
          className={libraryKindLink}
          aria-current={books ? 'page' : undefined}
        >
          {m.library_books_books()}
        </a>
        <a
          href={shelfBooksHref(locale, { view: 'next' })}
          className={libraryKindLink}
          aria-current={!books ? 'page' : undefined}
        >
          {m.library_books_next()}
        </a>
        <a className={libraryKindLink} href={`/${locale}/books`}>
          {m.books_catalogue_title()}
        </a>
      </LibraryKinds>
      {children}
    </section>
  );
}

export function ReadingShelf({ choice, port }: { choice: ShelfChoice; port: ShelfPort }) {
  const [visit] = useState(() => crypto.randomUUID());
  const [moving, select] = useState<Moving | null>(null);
  const [message, notice] = useState('');
  const [retry, setRetry] = useState<Request>();
  const [pending, setPending] = useState(false);
  const flight = useRef(false);
  const position = useRecordPages(() => notice(''));
  const read = useQuery({
    queryKey: ['reading-shelf', visit, position.cursor],
    queryFn: ({ signal }) =>
      position.readPage(
        signal,
        (cursor) => {
          if (!port.current()) throw new Error('Library reader changed');
          return port.load(cursor, signal);
        },
        (page) => (page.view === 'books' ? !page.books.length && !page.unavailable : !page.members.length),
      ),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  });
  const page = read.isSuccess && !read.isFetching && port.current() ? read.data : null;
  const locked = read.isFetching || pending || !!retry;
  useVisibleRead(retry, retry && !pending ? 0 : null, () => {
    if (port.current()) void read.refetch();
  });
  function refresh(reset: boolean) {
    if (reset && position.offset) position.choose(0);
    else void read.refetch();
    position.discardLaterPages(reset ? 0 : position.offset);
  }
  async function write(request: Request) {
    const { change, label } = request;
    if (flight.current || !port.current() || !port.can(change.action)) return;
    flight.current = true;
    setPending(true);
    notice('');
    try {
      const result = await port.send(change).catch(() => 'unknown' as const);
      if (!port.current()) return;
      if (result === 'unknown') {
        setRetry(request);
        return;
      }
      select(null);
      setRetry(undefined);
      refresh(choice.view === 'next');
      notice(label + ' · ' + (result === 'saved' ? m.settings_saved() : m.library_conflict()));
    } finally {
      flight.current = false;
      if (port.current()) setPending(false);
    }
  }
  const controls: Controls = {
    locked,
    can: port.can,
    send: (request) => {
      if (!locked) void write(request);
    },
    visit: (id, index) => (event) => position.visit(event, id, index),
  };
  return (
    <Header
      choice={choice}
      onQueueChange={() => {
        if (!port.current()) return;
        select(null);
        refresh(choice.view === 'next');
      }}
    >
      <div
        ref={page ? position.restore : undefined}
        tabIndex={-1}
        aria-busy={pending || read.isFetching}
        className="space-y-4"
      >
        {message && (
          <p className="scroll-mt-24 text-sm" ref={reveal} tabIndex={-1} role="status">
            {message}
          </p>
        )}
        {retry && (
          <div
            role="alert"
            tabIndex={-1}
            ref={reveal}
            className="flex scroll-mt-24 flex-wrap items-center gap-2 text-sm"
          >
            <p className="w-full">
              {page && retry.label + ' · '}
              {m.library_record_unconfirmed()}
            </p>
            <Button
              disabled={pending || read.isFetching || !port.can(retry.change.action)}
              onClick={() => void write(retry)}
            >
              {m.settings_privacy_retry_original()}
            </Button>
            <Button
              variant="outline"
              disabled={pending || read.isFetching}
              onClick={() => {
                setRetry(undefined);
                select(null);
              }}
            >
              {m.settings_watches_dismiss_retry()}
            </Button>
          </div>
        )}
        <RecordNavigation
          position={position}
          next={page?.next}
          disabled={locked}
          retry={read.isError ? () => void read.refetch() : undefined}
        />
        {read.isFetching && <p role="status">{m.library_dynamic_retry_pending()}</p>}
        {page?.view === 'books' && (
          <Books page={page} detail={choice.view === 'books' && !!choice.subjectId} controls={controls} />
        )}
        {page?.view === 'next' && <Queue page={page} controls={controls} moving={moving} select={select} />}
        {page && (page.next || position.offset > 0) && (
          <RecordNavigation position={position} disabled={locked} next={page.next} />
        )}
      </div>
    </Header>
  );
}
